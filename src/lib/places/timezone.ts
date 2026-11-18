/**
 * Offline coordinates -> IANA timezone. Server-only: the polygon table is
 * ~90 KB and must never reach a client bundle. Reached from the browser only
 * through the `timezoneForPlace` server action.
 */

import tzLookup from "@photostructure/tz-lookup";
import { isValidLat, isValidLng } from "./geo";
import { isValidTimezone } from "../timezones";

export function timezoneForCoords(lat: number, lng: number): string | null {
    if (!isValidLat(lat) || !isValidLng(lng)) return null;
    try {
        const zone = tzLookup(lat, lng);
        return zone && isValidTimezone(zone) ? zone : null;
    } catch {
        return null;
    }
}
