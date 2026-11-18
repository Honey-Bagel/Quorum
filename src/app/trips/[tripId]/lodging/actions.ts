"use server";

/**
 * Lodging writes.
 *
 * Invariant 5: this is a POST endpoint reachable without ever loading a page,
 * so it runs `requireMembership` on the tripId itself. The trip layout having
 * done so is not enough.
 *
 * Invariant 1: cost arrives from the form as typed, in the currency the stay
 * was priced in, and becomes integer minor units of the trip's currency
 * exactly once, here at the boundary — the same conversion `saveSegment` does,
 * and for the same reason.
 */

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { lodging, memberships, trips } from "@/db/schema";
import { requireMembership } from "@/lib/auth";
import { placeFieldsFromForm } from "@/lib/places/parse";
import { readCurrencyField } from "@/lib/currency-entry";
import { toTripCurrency } from "@/lib/fx";
import { kindTakesCost, type LodgingKind } from "@/lib/lodging";

export interface LodgingFormState {
    error?: string;
    fieldErrors?: Record<string, string>;
    values?: Record<string, string>;
    ok?: boolean;
}

const LodgingSchema = z.object({
    membershipId: z.string().uuid("Pick whose lodging this is."),
    kind: z.enum(["shared", "hotel", "home", "hosted"]),
    cost: z.string().optional().or(z.literal("")),
    currency: z.string().max(3).optional().or(z.literal("")),
    nights: z.string().optional().or(z.literal("")),
    notes: z.string().trim().max(500).optional().or(z.literal("")),
    placeName: z.string().trim().max(200).optional().or(z.literal("")),
});

/**
 * Create or update one member's lodging.
 *
 * There is at most one lodging row per member, so this upserts on
 * membershipId rather than taking a row id — the form is "where are you
 * staying", asked once, not a list the user appends to.
 */
export async function saveLodging(
    tripId: string,
    _prev: LodgingFormState,
    formData: FormData,
): Promise<LodgingFormState> {
    await requireMembership(tripId);

    const raw = {
        membershipId: String(formData.get("membershipId") ?? ""),
        kind: String(formData.get("kind") ?? ""),
        cost: String(formData.get("cost") ?? ""),
        currency: String(formData.get("currency") ?? ""),
        nights: String(formData.get("nights") ?? ""),
        notes: String(formData.get("notes") ?? ""),
        placeName: String(formData.get("placeName") ?? ""),
    };

    const parsed = LodgingSchema.safeParse(raw);
    if (!parsed.success) {
        const fieldErrors: Record<string, string> = {};
        for (const issue of parsed.error.issues) {
            const key = String(issue.path[0] ?? "form");
            fieldErrors[key] ??= issue.message;
        }
        return { fieldErrors, values: raw };
    }

    const v = parsed.data;

    // The membership must belong to *this* trip. Without this, a valid uuid
    // from another trip would write lodging across the boundary.
    const [target] = await db
        .select({ id: memberships.id })
        .from(memberships)
        .where(and(eq(memberships.id, v.membershipId), eq(memberships.tripId, tripId)));

    if (!target) {
        return { error: "That person is not on this trip.", values: raw };
    }

    const nights = parseNights(v.nights ?? "");
    if (nights === "invalid") {
        return { fieldErrors: { nights: "Enter a whole number of nights." }, values: raw };
    }

    // A kind that carries no separate cost stores none, whatever the form had
    // in the field. Otherwise switching from "paying separately" to "staying
    // with someone" would leave a stale amount counting toward that member's
    // burden — a number on screen that nothing on screen explains.
    const kind = v.kind as LodgingKind;

    const [existing] = await db
        .select({
            id: lodging.id,
            originalCostMinor: lodging.originalCostMinor,
            originalCurrency: lodging.originalCurrency,
            fxRate: lodging.fxRate,
        })
        .from(lodging)
        .where(eq(lodging.membershipId, v.membershipId));

    // The cost is typed in whatever currency the stay was priced in and
    // stored in the trip's, converted once here (see `money.ts`). A stay has
    // no single date, so it converts at the latest rate — and an edit that
    // leaves amount and currency alone keeps the rate it was saved at.
    let cost: {
        costCents: number | null;
        originalCostMinor: number | null;
        originalCurrency: string | null;
        fxRate: string | null;
    } = { costCents: null, originalCostMinor: null, originalCurrency: null, fxRate: null };

    if (kindTakesCost(kind) && (v.cost ?? "").trim()) {
        const [trip] = await db
            .select({ currency: trips.currency })
            .from(trips)
            .where(eq(trips.id, tripId));
        const tripCurrency = trip?.currency ?? "USD";

        const currency = readCurrencyField(v.currency ?? "", tripCurrency);
        if (!currency) {
            return { fieldErrors: { cost: "Pick a currency from the list." }, values: raw };
        }

        const converted = await toTripCurrency({
            input: v.cost ?? "",
            currency,
            tripCurrency,
            previous: existing
                ? {
                      originalMinor: existing.originalCostMinor,
                      originalCurrency: existing.originalCurrency,
                      fxRate: existing.fxRate,
                  }
                : null,
        });

        if (!converted.ok) {
            return { fieldErrors: { cost: converted.error }, values: raw };
        }

        cost = {
            costCents: converted.cents,
            originalCostMinor: converted.originalMinor,
            originalCurrency: converted.originalCurrency,
            fxRate: converted.fxRate,
        };
    }

    const values = {
        membershipId: v.membershipId,
        kind,
        ...cost,
        nights,
        notes: v.notes || null,
        placeName: v.placeName || null,
        ...(v.placeName
            ? lodgingPlace(formData)
            : { placeId: null, placeLat: null, placeLng: null }),
    };

    if (existing) {
        await db.update(lodging).set(values).where(eq(lodging.id, existing.id));
    } else {
        await db.insert(lodging).values(values);
    }

    revalidatePath(`/trips/${tripId}/lodging`);
    // Lodging feeds the cost-per-person card on the overview.
    revalidatePath(`/trips/${tripId}`);

    return { ok: true };
}

function lodgingPlace(formData: FormData) {
    const p = placeFieldsFromForm(formData, { placeId: "placeId", lat: "placeLat", lng: "placeLng" });
    return { placeId: p.placeId, placeLat: p.lat, placeLng: p.lng };
}

function parseNights(input: string): number | null | "invalid" {
    const trimmed = input.trim();
    if (!trimmed) return null;
    if (!/^\d{1,3}$/.test(trimmed)) return "invalid";
    return Number(trimmed);
}

export interface DeleteLodgingState {
    error?: string;
    ok?: boolean;
}

/** Clear a member's lodging answer, scoped to this trip's roster. */
export async function deleteLodging(
    tripId: string,
    _prev: DeleteLodgingState,
    formData: FormData,
): Promise<DeleteLodgingState> {
    await requireMembership(tripId);

    const lodgingId = String(formData.get("lodgingId") ?? "");
    if (!lodgingId) return { error: "Nothing to remove." };

    // Join through memberships so the delete can only reach this trip's rows.
    const [row] = await db
        .select({ id: lodging.id })
        .from(lodging)
        .innerJoin(memberships, eq(memberships.id, lodging.membershipId))
        .where(and(eq(lodging.id, lodgingId), eq(memberships.tripId, tripId)));

    if (!row) return { error: "That entry no longer exists." };

    await db.delete(lodging).where(eq(lodging.id, lodgingId));

    revalidatePath(`/trips/${tripId}/lodging`);
    revalidatePath(`/trips/${tripId}`);

    return { ok: true };
}
