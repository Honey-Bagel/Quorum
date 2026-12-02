import { describe, it, expect } from "vitest";
import {
    formatKm,
    formatTimeDifference,
    greatCircleMidpoint,
    haversineKm,
    hoursBetweenZones,
} from "../places/geo";
import { mapsSearchUrl } from "../places/maps-links";
import { parsePlaceFields, placeFieldNames } from "../places/parse";
import { airportByIata, lookupOrigin } from "../places/airports";
import { originCoordinates } from "../places/origin";
import { timezoneForCoords } from "../places/timezone";
import {
    buildOriginRows,
    groupStays,
    memberLineColor,
    originLabel,
    pickLabels,
    referenceInstantMs,
} from "../places/map-model";

const PDX = { lat: 45.589, lng: -122.598 };
const MNL = { lat: 14.509, lng: 121.02 };

describe("haversineKm", () => {
    it("is zero for the same point", () => {
        expect(haversineKm(PDX, PDX)).toBe(0);
    });

    it("matches a known long-haul distance", () => {
        // Manila to Portland is about 10,800 km.
        const km = haversineKm(MNL, PDX);
        expect(km).toBeGreaterThan(10_700);
        expect(km).toBeLessThan(10_900);
    });

    it("is symmetric", () => {
        expect(haversineKm(MNL, PDX)).toBeCloseTo(haversineKm(PDX, MNL), 6);
    });
});

describe("greatCircleMidpoint", () => {
    it("bulges poleward on a trans-Pacific arc", () => {
        const mid = greatCircleMidpoint(MNL, PDX);
        expect(mid.lat).toBeGreaterThan(Math.max(MNL.lat, PDX.lat));
        expect(Math.abs(mid.lng)).toBeGreaterThan(120);
    });

    it("is equidistant from both ends", () => {
        const mid = greatCircleMidpoint(MNL, PDX);
        expect(haversineKm(MNL, mid)).toBeCloseTo(haversineKm(mid, PDX), 0);
    });
});

describe("formatKm", () => {
    it("groups thousands and rounds", () => {
        expect(formatKm(10_520.4)).toBe("10,520 km");
    });
    it("does not claim precision under 10 km", () => {
        expect(formatKm(3)).toBe("under 10 km");
    });
});

describe("time difference", () => {
    // 15 Oct 2026 12:00 UTC: Manila is UTC+8, Portland is on PDT (UTC-7).
    const october = Date.parse("2026-10-15T12:00:00Z");

    it("reads real zone offsets", () => {
        expect(hoursBetweenZones("Asia/Manila", "America/Los_Angeles", october)).toBe(15);
    });

    it("follows DST: the same pair differs in winter", () => {
        const january = Date.parse("2026-01-15T12:00:00Z");
        expect(hoursBetweenZones("Asia/Manila", "America/Los_Angeles", january)).toBe(16);
    });

    it("handles half-hour zones", () => {
        expect(hoursBetweenZones("Asia/Kolkata", "UTC", october)).toBe(5.5);
        expect(formatTimeDifference(5.5)).toBe("5.5h time difference");
    });

    it("returns null for an unknown zone", () => {
        expect(hoursBetweenZones("Nowhere/Land", "UTC", october)).toBeNull();
    });

    it("words the result", () => {
        expect(formatTimeDifference(16)).toBe("16h time difference");
        expect(formatTimeDifference(0)).toBe("same time zone");
        expect(formatTimeDifference(null)).toBeNull();
    });
});

describe("mapsSearchUrl", () => {
    it("includes the place id when there is one", () => {
        const url = mapsSearchUrl({ name: "Nodoguro", placeId: "ChIJabcdefghij" });
        expect(url).toBe(
            "https://www.google.com/maps/search/?api=1&query=Nodoguro&query_place_id=ChIJabcdefghij",
        );
    });

    it("encodes the query", () => {
        expect(mapsSearchUrl({ name: "Café & Bar, 2nd St" })).toBe(
            "https://www.google.com/maps/search/?api=1&query=Caf%C3%A9+%26+Bar%2C+2nd+St",
        );
    });

    it("falls back to coordinates, then to null", () => {
        expect(mapsSearchUrl({ lat: 45.5, lng: -122.6 })).toContain("query=45.5%2C-122.6");
        expect(mapsSearchUrl({})).toBeNull();
        expect(mapsSearchUrl({ name: "  " })).toBeNull();
    });
});

