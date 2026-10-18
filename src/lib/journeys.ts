/**
 * Journey reads and the presence-timeline view model.
 *
 * The overlap solver in `overlap.ts` works purely in epoch milliseconds and
 * knows nothing about rendering. This file is the seam between that math and
 * the screen: it loads segments, pairs them per member, feeds the solver, and
 * projects the resulting instants onto the day axis the comp draws.
 *
 * Invariant 2: every instant is stored UTC and converted here with an explicit
 * IANA zone — always the trip's `destinationTimezone`, because the timeline is
 * one shared axis and a per-reader zone would make two people disagree about
 * when the group is together.
 */

import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { memberships, segments, users } from "@/db/schema";
import { requireMembership } from "./auth";
import {
    clusterArrivals,
    solveOverlap,
    type ArrivalEvent,
    type OverlapResult,
    type Presence,
    type Window,
} from "./overlap";
import { inZone } from "./format";

export type SegmentKind = "arrival" | "departure";

export interface SegmentRow {
    id: string;
    membershipId: string;
    kind: SegmentKind;
    datetimeUtc: Date;
    origin: string | null;
    destination: string | null;
    carrier: string | null;
    confirmationCode: string | null;
    costCents: number | null;
    parsedFromText: string | null;
}

/** One member's arrival + departure, as the journeys table renders them. */
export interface JourneyRow {
    membershipId: string;
    userId: string;
    displayName: string;
    colorIndex: number;
    homeTimezone: string;
    arrival: SegmentRow | null;
    departure: SegmentRow | null;
    /** Sum of the costs actually reported. Null when neither leg has one. */
    totalCostCents: number | null;
    /** True when a segment exists but nobody has said what it cost. */
    missingCost: boolean;
}

/* --- Reads --------------------------------------------------------------- */

/**
 * Every segment on a trip, grouped by member.
 *
 * Starts with `requireMembership` (invariant 5) and queries through Drizzle
 * server-side (invariant 7).
 */
export async function listJourneys(tripId: string) {
    const { user, membership } = await requireMembership(tripId);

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

    return { user, membership, journeys: [...byMember.values()] };
}

/** The presences the solver consumes: members with both legs known. */
export function presencesOf(journeys: JourneyRow[]): Presence[] {
    const presences: Presence[] = [];

    for (const j of journeys) {
        if (!j.arrival || !j.departure) continue;
        presences.push({
            memberId: j.membershipId,
            arrival: j.arrival.datetimeUtc.getTime(),
            departure: j.departure.datetimeUtc.getTime(),
        });
    }

    return presences;
}

/**
 * Arrivals for the shared-pickup suggestion.
 *
 * Clusters only form between arrivals at the same place, so the airport code
 * is the cluster key — `clusterArrivals` treats a null location as its own
 * bucket rather than assuming two unknown airports are the same one.
 */
export function arrivalEventsOf(journeys: JourneyRow[]): ArrivalEvent[] {
    const events: ArrivalEvent[] = [];

    for (const j of journeys) {
        if (!j.arrival) continue;
        events.push({
            memberId: j.membershipId,
            at: j.arrival.datetimeUtc.getTime(),
            location: j.arrival.destination ?? null,
        });
    }

    return events;
}

/* --- Timeline projection ------------------------------------------------- */

const MS_PER_DAY = 86_400_000;

export interface TimelineBar {
    membershipId: string;
    displayName: string;
    colorIndex: number;
    /** Percentages along the rendered axis, clamped to [0, 100]. */
    startPct: number;
    endPct: number;
    /** False when only one leg is known, so the bar is open-ended. */
    complete: boolean;
    /** Spoken by the bar's aria-label, already zone-converted. */
    label: string;
}

export interface TimelineBand {
    startPct: number;
    endPct: number;
    midPct: number;
    label: string;
}

export interface TimelineModel {
    /** Day column headers, e.g. "Thu 24". */
    days: string[];
    /** Rule positions between day columns, as percentages. */
    rulePcts: number[];
    bars: TimelineBar[];
    /** The full-group band, or null when there is no common window. */
    band: TimelineBand | null;
    overlap: OverlapResult;
    /** Sentence naming who gates each end of the window. */
    gatingText: string | null;
    /** Members left out of the window math because a leg is missing. */
    excluded: { membershipId: string; displayName: string }[];
}

