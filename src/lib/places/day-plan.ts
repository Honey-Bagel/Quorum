/**
 * Day plan: one day's activities with places, in time order, joined by legs.
 *
 * Pure data in, plain data out, so the map, the ordered text list and the tests
 * all read the same rows. Invariant 2: every time is rendered through
 * `format.ts` with an explicit IANA zone (the trip's), and the day an activity
 * falls on is read in that zone, never the browser's. Invariant 6: the text
 * list carries every fact on the map (order, time, place, distance, directions).
 *
 * Distances are straight-line (haversine); the map draws straight lines to
 * match. Directions are free Google Maps deep links, not a routing API.
 */

import { inZone, timeOnly } from "@/lib/format";
import { formatKm, haversineKm } from "./geo";
import { mapsDirectionsUrl, mapsSearchUrl, type PlaceRef } from "./maps-links";

export interface PlanActivity {
    id: string;
    title: string;
    /** "cancelled" activities are dropped; anything else is kept. */
    status?: string | null;
    placeName: string | null;
    placeId?: string | null;
    placeLat?: number | null;
    placeLng?: number | null;
    /** Epoch ms of the start; null when no time is set. */
    startsAtMs: number | null;
}

/** Where the day starts: the viewer's stay. */
export interface PlanStart {
    name: string;
    placeId?: string | null;
    lat: number;
    lng: number;
}

export interface PlanStop {
    /** 1-based pin number. */
    n: number;
    id: string;
    title: string;
    placeName: string;
    placeId: string | null;
    lat: number;
    lng: number;
    /** "10:00am", in the trip zone. */
    timeLabel: string;
    /** Km from the previous stop (or the stay for the first); null for a first stop with no stay. */
    km: number | null;
    /** "2.1 km from previous" / "2.1 km from your stay"; null when unknown. */
    legLabel: string | null;
    /** Directions for this leg; null for a first stop with no stay. */
    directionsUrl: string | null;
    /** Plain "open in Maps" for the place itself. */
    placeUrl: string | null;
}

export interface DayPlan {
    /** "2026-10-25" in the trip zone. */
    key: string;
    /** "Sun 25 Oct". */
    label: string;
    stops: PlanStop[];
    /** Dated activities that day with no picked place, so not on the map. */
    noPlaceCount: number;
}

export interface DayPlans {
    days: DayPlan[];
    /** Non-cancelled activities with no start time, excluded from every day. */
    undated: number;
}

/** "350 m", "2.1 km", "12 km", "1,240 km". Finer than `formatKm` for short hops. */
export function formatLegKm(km: number): string {
    if (km < 1) return `${Math.max(10, Math.round((km * 1000) / 10) * 10)} m`;
    if (km < 10) return `${(Math.round(km * 10) / 10).toFixed(1)} km`;
    return formatKm(km);
}

/** One-line text for a stop, shared by the list and the tests. */
export function stopLine(stop: PlanStop): string {
    const place = stop.placeName && stop.placeName !== stop.title ? ` (${stop.placeName})` : "";
    return [`${stop.n} · ${stop.timeLabel} ${stop.title}${place}`, stop.legLabel]
        .filter(Boolean)
        .join(" · ");
}

export function undatedNote(count: number): string | null {
    if (count <= 0) return null;
    return count === 1
        ? "1 activity without a time isn't shown"
        : `${count} activities without a time aren't shown`;
}

function hasPlace<T extends PlanActivity>(a: T): a is T & { placeLat: number; placeLng: number } {
    return (
        typeof a.placeLat === "number" &&
        typeof a.placeLng === "number" &&
        Number.isFinite(a.placeLat) &&
        Number.isFinite(a.placeLng)
    );
}

export function buildDayPlans(
    activities: PlanActivity[],
    zone: string,
    start: PlanStart | null,
): DayPlans {
    const live = activities.filter((a) => a.status !== "cancelled");
    const dated = live.filter(
        (a): a is PlanActivity & { startsAtMs: number } =>
            typeof a.startsAtMs === "number" && Number.isFinite(a.startsAtMs),
    );

    const byDay = new Map<string, typeof dated>();
    for (const a of dated) {
        const key = inZone(a.startsAtMs, zone, "yyyy-MM-dd");
        byDay.set(key, [...(byDay.get(key) ?? []), a]);
    }

    const days: DayPlan[] = [...byDay.keys()].sort().map((key) => {
        const list = byDay.get(key)!;
        const placed = list
            .filter(hasPlace)
            .sort((a, b) => a.startsAtMs - b.startsAtMs || a.title.localeCompare(b.title));

        let prev: { ref: PlaceRef; lat: number; lng: number; fromStay: boolean } | null = start
            ? { ref: start, lat: start.lat, lng: start.lng, fromStay: true }
            : null;

        const stops: PlanStop[] = placed.map((a, i) => {
            const ref: PlaceRef = {
                name: a.placeName ?? a.title,
                placeId: a.placeId,
                lat: a.placeLat,
                lng: a.placeLng,
            };
            const km = prev
                ? haversineKm({ lat: prev.lat, lng: prev.lng }, { lat: a.placeLat, lng: a.placeLng })
                : null;
            const stop: PlanStop = {
                n: i + 1,
                id: a.id,
                title: a.title,
                placeName: a.placeName ?? a.title,
                placeId: a.placeId ?? null,
                lat: a.placeLat,
                lng: a.placeLng,
                timeLabel: timeOnly(a.startsAtMs, zone),
                km,
                legLabel:
                    km === null || !prev
                        ? null
                        : `${formatLegKm(km)} from ${prev.fromStay ? "your stay" : "previous"}`,
                directionsUrl: prev
                    ? mapsDirectionsUrl({ origin: prev.ref, destination: ref, travelmode: "transit" })
                    : null,
                placeUrl: mapsSearchUrl(ref),
            };
            prev = { ref, lat: a.placeLat, lng: a.placeLng, fromStay: false };
            return stop;
        });

        return {
            key,
            label: inZone(list[0].startsAtMs, zone, "EEE d MMM"),
            stops,
            noPlaceCount: list.length - placed.length,
        };
    });

    return { days, undated: live.length - dated.length };
}
