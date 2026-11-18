import { describe, expect, it } from "vitest";
import {
    buildExampleSeed,
    exampleEmail,
    isExampleCode,
    isExampleEmail,
    VIEWER_KEY,
} from "../example-seed";
import { solveOverlap } from "../overlap";
import { computeBurden } from "../burden";
import { generateInviteCode } from "../invite";

const NOW = new Date("2026-11-18T15:00:00Z");

describe("buildExampleSeed", () => {
    const seed = buildExampleSeed(NOW);

    it("puts every date in the future", () => {
        expect(seed.decisionDeadline.getTime()).toBeGreaterThan(NOW.getTime());
        expect(seed.startDate > "2026-11-18").toBe(true);
        for (const p of seed.people) {
            for (const s of p.segments) expect(s.at.getTime()).toBeGreaterThan(NOW.getTime());
        }
    });

    it("keeps the trip span consistent with the journeys", () => {
        expect(seed.startDate <= seed.endDate).toBe(true);
        const arrivals = seed.people.flatMap((p) => p.segments.filter((s) => s.kind === "arrival"));
        const first = Math.min(...arrivals.map((s) => s.at.getTime()));
        // 2026-11-12 local is the day after the first arrival's UTC day minus one
        // at most: the start date is within a day of the first arrival instant.
        expect(Math.abs(Date.parse(`${seed.startDate}T12:00:00Z`) - first)).toBeLessThan(2 * 86_400_000);
    });

    it("has one organizer, the viewer, with nothing entered yet", () => {
        const organizers = seed.people.filter((p) => p.role === "organizer");
        expect(organizers).toHaveLength(1);
        expect(organizers[0].key).toBe(VIEWER_KEY);
        expect(organizers[0].segments).toHaveLength(0);
    });

    it("gives each member a distinct colour", () => {
        const colours = seed.people.map((p) => p.colorIndex);
        expect(new Set(colours).size).toBe(colours.length);
    });

    it("references only known people in expenses, with integer cents", () => {
        const keys = new Set(seed.people.map((p) => p.key));
        for (const e of seed.expenses) {
            expect(keys.has(e.payerKey)).toBe(true);
            for (const k of e.sharerKeys) expect(keys.has(k)).toBe(true);
            expect(Number.isInteger(e.amountCents)).toBe(true);
        }
    });

    it("produces a real overlap window and a burden that adds up", () => {
        const presences = seed.people
            .filter((p) => p.segments.length === 2)
            .map((p) => ({
                memberId: p.key,
                arrival: p.segments[0].at.getTime(),
                departure: p.segments[1].at.getTime(),
            }));
        expect(solveOverlap(presences).window).not.toBeNull();

        const total = seed.expenses.reduce((s, e) => s + e.amountCents, 0);
        const burden = computeBurden(
            seed.people.map((p) => ({ memberId: p.key, travelCents: 0, lodgingCents: 0 })),
            seed.expenses.map((e) => ({
                id: e.key,
                payerId: e.payerKey,
                amountCents: e.amountCents,
                shares: e.sharerKeys.map((userId) => ({ userId, weight: 1 })),
            })),
        );
        expect(burden.totalCents).toBe(total);
    });

    it("is deterministic for a given clock", () => {
        expect(buildExampleSeed(NOW)).toEqual(seed);
    });
});

describe("example recognition", () => {
    it("recognises the reserved invite prefix, which real codes cannot have", () => {
        expect(isExampleCode("ex-abcd2345")).toBe(true);
        for (let i = 0; i < 50; i++) expect(isExampleCode(generateInviteCode())).toBe(false);
    });

    it("recognises placeholder emails", () => {
        expect(isExampleEmail(exampleEmail("0f0f"))).toBe(true);
        expect(isExampleEmail("Someone@Quorum.Invalid")).toBe(true);
        expect(isExampleEmail("maya@example.com")).toBe(false);
        expect(isExampleEmail("")).toBe(false);
    });
});
