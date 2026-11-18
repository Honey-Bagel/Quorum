/**
 * Journey reads.
 *
 * Loads segments and pairs them per member. Everything that turns those rows
 * into the timeline, the window and the pickup suggestions is pure and lives in
 * `timeline.ts`, re-exported here so existing imports keep working.
 */

import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { memberships, segments, users } from "@/db/schema";
import { requireMembership } from "./auth";
import type { JourneyRow, SegmentRow } from "./timeline";

export * from "./timeline";

/* --- Reads --------------------------------------------------------------- */

/**
 * Every segment on a trip, grouped by member.
 *
 * Starts with `requireMembership` (invariant 5) and queries through Drizzle
 * server-side (invariant 7).
 */
export async function listJourneys(tripId: string) {
    const { user, membership } = await requireMembership(tripId);
    return { user, membership, journeys: await loadJourneysUnchecked(tripId) };
}

/**
 * The same read with no session check. Only for a caller that has already
 * authorised the trip some other way — the calendar feed, whose capability is
 * its token. Everything else uses `listJourneys`.
 */
export async function loadJourneysUnchecked(tripId: string) {
    const rows = await db
        .select({
            membershipId: memberships.id,
            userId: users.id,
            displayName: users.displayName,
            colorIndex: memberships.colorIndex,
            homeTimezone: users.homeTimezone,
            segmentId: segments.id,
            kind: segments.kind,
            datetimeUtc: segments.datetimeUtc,
            origin: segments.origin,
            destination: segments.destination,
            carrier: segments.carrier,
            confirmationCode: segments.confirmationCode,
            costCents: segments.costCents,
            originalCostMinor: segments.originalCostMinor,
            originalCurrency: segments.originalCurrency,
            fxRate: segments.fxRate,
            parsedFromText: segments.parsedFromText,
        })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .leftJoin(segments, eq(segments.membershipId, memberships.id))
        .where(eq(memberships.tripId, tripId))
        .orderBy(asc(memberships.joinedAt), asc(segments.datetimeUtc));

    const byMember = new Map<string, JourneyRow>();

    for (const r of rows) {
        let entry = byMember.get(r.membershipId);

        if (!entry) {
            entry = {
                membershipId: r.membershipId,
                userId: r.userId,
                displayName: r.displayName,
                colorIndex: r.colorIndex,
                homeTimezone: r.homeTimezone,
                arrival: null,
                departure: null,
                totalCostCents: null,
                missingCost: false,
            };
            byMember.set(r.membershipId, entry);
        }

        // The left join yields one null-segment row for a member with none.
        if (!r.segmentId || !r.kind || !r.datetimeUtc) continue;

        const segment: SegmentRow = {
            id: r.segmentId,
            membershipId: r.membershipId,
            kind: r.kind,
            datetimeUtc: r.datetimeUtc,
            origin: r.origin,
            destination: r.destination,
            carrier: r.carrier,
            confirmationCode: r.confirmationCode,
            costCents: r.costCents,
            originalCostMinor: r.originalCostMinor,
            originalCurrency: r.originalCurrency,
            fxRate: r.fxRate,
            parsedFromText: r.parsedFromText,
        };

        // Ordered by time, so the last row of a kind wins — the most recent
        // booking is the one that counts if someone entered two.
        if (segment.kind === "arrival") entry.arrival = segment;
        else entry.departure = segment;
    }

    for (const entry of byMember.values()) {
        const costs = [entry.arrival?.costCents, entry.departure?.costCents].filter(
            (c): c is number => typeof c === "number",
        );

        entry.totalCostCents = costs.length > 0 ? costs.reduce((a, b) => a + b, 0) : null;

        // Money is only "missing" once there is a journey it could belong to.
        const hasSegment = Boolean(entry.arrival || entry.departure);
        entry.missingCost = hasSegment && costs.length === 0;
    }

    return [...byMember.values()];
}
