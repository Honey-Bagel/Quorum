import { describe, it, expect } from "vitest";
import { activityDirections, mapsDirectionsUrl } from "../places/maps-links";
import { MEMBER_LINE_COLORS, memberLineColor } from "../places/map-model";
import { buildDayPlans, formatLegKm, stopLine, undatedNote } from "../places/day-plan";
import { buildPickupPlans, stayKey, type PickupStay } from "../places/pickup-plan";

describe("mapsDirectionsUrl", () => {
    it("uses names and place ids when known", () => {
        const url = new URL(
            mapsDirectionsUrl({
                origin: { name: "Hotel Lucia", placeId: "pid1" },
                destination: { name: "Powell's", placeId: "pid2" },
                travelmode: "transit",
            })!,
        );
        expect(url.origin + url.pathname).toBe("https://www.google.com/maps/dir/");
        expect(url.searchParams.get("api")).toBe("1");
        expect(url.searchParams.get("origin")).toBe("Hotel Lucia");
        expect(url.searchParams.get("origin_place_id")).toBe("pid1");
        expect(url.searchParams.get("destination")).toBe("Powell's");
        expect(url.searchParams.get("destination_place_id")).toBe("pid2");
        expect(url.searchParams.get("travelmode")).toBe("transit");
    });

    it("falls back to lat,lng and omits optional params", () => {
        const url = new URL(
            mapsDirectionsUrl({
                origin: { lat: 45.5, lng: -122.6 },
                destination: { name: "Airport" },
            })!,
        );
        expect(url.searchParams.get("origin")).toBe("45.5,-122.6");
        expect(url.searchParams.has("origin_place_id")).toBe(false);
        expect(url.searchParams.has("travelmode")).toBe(false);
    });

    it("is null when an end has nothing to point at", () => {
        expect(mapsDirectionsUrl({ origin: {}, destination: { name: "x" } })).toBeNull();
        expect(mapsDirectionsUrl({ origin: { name: "x" }, destination: { name: " " } })).toBeNull();
    });
});

