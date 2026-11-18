"use server";

/**
 * Trip creation and joining.
 *
 * Both actions are entry points reachable by anyone who can POST, so each
 * re-derives the acting user from the session rather than trusting the form
 * (invariant 5). Dates and deadlines go in as UTC instants read in the trip's
 * own zone (invariant 2).
 */

import { redirect } from "next/navigation";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { memberships, trips } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { DAY, HOUR, rateLimit, rateLimitMessage } from "@/lib/rate-limit";
import { track } from "@/lib/analytics";
import { notifyTrip } from "@/lib/notify";
import { fromZonedParts } from "@/lib/format";
import { generateInviteCode, nextColorIndex } from "@/lib/invite";
import { isValidTimezone } from "@/lib/timezones";
import { placeFieldsFromForm } from "@/lib/places/parse";
import { DEFAULT_CURRENCY, isSupportedCurrency } from "@/lib/currency-entry";
import { existingMembership, findTripByInviteCode } from "@/lib/trips";

export interface TripFormState {
    error?: string;
    fieldErrors?: Record<string, string>;
    values?: Record<string, string>;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

const TripSchema = z
    .object({
        name: z.string().trim().min(1, "Give the trip a name.").max(120),
        destination: z.string().trim().min(1, "Where is everyone going?").max(160),
        destinationTimezone: z
            .string()
            .refine(isValidTimezone, "Pick a timezone for the destination."),
        startDate: z.string().regex(DATE, "Use the date picker.").optional().or(z.literal("")),
        endDate: z.string().regex(DATE, "Use the date picker.").optional().or(z.literal("")),
        deadlineDate: z.string().regex(DATE, "Use the date picker.").optional().or(z.literal("")),
        deadlineTime: z.string().optional().or(z.literal("")),
        currency: z.string().refine(isSupportedCurrency, "Pick a currency from the list."),
    })
    .refine((v) => !v.startDate || !v.endDate || v.startDate <= v.endDate, {
        message: "The end date is before the start date.",
        path: ["endDate"],
    });

export async function createTrip(
    _prev: TripFormState,
    formData: FormData,
): Promise<TripFormState> {
    const user = await requireUser();

    const limited = await rateLimit(`create-trip:${user.id}`, { limit: 10, windowMs: DAY });
    if (!limited.ok) return { error: rateLimitMessage(limited) };

    const raw = {
        name: String(formData.get("name") ?? ""),
        destination: String(formData.get("destination") ?? ""),
        destinationTimezone: String(formData.get("destinationTimezone") ?? ""),
        startDate: String(formData.get("startDate") ?? ""),
        endDate: String(formData.get("endDate") ?? ""),
        deadlineDate: String(formData.get("deadlineDate") ?? ""),
        deadlineTime: String(formData.get("deadlineTime") ?? ""),
        destinationPlaceId: String(formData.get("destinationPlaceId") ?? ""),
        destinationLat: String(formData.get("destinationLat") ?? ""),
        destinationLng: String(formData.get("destinationLng") ?? ""),
        currency: String(formData.get("currency") || DEFAULT_CURRENCY).toUpperCase(),
    };

    const parsed = TripSchema.safeParse(raw);
    if (!parsed.success) {
        const fieldErrors: Record<string, string> = {};
        for (const issue of parsed.error.issues) {
            const key = String(issue.path[0] ?? "form");
            fieldErrors[key] ??= issue.message;
        }
        return { fieldErrors, values: raw };
    }

    const v = parsed.data;

    // The deadline is a wall-clock moment at the destination: "decide by 5pm
    // on the 12th" means 5pm there. Converted here, stored UTC.
    let decisionDeadline: Date | null = null;
    if (v.deadlineDate) {
        decisionDeadline = fromZonedParts(
            v.deadlineDate,
            v.deadlineTime || "23:59",
            v.destinationTimezone,
        );
        if (!decisionDeadline) {
            return {
                fieldErrors: { deadlineDate: "That is not a real date and time." },
                values: raw,
            };
        }
    }

    const place = placeFieldsFromForm(formData, {
        placeId: "destinationPlaceId",
        lat: "destinationLat",
        lng: "destinationLng",
    });
    const destinationPlace = {
        destinationPlaceId: place.placeId,
        destinationLat: place.lat,
        destinationLng: place.lng,
    };

    const tripId = await insertTripWithOrganizer({
        name: v.name,
        destination: v.destination,
        destinationTimezone: v.destinationTimezone,
        ...destinationPlace,
        startDate: v.startDate || null,
        endDate: v.endDate || null,
        decisionDeadline,
        currency: v.currency,
        createdBy: user.id,
    });

    track(user.id, "trip_created");

    redirect(`/trips/${tripId}?created=1`);
}

/**
 * Insert the trip and the organizer membership together.
 *
 * A trip with no organizer would be unreachable by anyone, so the two writes
 * belong in one transaction. The invite code is retried on the unique-index
 * collision rather than assumed unique.
 */
async function insertTripWithOrganizer(input: {
    name: string;
    destination: string;
    destinationTimezone: string;
    destinationPlaceId: string | null;
    destinationLat: number | null;
    destinationLng: number | null;
    startDate: string | null;
    endDate: string | null;
    decisionDeadline: Date | null;
    currency: string;
    createdBy: string;
}) {
    for (let attempt = 0; attempt < 5; attempt++) {
        const inviteCode = generateInviteCode();
        try {
            return await db.transaction(async (tx) => {
                const [trip] = await tx
                    .insert(trips)
                    .values({ ...input, inviteCode })
                    .returning({ id: trips.id });

                await tx.insert(memberships).values({
                    tripId: trip.id,
                    userId: input.createdBy,
                    role: "organizer",
                    colorIndex: 1,
                });

                return trip.id;
            });
        } catch (error) {
            if (isInviteCodeCollision(error) && attempt < 4) continue;
            throw error;
        }
    }

    throw new Error("Could not allocate an invite code.");
}

function isInviteCodeCollision(error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    return /invite_code/i.test(message) && /unique|duplicate/i.test(message);
}

/* --- Joining ------------------------------------------------------------- */

export interface JoinState {
    error?: string;
}

/**
 * Accept an invite.
 *
 * The code is the capability: holding it is what grants entry. The acting
 * user still comes from the session, never the form.
 */
export async function joinTrip(_prev: JoinState, formData: FormData): Promise<JoinState> {
    const code = String(formData.get("code") ?? "").trim();
    if (!code) return { error: "That invite link is missing its code." };

    const user = await requireUser();

    const limited = await rateLimit(`join-trip:${user.id}`, { limit: 20, windowMs: HOUR });
    if (!limited.ok) return { error: rateLimitMessage(limited) };

    const trip = await findTripByInviteCode(code);
    if (!trip) return { error: "That invite link is not valid any more." };

    const already = await existingMembership(trip.id, user.id);
    if (already) redirect(`/trips/${trip.id}`);

    const taken = await db
        .select({ colorIndex: memberships.colorIndex })
        .from(memberships)
        .where(eq(memberships.tripId, trip.id));

    try {
        await db.insert(memberships).values({
            tripId: trip.id,
            userId: user.id,
            role: "member",
            colorIndex: nextColorIndex(taken.map((t) => t.colorIndex)),
        });
        notifyTrip(trip.id, {
            type: "member_joined",
            userId: user.id,
            displayName: user.displayName,
        });
    } catch (error) {
        // Two devices accepting the same invite at once: the unique index on
        // (trip, user) is the arbiter, and landing in the trip is still the
        // right outcome.
        const message = error instanceof Error ? error.message : String(error);
        if (!/memberships_trip_user_idx|unique|duplicate/i.test(message)) throw error;
    }

    track(user.id, "trip_joined");

    redirect(`/trips/${trip.id}?joined=1`);
}
