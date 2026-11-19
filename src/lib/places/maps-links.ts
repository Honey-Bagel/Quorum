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

export type TravelMode = "driving" | "walking" | "bicycling" | "transit";

function hasCoords(place: PlaceRef): place is PlaceRef & { lat: number; lng: number } {
    return (
        typeof place.lat === "number" &&
        typeof place.lng === "number" &&
        Number.isFinite(place.lat) &&
        Number.isFinite(place.lng)
    );
}

/** What to type into Maps for a point: its name, else "lat,lng", else nothing. */
function endpointText(place: PlaceRef): string {
    const name = place.name?.trim();
    if (name) return name;
    return hasCoords(place) ? `${place.lat},${place.lng}` : "";
}

/**
 * `https://www.google.com/maps/dir/?api=1&origin=...&destination=...`
 *
 * Uses the place id when known (Maps requires the text param next to it), else
 * the name, else "lat,lng". Null when either end has nothing to point at.
 * No key and no paid API: this only opens Google Maps, where the person can
 * switch travel mode themselves.
 */
export function mapsDirectionsUrl({
    origin,
    destination,
    travelmode,
}: {
    origin: PlaceRef;
    destination: PlaceRef;
    travelmode?: TravelMode;
}): string | null {
    const from = endpointText(origin);
    const to = endpointText(destination);
    if (!from || !to) return null;

    const params = new URLSearchParams({ api: "1", origin: from, destination: to });
    if (origin.placeId) params.set("origin_place_id", origin.placeId);
    if (destination.placeId) params.set("destination_place_id", destination.placeId);
    if (travelmode) params.set("travelmode", travelmode);
    return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export interface DirectionsLink {
    url: string;
    /** Visible link text, e.g. "Directions from your stay". */
    label: string;
}

/**
 * The directions link for one activity: from the viewer's stay when they have
 * one, else from the trip destination, else null (the caller keeps its plain
 * "Open in Maps" link).
 */
export function activityDirections(
    place: PlaceRef,
    stay: PlaceRef | null,
    destination: PlaceRef | null,
): DirectionsLink | null {
    if (!endpointText(place)) return null;
    const from = stay && endpointText(stay) ? stay : null;
    const origin = from ?? (destination && endpointText(destination) ? destination : null);
    if (!origin) return null;

    const url = mapsDirectionsUrl({ origin, destination: place, travelmode: "transit" });
    if (!url) return null;
    return {
        url,
        label: from ? "Directions from your stay" : `Directions from ${origin.name?.trim() || "the trip destination"}`,
    };
}
