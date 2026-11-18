/**
 * Google Maps deep links. These are plain URLs that open in the Maps app or
 * site and need no API key, so they work whether or not the embedded map does.
 */

export interface PlaceRef {
    name?: string | null;
    placeId?: string | null;
    lat?: number | null;
    lng?: number | null;
}

/**
 * `https://www.google.com/maps/search/?api=1&query=...&query_place_id=...`
 * Null when the place has nothing to search for.
 */
export function mapsSearchUrl(place: PlaceRef): string | null {
    const name = place.name?.trim();
    const hasCoords =
        typeof place.lat === "number" &&
        typeof place.lng === "number" &&
        Number.isFinite(place.lat) &&
        Number.isFinite(place.lng);

    const query = name || (hasCoords ? `${place.lat},${place.lng}` : "");
    if (!query) return null;

    const params = new URLSearchParams({ api: "1", query });
    if (place.placeId) params.set("query_place_id", place.placeId);
    return `https://www.google.com/maps/search/?${params.toString()}`;
}
