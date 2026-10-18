import { describe, it, expect } from "vitest";
import { previewRebalance, rebalanceSteps } from "../rebalance";
import { computeBurden, type ExpenseInput, type MemberCostInput } from "../burden";

const equal = (...ids: string[]) => ids.map((userId) => ({ userId, weight: 1 }));

/**
 * The scenario the whole product exists for: one person flew across the
 * continent, one person drove twenty minutes.
 */
const members: MemberCostInput[] = [
    { memberId: "maya", travelCents: 61_200, lodgingCents: 0 },
    { memberId: "alex", travelCents: 28_400, lodgingCents: 0 },
    { memberId: "noah", travelCents: 4_800, lodgingCents: 0 },
    { memberId: "sam", travelCents: 0, lodgingCents: 0 },
];

const expenses: ExpenseInput[] = [
    {
        id: "airbnb",
        payerId: "sam",
        amountCents: 124_000,
        shares: equal("maya", "alex", "noah", "sam"),
    },
    {
        id: "badges",
        payerId: "maya",
        amountCents: 39_000,
        shares: equal("maya", "alex", "noah", "sam"),
    },
];

describe("previewRebalance", () => {
    it("at 0 leaves the even split untouched", () => {
        const even = computeBurden(members, expenses);
        const p = previewRebalance(members, expenses, 0);
        expect(p.result.spreadCents).toBe(even.spreadCents);
        for (const id of Object.keys(p.deltas)) {
            expect(Math.abs(p.deltas[id])).toBeLessThanOrEqual(1);
        }
    });

    it("at 1 collapses the spread to near zero", () => {
        const even = computeBurden(members, expenses);
        const p = previewRebalance(members, expenses, 1);
        expect(p.result.spreadCents).toBeLessThan(even.spreadCents);
        // Penny rounding means "equal" is within a few cents, not exactly 0.
        expect(p.result.spreadCents).toBeLessThan(500);
    });

    it("moves cost away from the person who travelled furthest", () => {
        const p = previewRebalance(members, expenses, 1);
        expect(p.deltas["maya"]).toBeLessThan(0);
        expect(p.deltas["sam"]).toBeGreaterThan(0);
    });

    it("narrows the spread monotonically as the dial advances", () => {
        const spreads = [0, 0.25, 0.5, 0.75, 1].map(
            (a) => previewRebalance(members, expenses, a).result.spreadCents,
        );
        for (let i = 1; i < spreads.length; i++) {
            expect(spreads[i]).toBeLessThanOrEqual(spreads[i - 1]);
        }
    });

    it("never changes how much money the group is spending in total", () => {
        const before = computeBurden(members, expenses).totalCents;
        for (const a of [0, 0.3, 0.7, 1]) {
            expect(previewRebalance(members, expenses, a).result.totalCents).toBe(before);
        }
    });

    it("keeps every cent of every expense assigned", () => {
        const p = previewRebalance(members, expenses, 1);
        const shared = p.result.rows.reduce((s, r) => s + r.sharedCents, 0);
        expect(shared).toBe(expenses.reduce((s, e) => s + e.amountCents, 0));
    });

    it("clamps a dial beyond its range instead of extrapolating", () => {
        expect(previewRebalance(members, expenses, 5).amount).toBe(1);
        expect(previewRebalance(members, expenses, -5).amount).toBe(0);
    });

    it("does not assign weight to a member excluded from an expense", () => {
        const partial: ExpenseInput[] = [
            {
                id: "dinner",
                payerId: "sam",
                amountCents: 31_840,
                shares: equal("maya", "alex"),
            },
        ];
        const p = previewRebalance(members, partial, 1);
        expect(p.weights["dinner"]["noah"]).toBeUndefined();
        expect(p.result.rows.find((r) => r.memberId === "noah")!.sharedCents).toBe(0);
    });

    it("handles a member whose travel already exceeds the average", () => {
        // Maya's travel alone is above the group average, so her equalized
        // target is negative and gets clamped to zero. She should pay nothing
        // shared, and the math must still assign every cent.
        const extreme: MemberCostInput[] = [
            { memberId: "maya", travelCents: 500_000, lodgingCents: 0 },
            { memberId: "sam", travelCents: 0, lodgingCents: 0 },
        ];
        const e: ExpenseInput[] = [
            { id: "1", payerId: "sam", amountCents: 20_000, shares: equal("maya", "sam") },
        ];
        const p = previewRebalance(extreme, e, 1);
        const shared = p.result.rows.reduce((s, r) => s + r.sharedCents, 0);
        expect(shared).toBe(20_000);
        expect(p.result.rows.find((r) => r.memberId === "maya")!.sharedCents).toBeLessThan(
            p.result.rows.find((r) => r.memberId === "sam")!.sharedCents,
        );
    });

    it("survives a trip with no expenses", () => {
        const p = previewRebalance(members, [], 1);
        expect(p.result.rows.every((r) => r.sharedCents === 0)).toBe(true);
    });
});

