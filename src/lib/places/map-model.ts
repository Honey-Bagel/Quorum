/**
 * Pure model for the trip map and its text fallback. Everything here is plain
 * data in, plain data out, so the same rows drive the Google map legend and the
 * no-key list, and tests can pin the wording.
 *
 * Invariant 6: a member colour never carries meaning alone. Every origin row
 * has the name, the city, the distance and the clock difference as text; the
 * colour only helps match a line to its row.
 */

import {
    formatKm,
    formatTimeDifference,
    haversineKm,
    hoursBetweenZones,
    type LatLng,
} from "./geo";

/**
 * Ten line colours, one per member colour slot, each readable on both the
 * light and the dark map (mid-lightness, saturated; none is near white or
 * near black). Order matches the avatar pastels so slot N lines up.
 */
const LINE_COLORS = [
    "#2e9e5b", // 1 green
    "#8a6fd6", // 2 violet
    "#e0603f", // 3 vermilion
    "#b87d00", // 4 amber
    "#3b8fd9", // 5 blue
    "#d6558f", // 6 pink
    "#0f9396", // 7 teal
    "#7d9114", // 8 olive
    "#a8743f", // 9 brown
    "#6a7f99", // 10 slate
];

export const MEMBER_LINE_COLORS: readonly string[] = LINE_COLORS;

export function memberLineColor(colorIndex: number): string {
    const n = LINE_COLORS.length;
    return LINE_COLORS[(((colorIndex - 1) % n) + n) % n];
}

export interface OriginInput {
    name: string;
    colorIndex: number;
    /** What the member typed, e.g. "YYZ" or "Manila". */
    originText: string | null;
    /** City from the airport table, when the origin resolved to one. */
    airportCity: string | null;
    lat: number | null;
    lng: number | null;
    /** IANA zone at the origin coordinates, when known. */
    zone: string | null;
}

export interface OriginRow {
    name: string;
    colorIndex: number;
    city: string;
    lat: number;
    lng: number;
    km: number;
    distance: string;
    hours: number | null;
    timeDifference: string | null;
    /** "Maya · Manila -> Portland · 10,520 km · 16h time difference" */
    line: string;
}

/** "Manila", or "Toronto (YYZ)" when the member only typed a code. */
export function originLabel(originText: string | null, airportCity: string | null): string {
    const text = (originText ?? "").trim();
    if (!text) return airportCity ?? "Unknown";
    if (/^[A-Za-z]{3}$/.test(text) && airportCity) {
        return `${airportCity} (${text.toUpperCase()})`;
    }
    return text;
}

/**
 * One row per member with a resolved origin, furthest first. Members whose
 * origin could not be placed are returned separately so the list can say so
 * instead of silently dropping them.
 */
export function buildOriginRows(
    members: OriginInput[],
    destination: { name: string; lat: number; lng: number; zone: string },
    atMs: number | null,
): { rows: OriginRow[]; unplaced: string[] } {
    const rows: OriginRow[] = [];
    const unplaced: string[] = [];
    const dest: LatLng = { lat: destination.lat, lng: destination.lng };

    for (const m of members) {
        if (m.lat === null || m.lng === null) {
            unplaced.push(m.name);
            continue;
        }

        const km = haversineKm({ lat: m.lat, lng: m.lng }, dest);
        const hours =
            m.zone && atMs !== null ? hoursBetweenZones(m.zone, destination.zone, atMs) : null;
        const timeDifference = formatTimeDifference(hours);
        const city = originLabel(m.originText, m.airportCity);
        const distance = formatKm(km);

        rows.push({
            name: m.name,
            colorIndex: m.colorIndex,
            city,
            lat: m.lat,
            lng: m.lng,
            km,
            distance,
            hours,
            timeDifference,
            line: [`${m.name} · ${city} → ${destination.name}`, distance, timeDifference]
                .filter(Boolean)
                .join(" · "),
        });
    }

    rows.sort((a, b) => b.km - a.km || a.name.localeCompare(b.name));
    return { rows, unplaced };
}

export interface StayInput {
    memberName: string;
    placeName: string | null;
    placeId: string | null;
    lat: number | null;
    lng: number | null;
}

export interface StayPin {
    key: string;
    placeName: string;
    placeId: string | null;
    lat: number;
    lng: number;
    people: string[];
}

/**
 * Lodging pins, one per place. A shared stay is entered once per member, so
 * rows with the same place id (or the same coordinates to ~10 m) fold into one
 * pin that lists everyone staying there.
 */
export function groupStays(stays: StayInput[]): StayPin[] {
    const byKey = new Map<string, StayPin>();

    for (const s of stays) {
        if (s.lat === null || s.lng === null) continue;
        const key = s.placeId || `${s.lat.toFixed(4)},${s.lng.toFixed(4)}`;
        const existing = byKey.get(key);
        if (existing) {
            if (!existing.people.includes(s.memberName)) existing.people.push(s.memberName);
            continue;
        }
        byKey.set(key, {
            key,
            placeName: s.placeName?.trim() || "Lodging",
            placeId: s.placeId,
            lat: s.lat,
            lng: s.lng,
            people: [s.memberName],
        });
    }

    return [...byKey.values()];
}

export interface LabelCandidate {
    id: string;
    lat: number;
    lng: number;
}

/**
 * Which pins get a name label under them, so labels do not pile up where pins
 * crowd (Seattle, Vancouver and Portland on a map that also reaches Manila).
 *
 * Candidates arrive most important first. Walking that order, a label is kept
 * only when no already-labelled pin sits within `fraction` of the candidates'
 * widest spread; a map fitted to that spread draws a label about that wide.
 * A pin without a label still has its initials, its hover title, its info box
 * and its row in the list beside the map.
 */
export function pickLabels(candidates: LabelCandidate[], fraction = 0.12): Set<string> {
    let span = 0;
    for (let i = 0; i < candidates.length; i++) {
        for (let j = i + 1; j < candidates.length; j++) {
            span = Math.max(span, haversineKm(candidates[i], candidates[j]));
        }
    }
    const minKm = span * fraction;

    const kept: LabelCandidate[] = [];
    for (const c of candidates) {
        if (kept.every((k) => haversineKm(k, c) >= minKm)) kept.push(c);
    }
    return new Set(kept.map((k) => k.id));
}

/**
 * The instant to read time differences at: noon UTC on the trip's start date,
 * else the earliest arrival, else null (the difference is then left out rather
 * than read at "now", which could sit on the wrong side of a DST change).
 */
export function referenceInstantMs(
    startDate: string | null,
    arrivalsMs: number[],
): number | null {
    if (startDate && /^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
        const ms = Date.parse(`${startDate}T12:00:00Z`);
        if (Number.isFinite(ms)) return ms;
    }
    return arrivalsMs.length > 0 ? Math.min(...arrivalsMs) : null;
}
