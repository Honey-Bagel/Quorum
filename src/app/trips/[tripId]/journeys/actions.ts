"use server";

/**
 * Journey writes — segment create, update and delete, plus the extraction
 * endpoint behind the paste-to-parse modal.
 *
 * Every action here is a POST endpoint reachable without ever loading the
 * page, so each one re-derives the acting user from the session and calls
 * `requireMembership` on the tripId itself (invariant 5). The trip layout
 * having done that check is not enough.
 *
 * Invariant 1: cost arrives from the form as typed, in the currency the leg
 * was priced in, and becomes integer minor units of the trip's currency
 * exactly once, here at the boundary (`toTripCurrency`).
 *
 * Invariant 4: `extractConfirmation` returns a candidate and nothing more.
 * `parseConfirmation` below hands that candidate straight back to the UI for a
 * human to review; only `saveSegment` writes, and it reads the reviewed form
 * fields, never the extraction result.
 */

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { memberships, segmentChanges, segments, trips } from "@/db/schema";
import { DAY, HOUR, rateLimit, rateLimitMessage } from "@/lib/rate-limit";
import { track } from "@/lib/analytics";
import { writeSystemCard } from "@/lib/messages";
import { notifyTrip } from "@/lib/notify";
import { requireMembership } from "@/lib/auth";
import { inZone } from "@/lib/format";
import { readCurrencyField } from "@/lib/currency-entry";
import { toTripCurrency } from "@/lib/fx";
import { extractConfirmation, ExtractionError, toUtcInstant } from "@/lib/extract";
import { compareWindows, type Presence } from "@/lib/overlap";
import { listJourneys, presencesOf } from "@/lib/journeys";
import { isValidTimezone } from "@/lib/timezones";
import { originCoordinates } from "@/lib/places/origin";
import type { ExtractionResult } from "@/lib/extract";

