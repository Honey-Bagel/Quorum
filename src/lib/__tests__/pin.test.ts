import { describe, it, expect } from "vitest";
import { haversineKm } from "../places/geo";
import { parsePlaceFields, placeFieldNames } from "../places/parse";
import { formatCoords, nudgePin, placeIdAfterPin } from "../places/pin";

const HERE = { lat: 45.589, lng: -122.598 };
const ID = "ChIJabcdefghij123";

describe("placeIdAfterPin", () => {
    it("keeps the id for a small adjustment", () => {
        const pin = nudgePin(HERE, "north", 30);
        expect(placeIdAfterPin(ID, HERE, pin)).toBe(ID);
    });

    it("drops the id past 50 m", () => {
        const pin = nudgePin(HERE, "east", 80);
        expect(placeIdAfterPin(ID, HERE, pin)).toBe("");
    });

    it("drops the id when there is no known location", () => {
        expect(placeIdAfterPin(ID, null, HERE)).toBe("");
    });

    it("stays empty with no id", () => {
        expect(placeIdAfterPin("", HERE, HERE)).toBe("");
    });
});

describe("nudgePin", () => {
    it("moves about the requested distance in each direction", () => {
        for (const d of ["north", "south", "east", "west"] as const) {
            const m = haversineKm(HERE, nudgePin(HERE, d, 100)) * 1000;
            expect(m).toBeGreaterThan(98);
            expect(m).toBeLessThan(102);
        }
    });

    it("clamps latitude and wraps longitude", () => {
        expect(nudgePin({ lat: 85, lng: 0 }, "north", 10_000).lat).toBe(85);
        expect(nudgePin({ lat: 0, lng: 179.9999 }, "east", 100).lng).toBeLessThan(-179);
    });
});

describe("pin round trip through the server parser", () => {
    it("accepts coordinates without a place id", () => {
        const names = placeFieldNames("venue");
        const pin = nudgePin(HERE, "south", 10);
        const fields = parsePlaceFields(
            (k) => ({ venuePlaceId: "", venueLat: String(pin.lat), venueLng: String(pin.lng) })[k] ?? "",
            names,
        );
        expect(fields).toEqual({ placeId: null, lat: pin.lat, lng: pin.lng });
        expect(formatCoords(pin)).toMatch(/^-?\d+\.\d{6}, -?\d+\.\d{6}$/);
    });
});