describe("parsePlaceFields", () => {
    const names = placeFieldNames("destination");
    const read = (fields: Record<string, string>) => (k: string) => fields[k] ?? "";

    it("uses the <name>PlaceId / Lat / Lng contract", () => {
        expect(names).toEqual({
            placeId: "destinationPlaceId",
            lat: "destinationLat",
            lng: "destinationLng",
        });
    });

    it("accepts a valid place", () => {
        const out = parsePlaceFields(
            read({
                destinationPlaceId: "ChIJJXwQM-3EAFQRCJEyeTH4BPE",
                destinationLat: "45.5152",
                destinationLng: "-122.6784",
            }),
            names,
        );
        expect(out).toEqual({
            placeId: "ChIJJXwQM-3EAFQRCJEyeTH4BPE",
            lat: 45.5152,
            lng: -122.6784,
        });
    });

    it("treats everything as optional", () => {
        expect(parsePlaceFields(read({}), names)).toEqual({
            placeId: null,
            lat: null,
            lng: null,
        });
    });

    it("rejects out-of-range or malformed coordinates", () => {
        for (const [lat, lng] of [
            ["91", "0"],
            ["0", "181"],
            ["abc", "10"],
            ["1e5", "10"],
            ["10", ""],
        ]) {
            const out = parsePlaceFields(
                read({ destinationLat: lat, destinationLng: lng }),
                names,
            );
            expect(out.lat).toBeNull();
            expect(out.lng).toBeNull();
        }
    });

    it("never keeps half a coordinate pair", () => {
        const out = parsePlaceFields(read({ destinationLat: "45.5" }), names);
        expect(out.lat).toBeNull();
        expect(out.lng).toBeNull();
    });

    it("rejects a place id with unexpected characters", () => {
        const out = parsePlaceFields(read({ destinationPlaceId: "<script>alert(1)</script>" }), names);
        expect(out.placeId).toBeNull();
    });
});

describe("airport lookup", () => {
    it("finds a bare code in any case", () => {
        expect(airportByIata("PDX")?.city).toBe("Portland");
        expect(lookupOrigin("yyz")?.iata).toBe("YYZ");
    });

    it("finds a code inside text", () => {
        expect(lookupOrigin("Toronto (YYZ)")?.iata).toBe("YYZ");
        expect(lookupOrigin("YYZ - Toronto")?.iata).toBe("YYZ");
        expect(lookupOrigin("Manila MNL")?.iata).toBe("MNL");
    });

    it("resolves an unambiguous city to its main airport", () => {
        expect(lookupOrigin("Toronto")?.iata).toBe("YYZ");
        expect(lookupOrigin("Manila")?.iata).toBe("MNL");
    });

    it("refuses to guess an ambiguous or unknown place", () => {
        expect(lookupOrigin("Portland")).toBeNull();
        expect(lookupOrigin("my cousin's house")).toBeNull();
        expect(lookupOrigin("")).toBeNull();
        expect(lookupOrigin(null)).toBeNull();
    });

    it("gives coordinates a segment can store", () => {
        const out = originCoordinates("YYZ");
        expect(out.originLat).toBeCloseTo(43.676, 2);
        expect(out.originLng).toBeCloseTo(-79.629, 2);
        expect(originCoordinates("somewhere vague")).toEqual({ originLat: null, originLng: null });
    });
});

describe("timezoneForCoords", () => {
    it("finds the zone for a point", () => {
        expect(timezoneForCoords(PDX.lat, PDX.lng)).toBe("America/Los_Angeles");
        expect(timezoneForCoords(MNL.lat, MNL.lng)).toBe("Asia/Manila");
    });

    it("rejects out-of-range input", () => {
        expect(timezoneForCoords(95, 0)).toBeNull();
        expect(timezoneForCoords(0, 200)).toBeNull();
        expect(timezoneForCoords(Number.NaN, 0)).toBeNull();
    });
});

describe("originLabel", () => {
    it("expands a bare code with its city", () => {
        expect(originLabel("yyz", "Toronto")).toBe("Toronto (YYZ)");
    });
    it("keeps what the member typed otherwise", () => {
        expect(originLabel("Manila", "Manila (Pasay)")).toBe("Manila");
        expect(originLabel(null, null)).toBe("Unknown");
    });
});