/**
 * Project instants onto the day axis the comp draws.
 *
 * The axis spans whole days in the destination zone so the day headers line up
 * with the rules: a bar's percentage is its offset within that span. Building
 * the axis from midnight boundaries rather than from the first arrival is what
 * makes "Fri" sit above the Friday column.
 *
 * Members missing a leg still get a bar — drawn open-ended to the axis edge —
 * but they are excluded from the window math by `presencesOf`, so one
 * unentered flight cannot silently collapse the group window to nothing.
 */
export function buildTimeline(
    journeys: JourneyRow[],
    timezone: string,
): TimelineModel | null {
    const instants: number[] = [];

    for (const j of journeys) {
        if (j.arrival) instants.push(j.arrival.datetimeUtc.getTime());
        if (j.departure) instants.push(j.departure.datetimeUtc.getTime());
    }

    if (instants.length === 0) return null;

    const min = Math.min(...instants);
    const max = Math.max(...instants);

    // Snap the axis out to midnight in the destination zone at both ends.
    const axisStart = startOfZonedDay(min, timezone);
    const axisEndExclusive = startOfZonedDay(max, timezone) + MS_PER_DAY;
    const span = axisEndExclusive - axisStart;

    const dayCount = Math.max(1, Math.round(span / MS_PER_DAY));
    const days: string[] = [];
    for (let i = 0; i < dayCount; i++) {
        // Label from midday so a DST-shortened day still reads as itself.
        days.push(inZone(axisStart + i * MS_PER_DAY + MS_PER_DAY / 2, timezone, "EEE d"));
    }

    const rulePcts: number[] = [];
    for (let i = 1; i < dayCount; i++) rulePcts.push((i / dayCount) * 100);

    const pctOf = (ms: number) => clamp(((ms - axisStart) / span) * 100);

    const bars: TimelineBar[] = [];

    for (const j of journeys) {
        if (!j.arrival && !j.departure) continue;

        const startMs = j.arrival?.datetimeUtc.getTime() ?? axisStart;
        const endMs = j.departure?.datetimeUtc.getTime() ?? axisEndExclusive;

        bars.push({
            membershipId: j.membershipId,
            displayName: j.displayName,
            colorIndex: j.colorIndex,
            startPct: pctOf(startMs),
            endPct: pctOf(endMs),
            complete: Boolean(j.arrival && j.departure),
            label: barLabel(j, timezone),
        });
    }

    const overlap = solveOverlap(presencesOf(journeys));

    const band: TimelineBand | null = overlap.window
        ? (() => {
              const startPct = pctOf(overlap.window.start);
              const endPct = pctOf(overlap.window.end);
              return {
                  startPct,
                  endPct,
                  midPct: (startPct + endPct) / 2,
                  label: `Everyone here · ${formatHours(overlap.window.hours)}`,
              };
          })()
        : null;

    const byId = new Map(journeys.map((j) => [j.membershipId, j]));

    const excluded = journeys
        .filter((j) => (j.arrival || j.departure) && !(j.arrival && j.departure))
        .map((j) => ({ membershipId: j.membershipId, displayName: j.displayName }));

    return {
        days,
        rulePcts,
        bars,
        band,
        overlap,
        gatingText: buildGatingText(overlap, byId, timezone),
        excluded,
    };
}

function firstNameOf(displayName: string) {
    return displayName.trim().split(/\s+/)[0] || displayName;
}

function barLabel(j: JourneyRow, timezone: string) {
    const first = firstNameOf(j.displayName);
    const at = (s: SegmentRow) => inZone(s.datetimeUtc, timezone, "EEE h:mmaaa");

    if (j.arrival && j.departure) {
        return `${first} is present from ${at(j.arrival)} to ${at(j.departure)}`;
    }
    if (j.arrival) {
        return `${first} arrives ${at(j.arrival)}; no departure entered yet`;
    }
    return `${first} departs ${at(j.departure!)}; no arrival entered yet`;
}

function buildGatingText(
    overlap: OverlapResult,
    byId: Map<string, JourneyRow>,
    timezone: string,
) {
    if (!overlap.lastToArrive || !overlap.firstToLeave) return null;

    const last = byId.get(overlap.lastToArrive);
    const first = byId.get(overlap.firstToLeave);
    if (!last?.arrival || !first?.departure) return null;

    const lastAt = inZone(last.arrival.datetimeUtc, timezone, "EEE h:mmaaa");
    const firstAt = inZone(first.departure.datetimeUtc, timezone, "EEE h:mmaaa");

    return `${firstNameOf(last.displayName)} arrives last, ${lastAt} · ${firstNameOf(first.displayName)} leaves first, ${firstAt}`;
}