export interface SegmentFormState {
    error?: string;
    fieldErrors?: Record<string, string>;
    values?: Record<string, string>;
    /** Set on success so the client can close the dialog and show the result. */
    ok?: boolean;
    /** Populated when the saved segment shortened the full-group window. */
    shrink?: {
        beforeHours: number;
        afterHours: number;
        deltaHours: number;
    };
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^\d{2}:\d{2}$/;

const SegmentSchema = z.object({
    segmentId: z.string().uuid().optional().or(z.literal("")),
    membershipId: z.string().uuid("Pick whose journey this is."),
    kind: z.enum(["arrival", "departure"]),
    date: z.string().regex(DATE, "Use the date picker."),
    time: z.string().regex(TIME, "Enter a time."),
    timezone: z.string().refine(isValidTimezone, "Pick the timezone of that airport."),
    origin: z.string().trim().max(120).optional().or(z.literal("")),
    destination: z.string().trim().max(120).optional().or(z.literal("")),
    carrier: z.string().trim().max(120).optional().or(z.literal("")),
    confirmationCode: z.string().trim().max(60).optional().or(z.literal("")),
    cost: z.string().optional().or(z.literal("")),
    currency: z.string().max(3).optional().or(z.literal("")),
    parsedFromText: z.string().optional().or(z.literal("")),
});

/**
 * Create or update one segment.
 *
 * The member whose journey this is comes from the form, because an organizer
 * may enter a flight on someone else's behalf — but that membership is
 * verified to belong to *this* trip before anything is written, so a stray id
 * cannot attach a segment to another trip's roster.
 */
export async function saveSegment(
    tripId: string,
    _prev: SegmentFormState,
    formData: FormData,
): Promise<SegmentFormState> {
    const { user } = await requireMembership(tripId);

    const raw = {
        segmentId: String(formData.get("segmentId") ?? ""),
        membershipId: String(formData.get("membershipId") ?? ""),
        kind: String(formData.get("kind") ?? ""),
        date: String(formData.get("date") ?? ""),
        time: String(formData.get("time") ?? ""),
        timezone: String(formData.get("timezone") ?? ""),
        origin: String(formData.get("origin") ?? ""),
        destination: String(formData.get("destination") ?? ""),
        carrier: String(formData.get("carrier") ?? ""),
        confirmationCode: String(formData.get("confirmationCode") ?? ""),
        cost: String(formData.get("cost") ?? ""),
        currency: String(formData.get("currency") ?? ""),
        parsedFromText: String(formData.get("parsedFromText") ?? ""),
    };

    const parsed = SegmentSchema.safeParse(raw);
    if (!parsed.success) {
        const fieldErrors: Record<string, string> = {};
        for (const issue of parsed.error.issues) {
            const key = String(issue.path[0] ?? "form");
            fieldErrors[key] ??= issue.message;
        }
        return { fieldErrors, values: raw };
    }

    const v = parsed.data;

    // The membership must belong to this trip. Without this check a valid
    // uuid from another trip would write a segment across the boundary.
    const [target] = await db
        .select({ id: memberships.id })
        .from(memberships)
        .where(and(eq(memberships.id, v.membershipId), eq(memberships.tripId, tripId)));

    if (!target) {
        return { error: "That person is not on this trip.", values: raw };
    }

    // A wall-clock time at the airport becomes the UTC instant we store
    // (invariant 2). The zone is the airport's, not the destination's: a
    // departure from home leaves on home's clock.
    const datetimeUtc = toUtcInstant(`${v.date}T${v.time}`, v.timezone);
    if (!datetimeUtc) {
        return { fieldErrors: { date: "That is not a real date and time." }, values: raw };
    }

    // The cost is typed in whatever currency the leg was priced in and
    // stored in the trip's (see `money.ts`). Blank means "not reported yet",
    // which is distinct from zero and needs no conversion at all.
    const [trip] = await db
        .select({ currency: trips.currency })
        .from(trips)
        .where(eq(trips.id, tripId));
    const tripCurrency = trip?.currency ?? "USD";

    const currency = readCurrencyField(v.currency ?? "", tripCurrency);
    if (!currency) {
        return { fieldErrors: { currency: "Pick a currency from the list." }, values: raw };
    }

    let cost: {
        costCents: number | null;
        originalCostMinor: number | null;
        originalCurrency: string | null;
        fxRate: string | null;
    } = { costCents: null, originalCostMinor: null, originalCurrency: null, fxRate: null };

    if ((v.cost ?? "").trim()) {
        // An edit that leaves amount, currency and date alone keeps the rate
        // it was saved at rather than fetching a new one.
        const [previous] = v.segmentId
            ? await db
                  .select({
                      originalCostMinor: segments.originalCostMinor,
                      originalCurrency: segments.originalCurrency,
                      fxRate: segments.fxRate,
                      datetimeUtc: segments.datetimeUtc,
                  })
                  .from(segments)
                  .where(
                      and(
                          eq(segments.id, v.segmentId),
                          eq(segments.membershipId, v.membershipId),
                      ),
                  )
            : [];

        const converted = await toTripCurrency({
            input: v.cost ?? "",
            currency,
            tripCurrency,
            date: v.date,
            previous: previous
                ? {
                      originalMinor: previous.originalCostMinor,
                      originalCurrency: previous.originalCurrency,
                      fxRate: previous.fxRate,
                      date: inZone(previous.datetimeUtc, v.timezone, "yyyy-MM-dd"),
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

    // Snapshot the window before the write so the banner can report a shrink.
    const before = await presencesForTrip(tripId);

    const values = {
        membershipId: v.membershipId,
        kind: v.kind,
        datetimeUtc,
        origin: v.origin || null,
        destination: v.destination || null,
        carrier: v.carrier || null,
        confirmationCode: v.confirmationCode || null,
        ...cost,
        parsedFromText: v.parsedFromText || null,
        ...originCoordinates(v.origin),
    };

    let writtenSegmentId: string;

    if (v.segmentId) {
        // Scope the update by membership as well as id, so a segment id from
        // another trip cannot be edited through this endpoint.
        const updated = await db
            .update(segments)
            .set(values)
            .where(and(eq(segments.id, v.segmentId), eq(segments.membershipId, v.membershipId)))
            .returning({ id: segments.id });

        if (updated.length === 0) {
            return { error: "That journey no longer exists.", values: raw };
        }
        writtenSegmentId = updated[0].id;
    } else {
        const [inserted] = await db
            .insert(segments)
            .values(values)
            .returning({ id: segments.id });
        writtenSegmentId = inserted.id;
    }

    const after = await presencesForTrip(tripId);
    const shrink = compareWindows(before, after);

    // Record how this write moved the window, while both halves are in hand.
    // After the fact the "before" is unrecoverable — `segments` keeps only the
    // current state — and the overview's standing banner needs exactly that.
    await recordWindowChange({
        tripId,
        membershipId: v.membershipId,
        segmentId: writtenSegmentId,
        changedBy: user.id,
        action: v.segmentId ? "update" : "create",
        beforeHours: shrink.beforeHours,
        afterHours: shrink.afterHours,
    });

    revalidatePath(`/trips/${tripId}/journeys`);
    revalidatePath(`/trips/${tripId}`);

    return {
        ok: true,
        shrink: shrink.shrinks
            ? {
                  beforeHours: shrink.beforeHours,
                  afterHours: shrink.afterHours,
                  deltaHours: shrink.deltaHours,
              }
            : undefined,
    };
}

export interface DeleteSegmentState {
    error?: string;
    ok?: boolean;
}

/** Remove a segment. Scoped to this trip's roster, like every other write. */
export async function deleteSegment(
    tripId: string,
    _prev: DeleteSegmentState,
    formData: FormData,
): Promise<DeleteSegmentState> {
    const { user } = await requireMembership(tripId);

    const segmentId = String(formData.get("segmentId") ?? "");
    if (!segmentId) return { error: "Nothing to delete." };

    // Join through memberships so the delete can only ever reach a segment
    // belonging to this trip.
    const [row] = await db
        .select({ id: segments.id, membershipId: segments.membershipId })
        .from(segments)
        .innerJoin(memberships, eq(memberships.id, segments.membershipId))
        .where(and(eq(segments.id, segmentId), eq(memberships.tripId, tripId)));

    if (!row) return { error: "That journey no longer exists." };

    // Removing a leg moves the window too — usually widening it, but deleting
    // the wrong one can collapse it, so the same pair is recorded either way.
    const before = await presencesForTrip(tripId);

    await db.delete(segments).where(eq(segments.id, segmentId));

    const after = await presencesForTrip(tripId);
    const shrink = compareWindows(before, after);

    await recordWindowChange({
        tripId,
        membershipId: row.membershipId,
        // The segment is gone; the audit row outlives it deliberately.
        segmentId: null,
        changedBy: user.id,
        action: "delete",
        beforeHours: shrink.beforeHours,
        afterHours: shrink.afterHours,
    });

    revalidatePath(`/trips/${tripId}/journeys`);
    revalidatePath(`/trips/${tripId}`);

    return { ok: true };
}

/**
 * Append one row to the window-change audit.
 *
 * Deliberately best-effort: the segment write has already committed and is the
 * user's actual intent. If the audit insert fails, the journey must still be
 * saved — losing a banner is a far smaller harm than rejecting a flight the
 * user correctly entered.
 */
async function recordWindowChange(entry: {
    tripId: string;
    membershipId: string;
    segmentId: string | null;
    changedBy: string;
    action: "create" | "update" | "delete";
    beforeHours: number;
    afterHours: number;
}) {
    try {
        await db.insert(segmentChanges).values(entry);
    } catch (error) {
        console.error("Failed to record window change", error);
    }

    // PHASE 4: a shrink also emits a durable system card into the chat thread.
    // The standing banner on the overview is dismissible per-reader and
    // retires itself once the window is restored; the card is the permanent
    // record that the window moved, which is what makes the thread a history
    // rather than a notification feed.
    //
    // Only a real shrink, and only a material one. A window that grew is good
    // news nobody needs a card about, and rounding noise under a tenth of an
    // hour is not an event.
    if (entry.afterHours < entry.beforeHours - 0.1) {
        const wrote = await writeSystemCard({
            tripId: entry.tripId,
            kind: "overlap_shrink",
            body:
                `The everyone-here window went from ${entry.beforeHours}h to ` +
                `${entry.afterHours}h after a journey change.`,
        });
        if (wrote) {
            notifyTrip(entry.tripId, {
                type: "overlap_shrink",
                beforeHours: entry.beforeHours,
                afterHours: entry.afterHours,
            });
        }
    }
}

/* --- Paste to parse ------------------------------------------------------ */

export interface ParseState {
    error?: string;
    result?: ExtractionResult;
    /** Echoed back so the save step can store it for audit. */
    sourceText?: string;
}

/**
 * Run the extractor over pasted text and hand the candidate to the UI.
 *
 * This deliberately writes nothing. It is the only path from the modal to the
 * model, and it ends by returning a value — the human then edits those fields
 * in a real form and `saveSegment` persists what they confirmed, not what the
 * model said (invariant 4).
 */
export async function parseConfirmation(
    tripId: string,
    _prev: ParseState,
    formData: FormData,
): Promise<ParseState> {
    const { user } = await requireMembership(tripId);

    const sourceText = String(formData.get("sourceText") ?? "");

    const hourly = await rateLimit(`parse:${user.id}`, { limit: 20, windowMs: HOUR });
    if (!hourly.ok) return { error: rateLimitMessage(hourly), sourceText };
    const daily = await rateLimit(`parse-day:${user.id}`, { limit: 100, windowMs: DAY });
    if (!daily.ok) return { error: rateLimitMessage(daily), sourceText };

    const [trip] = await db
        .select({
            destination: trips.destination,
            destinationTimezone: trips.destinationTimezone,
            startDate: trips.startDate,
            endDate: trips.endDate,
        })
        .from(trips)
        .where(eq(trips.id, tripId))
        .limit(1);

    try {
        const result = await extractConfirmation(sourceText, trip);
        track(user.id, "confirmation_parsed", { success: true, segments: result.segments.length });
        return { result, sourceText };
    } catch (error) {
        track(user.id, "confirmation_parsed", { success: false });
        if (error instanceof ExtractionError) return { error: error.message, sourceText };

        // An API outage or a missing key should read as "type it in yourself",
        // not as a stack trace.
        console.error("Extraction failed:", error);

        // A rejected key is a setup problem, not an outage: say so, or it gets
        // debugged as a network issue. (Found with a revoked key in .env.local.)
        const status = (error as { status?: number } | null)?.status;
        if (status === 401 || status === 403 || !process.env.ANTHROPIC_API_KEY) {
            return {
                error: "Confirmation parsing isn't set up on this server (its API key was rejected). Enter the details manually.",
                sourceText,
            };
        }
        return {
            error: "Could not reach the parser just now. Enter the details manually.",
            sourceText,
        };
    }
}

/* --- Helpers ------------------------------------------------------------- */

/** The presences the overlap solver sees for this trip, right now. */
async function presencesForTrip(tripId: string): Promise<Presence[]> {
    const { journeys } = await listJourneys(tripId);
    return presencesOf(journeys);
}
