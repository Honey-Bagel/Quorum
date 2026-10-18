/**
 * Overlap solver — design doc § 6, "Three pieces of real logic".
 *
 * Given N arrival/departure intervals across timezones, compute the maximal
 * window where every member is simultaneously on the ground, plus the
 * counterfactual window for each all-but-one subset.
 *
 * Everything here operates on epoch milliseconds. Timezones are a rendering
 * concern and never enter this file — that separation is what keeps the
 * classic timezone bugs out of the math.
 *
 * Pure functions, no I/O. Tested in __tests__/overlap.test.ts.
 */

/** A member on the ground from `arrival` to `departure`, in epoch ms. */
export interface Presence {
    memberId: string;
    arrival: number;
    departure: number;
}

export interface Window {
    start: number;
    end: number;
    /** Duration in hours, rounded to one decimal. */
    hours: number;
}

export interface OverlapResult {
    /** The full-group window, or null when no such window exists. */
    window: Window | null;
    /** Who arrives last — the person gating the start of the window. */
    lastToArrive: string | null;
    /** Who leaves first — the person gating the end of the window. */
    firstToLeave: string | null;
    /**
     * Counterfactuals: for each member, the window the rest of the group would
     * have if that member were not counted. Keyed by memberId.
     */
    dropOne: Record<string, Window | null>;
}

const MS_PER_HOUR = 3_600_000;

function toWindow(start: number, end: number): Window | null {
    if (end <= start) return null;
    return {
        start,
        end,
        hours: Math.round(((end - start) / MS_PER_HOUR) * 10) / 10,
    };
}

/**
 * The intersection of every interval is [max(arrivals), min(departures)].
 * Returns null when that is empty — i.e. the group is never all present.
 */
export function intersect(presences: Presence[]): Window | null {
    if (presences.length === 0) return null;

    let start = -Infinity;
    let end = Infinity;

    for (const p of presences) {
        if (p.arrival > start) start = p.arrival;
        if (p.departure < end) end = p.departure;
    }

    return toWindow(start, end);
}

/**
 * Full overlap analysis for a trip.
 *
 * Runs in O(n) for the group window and O(n^2) for the drop-one set, which is
 * irrelevant at the group sizes this product targets (4-10 people).
 */
export function solveOverlap(presences: Presence[]): OverlapResult {
    const valid = presences.filter((p) => p.departure > p.arrival);

    if (valid.length === 0) {
        return { window: null, lastToArrive: null, firstToLeave: null, dropOne: {} };
    }

    const window = intersect(valid);

    // The gating members: latest arrival and earliest departure.
    let lastToArrive = valid[0];
    let firstToLeave = valid[0];
    for (const p of valid) {
        if (p.arrival > lastToArrive.arrival) lastToArrive = p;
        if (p.departure < firstToLeave.departure) firstToLeave = p;
    }

    const dropOne: Record<string, Window | null> = {};
    for (const p of valid) {
        const rest = valid.filter((q) => q.memberId !== p.memberId);
        dropOne[p.memberId] = rest.length > 0 ? intersect(rest) : null;
    }

    return {
        window,
        lastToArrive: lastToArrive.memberId,
        firstToLeave: firstToLeave.memberId,
        dropOne,
    };
}

/* --- Shrink warning ------------------------------------------------------ */

export interface ShrinkWarning {
    /** True when the change reduces the full-group window. */
    shrinks: boolean;
    beforeHours: number;
    afterHours: number;
    deltaHours: number;
}

/**
 * Compare two sets of presences and report whether the group window shrank.
 * Drives the amber banner: "the new return flight for Maya cuts the
 * full-group window from 41h to 19h".
 *
 * A window that disappears entirely reports afterHours 0 and shrinks true.
 */
export function compareWindows(
    before: Presence[],
    after: Presence[],
): ShrinkWarning {
    const b = intersect(before.filter((p) => p.departure > p.arrival));
    const a = intersect(after.filter((p) => p.departure > p.arrival));

    const beforeHours = b?.hours ?? 0;
    const afterHours = a?.hours ?? 0;

    return {
        shrinks: afterHours < beforeHours,
        beforeHours,
        afterHours,
        deltaHours: Math.round((afterHours - beforeHours) * 10) / 10,
    };
}

/* --- Airport pickup clustering ------------------------------------------- */

export interface ArrivalEvent {
    memberId: string;
    /** Epoch ms. */
    at: number;
    /** Airport or station code, when known. Only same-location arrivals cluster. */
    location?: string | null;
}

export interface PickupCluster {
    memberIds: string[];
    start: number;
    end: number;
    location: string | null;
}

/**
 * Group arrivals that land within `windowMinutes` of each other into suggested
 * shared pickups. Default 90 minutes, per the design doc.
 *
 * Arrivals only cluster when they share a location; a null location is treated
 * as its own bucket so we never suggest sharing a ride between two airports.
 * Single-arrival clusters are dropped — there is nothing to share.
 */
export function clusterArrivals(
    arrivals: ArrivalEvent[],
    windowMinutes = 90,
): PickupCluster[] {
    const gap = windowMinutes * 60_000;
    const byLocation = new Map<string, ArrivalEvent[]>();

    for (const a of arrivals) {
        const key = a.location ?? "__unknown__";
        const list = byLocation.get(key);
        if (list) list.push(a);
        else byLocation.set(key, [a]);
    }

    const clusters: PickupCluster[] = [];

    for (const [key, list] of byLocation) {
        const sorted = [...list].sort((x, y) => x.at - y.at);
        let current: ArrivalEvent[] = [];

        const flush = () => {
            if (current.length > 1) {
                clusters.push({
                    memberIds: current.map((c) => c.memberId),
                    start: current[0].at,
                    end: current[current.length - 1].at,
                    location: key === "__unknown__" ? null : key,
                });
            }
            current = [];
        };

        for (const a of sorted) {
            // Chain from the first arrival in the cluster, so a cluster never
            // spans more than `windowMinutes` end to end.
            if (current.length === 0 || a.at - current[0].at <= gap) {
                current.push(a);
            } else {
                flush();
                current = [a];
            }
        }
        flush();
    }

    return clusters.sort((a, b) => a.start - b.start);
}
