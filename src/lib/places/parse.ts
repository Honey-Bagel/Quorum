/**
 * Reads the hidden place fields a PlacePicker posts. Server actions call this
 * so every write validates the same way. Place data is always optional: a
 * missing or malformed value becomes nulls, never an error, because the visible
 * text field is the source of truth and the coordinates only enrich it.
 */

import { isValidLat, isValidLng } from "./geo";

export interface PlaceFields {
    placeId: string | null;
    lat: number | null;
    lng: number | null;
}

export interface PlaceFieldNames {
    placeId: string;
    lat: string;
    lng: string;
}

const PLACE_ID = /^[A-Za-z0-9_-]{10,300}$/;

function parseCoord(raw: string): number | null {
    const trimmed = raw.trim();
    if (!/^-?\d{1,3}(\.\d{1,12})?$/.test(trimmed)) return null;
    return Number(trimmed);
}

/** `get` reads one named field, e.g. `(k) => String(formData.get(k) ?? "")`. */
export function parsePlaceFields(get: (key: string) => string, names: PlaceFieldNames): PlaceFields {
    const lat = parseCoord(get(names.lat));
    const lng = parseCoord(get(names.lng));
    const coordsOk = isValidLat(lat) && isValidLng(lng);

    const rawId = get(names.placeId).trim();

    return {
        placeId: PLACE_ID.test(rawId) ? rawId : null,
        lat: coordsOk ? lat : null,
        lng: coordsOk ? lng : null,
    };
}

/** The default `<name>PlaceId` / `<name>Lat` / `<name>Lng` contract. */
export function placeFieldNames(name: string): PlaceFieldNames {
    return { placeId: `${name}PlaceId`, lat: `${name}Lat`, lng: `${name}Lng` };
}

/** Pulls the fields straight from FormData. */
export function placeFieldsFromForm(formData: FormData, names: PlaceFieldNames): PlaceFields {
    return parsePlaceFields((k) => String(formData.get(k) ?? ""), names);
}