describe("memberLineColor (ten slots)", () => {
    it("has ten distinct colours and wraps at ten", () => {
        expect(new Set(MEMBER_LINE_COLORS).size).toBe(10);
        expect(memberLineColor(10)).toBe(MEMBER_LINE_COLORS[9]);
        expect(memberLineColor(11)).toBe(memberLineColor(1));
        expect(memberLineColor(0)).toBe(memberLineColor(10));
    });

    it("keeps 3:1 contrast on both a light and a dark map background", () => {
        const lum = (hex: string) => {
            const [r, g, b] = [1, 3, 5].map((i) => {
                const v = parseInt(hex.slice(i, i + 2), 16) / 255;
                return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
            });
            return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const ratio = (a: string, b: string) => {
            const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
            return (hi + 0.05) / (lo + 0.05);
        };
        for (const c of MEMBER_LINE_COLORS) {
            expect(ratio(c, "#f5f5f5")).toBeGreaterThanOrEqual(3);
            expect(ratio(c, "#242f3e")).toBeGreaterThanOrEqual(3);
        }
    });
});

describe("buildDayPlans", () => {
    const ZONE = "America/Los_Angeles";
    // 2026-10-25 in Portland is PDT (UTC-7).
    const at = (iso: string) => Date.parse(iso);
    const stay = { name: "Hotel Lucia", lat: 45.521, lng: -122.678 };

    const acts = [
        { id: "b", title: "Dinner", placeName: "Le Pigeon", placeLat: 45.522, placeLng: -122.66, startsAtMs: at("2026-10-26T01:30:00Z") },
        { id: "a", title: "Artist Alley", placeName: "Oregon Convention Center", placeLat: 45.529, placeLng: -122.663, startsAtMs: at("2026-10-25T17:00:00Z") },
        { id: "c", title: "Cancelled thing", status: "cancelled", placeName: "X", placeLat: 45.5, placeLng: -122.6, startsAtMs: at("2026-10-25T18:00:00Z") },
        { id: "d", title: "Undated", placeName: "Y", placeLat: 45.5, placeLng: -122.6, startsAtMs: null },
        { id: "e", title: "Walk", placeName: null, startsAtMs: at("2026-10-25T20:00:00Z") },
        { id: "f", title: "Next day", placeName: "Z", placeLat: 45.51, placeLng: -122.67, startsAtMs: at("2026-10-26T19:00:00Z") },
    ];

    it("groups by day in the trip zone, not UTC", () => {
        const { days } = buildDayPlans(acts, ZONE, stay);
        // Dinner at 01:30Z on the 26th is 6:30pm on the 25th in Portland.
        expect(days.map((d) => d.key)).toEqual(["2026-10-25", "2026-10-26"]);
        expect(days[0].label).toBe("Sun 25 Oct");
        expect(days[0].stops.map((s) => s.id)).toEqual(["a", "b"]);
    });

    it("numbers stops, renders times in the zone and measures legs", () => {
        const [day] = buildDayPlans(acts, ZONE, stay).days;
        expect(day.stops.map((s) => s.n)).toEqual([1, 2]);
        expect(day.stops[0].timeLabel).toBe("10:00am");
        expect(day.stops[1].timeLabel).toBe("6:30pm");
        expect(day.stops[0].legLabel).toMatch(/ km from your stay$/);
        expect(day.stops[1].legLabel).toMatch(/ from previous$/);
        expect(stopLine(day.stops[0])).toMatch(
            /^1 · 10:00am Artist Alley \(Oregon Convention Center\) · [\d.]+ km from your stay$/,
        );
    });

    it("links each leg, the first from the stay", () => {
        const [day] = buildDayPlans(acts, ZONE, stay).days;
        const first = new URL(day.stops[0].directionsUrl!);
        expect(first.searchParams.get("origin")).toBe("Hotel Lucia");
        const second = new URL(day.stops[1].directionsUrl!);
        expect(second.searchParams.get("origin")).toBe("Oregon Convention Center");
        expect(second.searchParams.get("destination")).toBe("Le Pigeon");
    });

    it("starts at the first stop when no stay is known", () => {
        const [day] = buildDayPlans(acts, ZONE, null).days;
        expect(day.stops[0].legLabel).toBeNull();
        expect(day.stops[0].directionsUrl).toBeNull();
        expect(day.stops[1].legLabel).toMatch(/from previous$/);
    });

    it("counts undated and placeless activities, drops cancelled ones", () => {
        const plans = buildDayPlans(acts, ZONE, stay);
        expect(plans.undated).toBe(1);
        expect(plans.days[0].noPlaceCount).toBe(1);
        expect(plans.days.flatMap((d) => d.stops.map((s) => s.id))).not.toContain("c");
        expect(undatedNote(2)).toBe("2 activities without a time aren't shown");
        expect(undatedNote(1)).toBe("1 activity without a time isn't shown");
        expect(undatedNote(0)).toBeNull();
    });
});

describe("formatLegKm", () => {
    it("is finer than formatKm for short hops", () => {
        expect(formatLegKm(0.35)).toBe("350 m");
        expect(formatLegKm(2.14)).toBe("2.1 km");
        expect(formatLegKm(12.4)).toBe("12 km");
    });
});

describe("buildPickupPlans", () => {
    const zone = "America/Los_Angeles";
    const pdx = { iata: "PDX", city: "Portland", lat: 45.589, lng: -122.598 };
    const hotel: PickupStay = {
        name: "Hotel Lucia",
        lat: 45.521,
        lng: -122.678,
        key: stayKey({ lat: 45.521, lng: -122.678 }),
    };
    const events = [
        { memberId: "m1", at: Date.parse("2026-10-24T22:10:00Z"), location: "PDX" },
        { memberId: "m2", at: Date.parse("2026-10-24T22:40:00Z"), location: "PDX" },
        { memberId: "m3", at: Date.parse("2026-10-25T10:00:00Z"), location: "SEA" },
    ];
    const names = { m1: "Maya", m2: "Sam", m3: "Lee" };
    const airportFor = (l: string | null) => (l === "PDX" ? pdx : null);

    it("labels who lands when and links airport to the shared stay", () => {
        const [plan, ...rest] = buildPickupPlans({
            events,
            names,
            stays: { m1: hotel, m2: hotel },
            zone,
            airportFor,
        });
        expect(rest).toHaveLength(0);
        expect(plan.whoLands).toBe("Maya 3:10pm, Sam 3:40pm");
        expect(plan.airport?.iata).toBe("PDX");
        expect(plan.stay?.name).toBe("Hotel Lucia");
        expect(plan.distance).toMatch(/km$/);
        const url = new URL(plan.directionsUrl!);
        expect(url.searchParams.get("origin")).toBe("PDX airport");
        expect(url.searchParams.get("destination")).toBe("Hotel Lucia");
        expect(url.searchParams.get("travelmode")).toBe("driving");
    });

    it("needs two people at a stay, and still works without any", () => {
        const [lone] = buildPickupPlans({ events, names, stays: { m1: hotel }, zone, airportFor });
        expect(lone.stay).toBeNull();
        expect(lone.directionsUrl).toBeNull();
        const [none] = buildPickupPlans({
            events,
            names,
            stays: {},
            zone,
            airportFor: () => null,
        });
        expect(none.airport).toBeNull();
        expect(none.whoLands).toBe("Maya 3:10pm, Sam 3:40pm");
    });
});

describe("activityDirections", () => {
    const place = { name: "Powell's", placeId: "p1", lat: 45.52, lng: -122.68 };
    const stay = { name: "Hotel Lucia", lat: 45.52, lng: -122.67 };
    const dest = { name: "Portland, OR", lat: 45.5, lng: -122.6 };

    it("prefers the viewer's stay", () => {
        const link = activityDirections(place, stay, dest)!;
        expect(link.label).toBe("Directions from your stay");
        expect(new URL(link.url).searchParams.get("origin")).toBe("Hotel Lucia");
    });

    it("falls back to the trip destination, then to nothing", () => {
        expect(activityDirections(place, null, dest)!.label).toBe("Directions from Portland, OR");
        expect(activityDirections(place, null, null)).toBeNull();
        expect(activityDirections({}, stay, dest)).toBeNull();
    });
});
