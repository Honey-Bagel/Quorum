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

describe("rebalanceSteps", () => {
    it("returns the three labelled stops the UI renders", () => {
        const steps = rebalanceSteps(members, expenses);
        expect(steps.map((s) => s.amount)).toEqual([0, 0.5, 1]);
        expect(steps[0].result.spreadCents).toBeGreaterThan(steps[2].result.spreadCents);
    });
});
