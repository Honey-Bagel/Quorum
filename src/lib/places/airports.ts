/**
 * Offline origin lookup: "YYZ", "Toronto (YYZ)", "YYZ - Toronto" or a city
 * name that matches exactly one airport city. Server-only because it imports
 * the airport table; never import this from a "use client" file.
 *
 * Deliberately returns null rather than guessing. A wrong pin is worse than no
 * pin, and the app does not call a paid geocoder from the server.
 */

import { AIRPORT_ROWS } from "./airports-data";

export interface AirportHit {
    iata: string;
    lat: number;
    lng: number;
    city: string;
}

interface Entry extends AirportHit {
    rank: number;
}

let byIata: Map<string, Entry> | null = null;
let byCity: Map<string, Entry[]> | null = null;

function normalizeCity(city: string) {
    return city
        .replace(/\(.*?\)/g, " ")
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, " ")
        .trim();
}

function load() {
    if (byIata && byCity) return { byIata, byCity };
    const iataMap = new Map<string, Entry>();
    const cityMap = new Map<string, Entry[]>();
    for (const line of AIRPORT_ROWS.split("\n")) {
        if (!line) continue;
        const [iata, lat, lng, city, rank] = line.split("|");
        const entry: Entry = { iata, lat: Number(lat), lng: Number(lng), city, rank: Number(rank) };
        iataMap.set(iata, entry);
        const key = normalizeCity(city);
        if (key) cityMap.set(key, [...(cityMap.get(key) ?? []), entry]);
    }
    byIata = iataMap;
    byCity = cityMap;
    return { byIata: iataMap, byCity: cityMap };
}

function toHit(e: Entry): AirportHit {
    return { iata: e.iata, lat: e.lat, lng: e.lng, city: e.city };
}

export function airportByIata(code: string): AirportHit | null {
    const hit = load().byIata.get(code.trim().toUpperCase());
    return hit ? toHit(hit) : null;
}

/** Resolve a free-text journey origin to coordinates, or null. */
export function lookupOrigin(text: string | null | undefined): AirportHit | null {
    const raw = (text ?? "").trim();
    if (!raw) return null;
    const tables = load();

    // A bare code, in any case.
    if (/^[A-Za-z]{3}$/.test(raw)) {
        const hit = tables.byIata.get(raw.toUpperCase());
        if (hit) return toHit(hit);
    }

    // "Toronto (YYZ)" or "YYZ - Toronto": the code must be typed in capitals so
    // an ordinary word is never mistaken for one.
    const paren = raw.match(/\(([A-Z]{3})\)/);
    const lead = raw.match(/^([A-Z]{3})(?=[\s,:\-–—/])/);
    const trail = raw.match(/[\s,\-–—/]([A-Z]{3})$/);
    for (const m of [paren, lead, trail]) {
        const hit = m ? tables.byIata.get(m[1]) : undefined;
        if (hit) return toHit(hit);
    }

    // A city name: only when it points at one airport, or one clearly biggest.
    const matches = tables.byCity.get(normalizeCity(raw));
    if (matches && matches.length > 0) {
        const top = Math.max(...matches.map((m) => m.rank));
        const best = matches.filter((m) => m.rank === top);
        if (best.length === 1) return toHit(best[0]);
    }

    return null;
}