/**
 * Members in different subsets of the expenses — the shape every real trip
 * has. Maya has her own hotel so she is not in the Airbnb; only Alex and Jae
 * shared the airport Uber. (The seeded demo trip, in miniature.)
 */
describe("previewRebalance with uneven participation", () => {
    const people: MemberCostInput[] = [
        { memberId: "sam", travelCents: 6_800, lodgingCents: 0 },
        { memberId: "maya", travelCents: 114_000, lodgingCents: 38_400 },
        { memberId: "alex", travelCents: 41_200, lodgingCents: 0 },
        { memberId: "jae", travelCents: 52_000, lodgingCents: 0 },
        { memberId: "liz", travelCents: 9_600, lodgingCents: 0 },
        { memberId: "noah", travelCents: 5_400, lodgingCents: 0 },
    ];
    const all = ["sam", "maya", "alex", "jae", "liz", "noah"];
    const trip: ExpenseInput[] = [
        { id: "airbnb", payerId: "sam", amountCents: 114_000, shares: equal(...all.filter((m) => m !== "maya")) },
        { id: "groceries", payerId: "liz", amountCents: 14_260, shares: equal(...all) },
        { id: "dinner", payerId: "alex", amountCents: 23_600, shares: equal(...all) },
        { id: "uber", payerId: "jae", amountCents: 4_840, shares: equal("alex", "jae") },
    ];

    it("at 0 reproduces the current split exactly", () => {
        // The bug: "Split evenly" gave each member one fraction across every
        // expense they were in, so Alex and Jae (also in the Uber) were
        // weighted above Maya on the shared groceries and dinner, and applying
        // "Split evenly" moved about $10 onto each of them.
        const current = computeBurden(people, trip);
        const p = previewRebalance(people, trip, 0);
        expect(p.result.spreadCents).toBe(current.spreadCents);
        for (const row of p.result.rows) {
            const before = current.rows.find((r) => r.memberId === row.memberId)!;
            expect(row.sharedCents).toBe(before.sharedCents);
        }
        expect(Object.values(p.deltas).every((d) => d === 0)).toBe(true);
    });

    it("at 0 hands back the weights already stored", () => {
        const p = previewRebalance(people, trip, 0);
        for (const e of trip) {
            for (const s of e.shares) expect(p.weights[e.id][s.userId]).toBe(s.weight);
        }
    });

    it("narrows the spread monotonically as the dial advances", () => {
        const spreads = [0, 0.25, 0.5, 0.75, 1].map(
            (a) => previewRebalance(people, trip, a).result.spreadCents,
        );
        for (let i = 1; i < spreads.length; i++) {
            expect(spreads[i]).toBeLessThanOrEqual(spreads[i - 1]);
        }
        expect(spreads[4]).toBeLessThan(spreads[0]);
    });

    it("keeps every cent assigned and every exclusion intact", () => {
        const p = previewRebalance(people, trip, 1);
        const shared = p.result.rows.reduce((s, r) => s + r.sharedCents, 0);
        expect(shared).toBe(114_000 + 14_260 + 23_600 + 4_840);
        expect(p.weights["airbnb"]["maya"]).toBeUndefined();
        expect(p.weights["uber"]["sam"]).toBeUndefined();
    });

    it("moves shared cost from the highest burden to the lowest at halfway", () => {
        const half = previewRebalance(people, trip, 0.5);
        const even = computeBurden(people, trip);
        const total = (id: string, r = half.result) => r.rows.find((x) => x.memberId === id)!.sharedCents;
        // Maya carries the most and so gives up shared cost; Sam the least and takes it on.
        expect(total("maya")).toBeLessThan(total("maya", even));
        expect(total("sam")).toBeGreaterThan(total("sam", even));
    });

    it("at 1 gives a member already above the average no shared cost", () => {
        // Maya's flight and hotel alone exceed the group average, so her
        // equalized target clamps to zero and the fit takes her share to 0.
        const p = previewRebalance(people, trip, 1);
        expect(p.result.rows.find((r) => r.memberId === "maya")!.sharedCents).toBe(0);
        // She stays in the expenses she was in — a tiny weight, not removed.
        expect(p.weights["dinner"]["maya"]).toBeGreaterThan(0);
    });
});

describe("rebalanceSteps", () => {
    it("returns the three labelled stops the UI renders", () => {
        const steps = rebalanceSteps(members, expenses);
        expect(steps.map((s) => s.amount)).toEqual([0, 0.5, 1]);
        expect(steps[0].result.spreadCents).toBeGreaterThan(steps[2].result.spreadCents);
    });
});
