/**
 * Pure helpers for the map pin picker: how far a pin moved, whether that
 * invalidates a Google place id, keyboard nudging, and the coordinate text.
 * No I/O, safe from client or server.
 */

import { haversineKm, type LatLng } from "./geo";

/** A pin moved further than this from its picked place no longer is that place. */
export const PIN_CLEAR_DISTANCE_M = 50;

const METRES_PER_DEGREE_LAT = 111_320;
const MAX_LAT = 85;

export type NudgeDirection = "north" | "south" | "east" | "west";

export function distanceMetres(a: LatLng, b: LatLng): number {
    return haversineKm(a, b) * 1000;
}

/** Six decimals is about 0.1 m, and fits the server's coordinate format. */
export function roundCoord(n: number): number {
    return Math.round(n * 1e6) / 1e6;
}

/**
 * The place id to keep once the pin is confirmed. A place id names one place,
 * so it survives only a small adjustment (a nudge to the right door), and is
 * dropped when there was no known location to compare against or the pin moved
 * more than `PIN_CLEAR_DISTANCE_M`.
 */
export function placeIdAfterPin(
    placeId: string,
    picked: LatLng | null,
    pin: LatLng,
    thresholdM: number = PIN_CLEAR_DISTANCE_M,
): string {
    if (!placeId) return "";
    if (!picked) return "";
    return distanceMetres(picked, pin) > thresholdM ? "" : placeId;
}

/** Moves a point `metres` in a compass direction; latitude is clamped, longitude wraps. */
export function nudgePin(point: LatLng, direction: NudgeDirection, metres: number): LatLng {
    const dLat = metres / METRES_PER_DEGREE_LAT;
    let { lat, lng } = point;

    if (direction === "north") lat += dLat;
    else if (direction === "south") lat -= dLat;
    else {
        const scale = Math.max(Math.cos((lat * Math.PI) / 180), 0.01);
        const dLng = metres / (METRES_PER_DEGREE_LAT * scale);
        lng += direction === "east" ? dLng : -dLng;
    }

    lat = Math.min(MAX_LAT, Math.max(-MAX_LAT, lat));
    lng = ((((lng + 180) % 360) + 360) % 360) - 180;
    return { lat: roundCoord(lat), lng: roundCoord(lng) };
}

/** "45.589000, -122.598000", the same figures the hidden inputs carry. */
export function formatCoords(p: LatLng): string {
    return `${p.lat.toFixed(6)}, ${p.lng.toFixed(6)}`;
}
