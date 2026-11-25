import { describe, expect, it } from "vitest";
import { stageLine, statusCardToken, statusLine, verifyStatusCardToken } from "../status-card";

const TRIP = "0b6c1f0e-3a4b-4c5d-8e9f-0a1b2c3d4e5f";
const KEY = "test-secret";

describe("status card tokens", () => {
    it("round-trips a trip id", () => {
        const token = statusCardToken(TRIP, KEY)!;
        expect(verifyStatusCardToken(token, KEY)).toBe(TRIP);
    });

    it("never contains anything but the trip id and the mac", () => {
        const token = statusCardToken(TRIP, KEY)!;
        expect(token.startsWith(`${TRIP}.`)).toBe(true);
        expect(token.split(".")).toHaveLength(2);
    });

    it("rejects a token signed with another key", () => {
        const token = statusCardToken(TRIP, "other")!;
        expect(verifyStatusCardToken(token, KEY)).toBeNull();
    });

    it("rejects a token moved onto another trip", () => {
        const token = statusCardToken(TRIP, KEY)!;
        const other = "1b6c1f0e-3a4b-4c5d-8e9f-0a1b2c3d4e5f";
        expect(verifyStatusCardToken(`${other}.${token.split(".")[1]}`, KEY)).toBeNull();
    });

    it("issues nothing without a secret", () => {
        expect(statusCardToken(TRIP, null)).toBeNull();
        expect(verifyStatusCardToken(`${TRIP}.x`, null)).toBeNull();
    });

    it("rejects junk", () => {
        expect(verifyStatusCardToken("nope", KEY)).toBeNull();
        expect(verifyStatusCardToken("../../etc.passwd", KEY)).toBeNull();
    });
});

describe("statusLine", () => {
    it("names every group that has people in it", () => {
        expect(statusLine({ total: 6, committed: 2, pledged: 3, out: 0 })).toBe(
            "2 of 6 booked · 3 pledged · 1 undecided",
        );
    });

    it("drops empty groups", () => {
        expect(statusLine({ total: 4, committed: 4, pledged: 0, out: 0 })).toBe("4 of 4 booked");
    });
});

describe("stageLine", () => {
    const c = { total: 6, committed: 2, pledged: 3, out: 0 };
    it("shows the tally while the group is deciding or booking", () => {
        expect(stageLine("forming", c)).toBe(statusLine(c));
        expect(stageLine("booking", c)).toBe(statusLine(c));
    });
    it("drops the tally once the trip is on", () => {
        expect(stageLine("on-the-ground", c, { number: 2, count: 3 })).toBe(
            "Happening now · day 2 of 3",
        );
    });
    it("says the trip is over at wrap-up", () => {
        expect(stageLine("wrap-up", c)).toMatch(/over/);
    });
});
