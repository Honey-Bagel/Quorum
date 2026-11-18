/**
 * Derives the stored origin coordinates for a segment from its free-text
 * `origin`. Offline only (the IATA table); anything it cannot resolve is null,
 * and a later edit of the origin recomputes both, so a stale pin never outlives
 * the words it was derived from.
 */

import { lookupOrigin } from "./airports";

export function originCoordinates(origin: string | null | undefined): {
    originLat: number | null;
    originLng: number | null;
} {
    const hit = lookupOrigin(origin);
    return { originLat: hit?.lat ?? null, originLng: hit?.lng ?? null };
}