describe("buildOriginRows", () => {
    const dest = { name: "Portland", lat: PDX.lat, lng: PDX.lng, zone: "America/Los_Angeles" };
    const at = Date.parse("2026-10-15T12:00:00Z");

    const members = [
        {
            name: "Sam",
            colorIndex: 2,
            originText: "SEA",
            airportCity: "Seattle",
            lat: 47.449,
            lng: -122.309,
            zone: "America/Los_Angeles",
        },
        {
            name: "Maya",
            colorIndex: 1,
            originText: "Manila",
            airportCity: "Manila (Pasay)",
            lat: MNL.lat,
            lng: MNL.lng,
            zone: "Asia/Manila",
        },
        {
            name: "Lee",
            colorIndex: 3,
            originText: "my place",
            airportCity: null,
            lat: null,
            lng: null,
            zone: null,
        },
    ];

    it("sorts furthest first and words each row", () => {
        const { rows } = buildOriginRows(members, dest, at);
        expect(rows.map((r) => r.name)).toEqual(["Maya", "Sam"]);
        expect(rows[0].line).toMatch(
            /^Maya · Manila → Portland · 10,\d{3} km · 15h time difference$/,
        );
        expect(rows[1].line).toBe(`Sam · Seattle (SEA) → Portland · ${rows[1].distance} · same time zone`);
    });

    it("reports members it could not place", () => {
        expect(buildOriginRows(members, dest, at).unplaced).toEqual(["Lee"]);
    });

    it("leaves the clock difference out when there is no reference instant", () => {
        const { rows } = buildOriginRows(members, dest, null);
        expect(rows[0].timeDifference).toBeNull();
        expect(rows[0].line).not.toContain("time");
    });
});

describe("groupStays", () => {
    it("shows a shared stay once, listing everyone", () => {
        const pins = groupStays([
            { memberName: "Maya", placeName: "Airbnb on Belmont", placeId: "ChIJaaaaaaaaaa", lat: 45.5, lng: -122.6 },
            { memberName: "Sam", placeName: "Airbnb on Belmont", placeId: "ChIJaaaaaaaaaa", lat: 45.5, lng: -122.6 },
            { memberName: "Lee", placeName: "Hotel", placeId: null, lat: 45.52, lng: -122.68 },
            { memberName: "Kim", placeName: "Hotel", placeId: null, lat: 45.52, lng: -122.68 },
            { memberName: "Ana", placeName: "No pin", placeId: null, lat: null, lng: null },
        ]);
        expect(pins).toHaveLength(2);
        expect(pins[0].people).toEqual(["Maya", "Sam"]);
        expect(pins[1].people).toEqual(["Lee", "Kim"]);
    });
});

describe("pickLabels", () => {
    const portland = { id: "dest", lat: 45.515, lng: -122.678 };
    const manila = { id: "maya", lat: 14.509, lng: 121.02 };
    const toronto = { id: "jae", lat: 43.677, lng: -79.631 };
    const chicago = { id: "alex", lat: 41.974, lng: -87.907 };
    const seattle = { id: "sam", lat: 47.606, lng: -122.332 };
    const vancouver = { id: "noah", lat: 49.283, lng: -123.121 };

    it("labels pins that are far apart", () => {
        expect(pickLabels([portland, manila, toronto])).toEqual(new Set(["dest", "maya", "jae"]));
    });

    it("drops labels that crowd an earlier, more important one", () => {
        const labelled = pickLabels([portland, manila, toronto, chicago, vancouver, seattle]);
        expect(labelled).toEqual(new Set(["dest", "maya", "jae"]));
    });

    it("keeps nearby labels when the whole map is that close", () => {
        // A city-scale map: Seattle and Portland are the whole spread.
        expect(pickLabels([portland, seattle])).toEqual(new Set(["dest", "sam"]));
    });

    it("handles one pin and none", () => {
        expect(pickLabels([portland])).toEqual(new Set(["dest"]));
        expect(pickLabels([])).toEqual(new Set());
    });
});

describe("referenceInstantMs", () => {
    it("prefers the trip start date", () => {
        expect(referenceInstantMs("2026-10-15", [5])).toBe(Date.parse("2026-10-15T12:00:00Z"));
    });
    it("falls back to the earliest arrival, then to null", () => {
        expect(referenceInstantMs(null, [900, 100])).toBe(100);
        expect(referenceInstantMs(null, [])).toBeNull();
    });
});

describe("memberLineColor", () => {
    it("wraps at ten like the avatar pastels", () => {
        expect(memberLineColor(1)).toBe(memberLineColor(11));
        expect(memberLineColor(1)).not.toBe(memberLineColor(2));
    });
});
