/**
 * Pure geography helpers: distance, its label, and time difference between
 * IANA zones. No I/O, safe to import from client or server.
 *
 * Invariant 2: time difference is derived from real zone rules at an explicit
 * instant, never a hand-rolled offset. The caller supplies the instant (a trip
 * date) so a DST gap is read where it matters rather than "now".
 */

import { tzOffset } from "@date-fns/tz";

const EARTH_RADIUS_KM = 6371.0088;

export interface LatLng {
    lat: number;
    lng: number;
}

export function isValidLat(n: unknown): n is number {
    return typeof n === "number" && Number.isFinite(n) && n >= -90 && n <= 90;
}

export function isValidLng(n: unknown): n is number {
    return typeof n === "number" && Number.isFinite(n) && n >= -180 && n <= 180;
}

/** Great-circle distance in kilometres. */
export function haversineKm(a: LatLng, b: LatLng): number {
    const rad = (d: number) => (d * Math.PI) / 180;
    const dLat = rad(b.lat - a.lat);
    const dLng = rad(b.lng - a.lng);
    const h =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** "10,520 km"; under 10 km reads "under 10 km" rather than a false precision. */
export function formatKm(km: number): string {
    if (km < 10) return "under 10 km";
    return `${Math.round(km).toLocaleString("en-US")} km`;
}

/**
 * Absolute hours between two zones' UTC offsets at `atMs`.
 * Returns null when either zone cannot be resolved.
 */
export function hoursBetweenZones(zoneA: string, zoneB: string, atMs: number): number | null {
    try {
        const at = new Date(atMs);
        const minutes = Math.abs(tzOffset(zoneA, at) - tzOffset(zoneB, at));
        if (!Number.isFinite(minutes)) return null;
        return minutes / 60;
    } catch {
        return null;
    }
}

/** "16h time difference", "5.5h time difference", "same time zone". */
export function formatTimeDifference(hours: number | null): string | null {
    if (hours === null) return null;
    if (hours === 0) return "same time zone";
    const rounded = Math.round(hours * 4) / 4;
    return `${rounded}h time difference`;
}

/**
 * Midpoint of the great-circle arc between two points. A geodesic line between
 * continents bulges well outside the box around its endpoints, so a map fits
 * this point too or the line is cut off at the edge.
 */
export function greatCircleMidpoint(a: LatLng, b: LatLng): LatLng {
    const rad = (d: number) => (d * Math.PI) / 180;
    const deg = (r: number) => (r * 180) / Math.PI;
    const lat1 = rad(a.lat);
    const lng1 = rad(a.lng);
    const lat2 = rad(b.lat);
    const dLng = rad(b.lng - a.lng);

    const bx = Math.cos(lat2) * Math.cos(dLng);
    const by = Math.cos(lat2) * Math.sin(dLng);
    const lat = Math.atan2(
        Math.sin(lat1) + Math.sin(lat2),
        Math.sqrt((Math.cos(lat1) + bx) ** 2 + by ** 2),
    );
    const lng = lng1 + Math.atan2(by, Math.cos(lat1) + bx);

    return { lat: deg(lat), lng: ((deg(lng) + 540) % 360) - 180 };
}