/* --- Drop-one counterfactuals -------------------------------------------- */

export interface DropOneRow {
    membershipId: string;
    displayName: string;
    colorIndex: number;
    /** The window the rest of the group would have without this member. */
    without: Window | null;
    /** Hours the others would gain if this member were not counted. */
    gainHours: number;
    /** True when this member gates one end of the window. */
    isConstraint: boolean;
}

/**
 * "Without Jae the group would have 38h instead of 19h."
 *
 * Only members whose absence would actually lengthen the window are worth
 * surfacing: for everyone else the counterfactual equals the real window and
 * the row would be noise.
 */
export function dropOneRows(overlap: OverlapResult, journeys: JourneyRow[]): DropOneRow[] {
    const actual = overlap.window?.hours ?? 0;
    const rows: DropOneRow[] = [];

    for (const j of journeys) {
        const without = overlap.dropOne[j.membershipId];
        if (without === undefined) continue;

        const gainHours = Math.round(((without?.hours ?? 0) - actual) * 10) / 10;
        if (gainHours <= 0) continue;

        rows.push({
            membershipId: j.membershipId,
            displayName: j.displayName,
            colorIndex: j.colorIndex,
            without,
            gainHours,
            isConstraint:
                j.membershipId === overlap.lastToArrive ||
                j.membershipId === overlap.firstToLeave,
        });
    }

    return rows.sort((a, b) => b.gainHours - a.gainHours);
}

/* --- Pickup clusters ------------------------------------------------------ */

export interface PickupSuggestion {
    memberNames: string[];
    location: string | null;
    startsAt: number;
    endsAt: number;
    spanMinutes: number;
}

/** Arrivals landing within 90 minutes of each other at the same airport. */
export function pickupSuggestions(journeys: JourneyRow[]): PickupSuggestion[] {
    const byId = new Map(journeys.map((j) => [j.membershipId, j]));

    return clusterArrivals(arrivalEventsOf(journeys)).map((c) => ({
        memberNames: c.memberIds.map((id) => {
            const j = byId.get(id);
            return j ? firstNameOf(j.displayName) : "Someone";
        }),
        location: c.location,
        startsAt: c.start,
        endsAt: c.end,
        spanMinutes: Math.round((c.end - c.start) / 60_000),
    }));
}

/* --- Helpers ------------------------------------------------------------- */

function clamp(pct: number) {
    return Math.max(0, Math.min(100, pct));
}

/**
 * Midnight of the calendar day `instant` falls on, in `timezone`.
 *
 * Goes through the zone's real offset rather than subtracting a modulus, so a
 * day that is 23 or 25 hours long across a DST boundary still starts where the
 * zone says it does (invariant 2).
 */
function startOfZonedDay(instant: number, timezone: string) {
    const [y, m, d] = inZone(instant, timezone, "yyyy-MM-dd").split("-").map(Number);

    // Probe midday UTC on that date, then correct by the zone's offset there.
    // Midday keeps the probe on the intended calendar day for every real zone.
    const probe = Date.UTC(y, m - 1, d, 12);
    return Date.UTC(y, m - 1, d) - zoneOffsetMs(probe, timezone);
}

function zoneOffsetMs(instant: number, timezone: string) {
    const parts = Object.fromEntries(
        new Intl.DateTimeFormat("en-US", {
            timeZone: timezone,
            hour12: false,
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
        })
            .formatToParts(new Date(instant))
            .map((p) => [p.type, p.value]),
    );

    const asUtc = Date.UTC(
        Number(parts.year),
        Number(parts.month) - 1,
        Number(parts.day),
        Number(parts.hour === "24" ? "0" : parts.hour),
        Number(parts.minute),
        Number(parts.second),
    );

    return asUtc - instant;
}

/** 41 -> "41h", 19.5 -> "19h 30m". Mirrors `duration` for window chips. */
function formatHours(hours: number) {
    const whole = Math.floor(hours);
    const minutes = Math.round((hours - whole) * 60);
    return minutes === 0 ? `${whole}h` : `${whole}h ${minutes}m`;
}
