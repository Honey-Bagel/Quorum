import { describe, it, expect } from "vitest";
import {
    splitCents,
    shareOf,
    computeBurden,
    simplifyDebts,
    type ExpenseInput,
    type MemberCostInput,
} from "../burden";

const equal = (...ids: string[]) => ids.map((userId) => ({ userId, weight: 1 }));

describe("splitCents", () => {
    it("splits evenly when it divides cleanly", () => {
        expect(splitCents(900, equal("a", "b", "c"))).toEqual({ a: 300, b: 300, c: 300 });
    });

    it("distributes remainder pennies so the sum is exact", () => {
        const out = splitCents(1000, equal("a", "b", "c"));
        expect(Object.values(out).reduce((s, v) => s + v, 0)).toBe(1000);
        // 333.33 each: two members get the extra penny.
        expect(Object.values(out).sort()).toEqual([333, 333, 334]);
    });

    it("never loses or invents a cent across many awkward splits", () => {
        for (let amount = 1; amount <= 200; amount++) {
            for (let n = 1; n <= 7; n++) {
                const ids = Array.from({ length: n }, (_, i) => `m${i}`);
                const out = splitCents(amount, equal(...ids));
                const sum = Object.values(out).reduce((s, v) => s + v, 0);
                expect(sum).toBe(amount);
            }
        }
    });

    it("honours unequal weights", () => {
        const out = splitCents(1000, [
            { userId: "a", weight: 3 },
            { userId: "b", weight: 1 },
        ]);
        expect(out).toEqual({ a: 750, b: 250 });
    });

    it("falls back to an even split when all weights are zero", () => {
        const out = splitCents(900, [
            { userId: "a", weight: 0 },
            { userId: "b", weight: 0 },
        ]);
        expect(out).toEqual({ a: 450, b: 450 });
    });

    it("returns nothing for an expense with no participants", () => {
        expect(splitCents(1000, [])).toEqual({});
    });

    it("gives a member excluded from an expense no share", () => {
        const e: ExpenseInput = {
            id: "dinner",
            payerId: "a",
            amountCents: 3000,
            shares: equal("a", "b"),
        };
        expect(shareOf(e, "c")).toBe(0);
    });
});

describe("computeBurden", () => {
    const members: MemberCostInput[] = [
        { memberId: "maya", travelCents: 61_200, lodgingCents: 0 },
        { memberId: "sam", travelCents: 0, lodgingCents: 0 },
        { memberId: "noah", travelCents: 4_800, lodgingCents: 0 },
    ];

    const expenses: ExpenseInput[] = [
        {
            id: "airbnb",
            payerId: "sam",
            amountCents: 90_000,
            shares: equal("maya", "sam", "noah"),
        },
    ];

    it("adds travel, lodging and the weighted shared portion", () => {
        const b = computeBurden(members, expenses);
        const maya = b.rows.find((r) => r.memberId === "maya")!;
        expect(maya.sharedCents).toBe(30_000);
        expect(maya.totalCents).toBe(91_200);
    });

    it("sorts rows high to low", () => {
        const b = computeBurden(members, expenses);
        expect(b.rows.map((r) => r.memberId)).toEqual(["maya", "noah", "sam"]);
    });

    it("reports spread as highest minus lowest", () => {
        const b = computeBurden(members, expenses);
        expect(b.highestMemberId).toBe("maya");
        expect(b.lowestMemberId).toBe("sam");
        expect(b.spreadCents).toBe(61_200);
    });

    it("total equals all personal costs plus all shared expenses", () => {
        const b = computeBurden(members, expenses);
        expect(b.totalCents).toBe(61_200 + 4_800 + 90_000);
    });

    it("excludes a member from an expense they did not share", () => {
        const b = computeBurden(members, [
            {
                id: "dinner",
                payerId: "sam",
                amountCents: 6_000,
                shares: equal("maya", "sam"),
            },
        ]);
        expect(b.rows.find((r) => r.memberId === "noah")!.sharedCents).toBe(0);
    });

    it("handles a trip with no expenses yet", () => {
        const b = computeBurden(members, []);
        expect(b.rows.every((r) => r.sharedCents === 0)).toBe(true);
        expect(b.spreadCents).toBe(61_200);
    });

    it("handles no members without dividing by zero", () => {
        const b = computeBurden([], []);
        expect(b.averageCents).toBe(0);
        expect(b.spreadCents).toBe(0);
        expect(b.highestMemberId).toBeNull();
    });
});

describe("simplifyDebts", () => {
    it("produces a single transfer for the simplest case", () => {
        const { transfers } = simplifyDebts([
            { id: "e1", payerId: "a", amountCents: 1000, shares: equal("a", "b") },
        ]);
        expect(transfers).toEqual([
            { fromMemberId: "b", toMemberId: "a", amountCents: 500 },
        ]);
    });

    it("nets out a circular debt entirely", () => {
        // a paid for b, b paid for c, c paid for a — all equal. Nobody owes.
        const { transfers } = simplifyDebts([
            { id: "1", payerId: "a", amountCents: 1000, shares: equal("b") },
            { id: "2", payerId: "b", amountCents: 1000, shares: equal("c") },
            { id: "3", payerId: "c", amountCents: 1000, shares: equal("a") },
        ]);
        expect(transfers).toHaveLength(0);
    });

    it("settles every balance to zero", () => {
        const expenses: ExpenseInput[] = [
            { id: "1", payerId: "a", amountCents: 12_400, shares: equal("a", "b", "c", "d") },
            { id: "2", payerId: "b", amountCents: 3_184, shares: equal("a", "b", "c") },
            { id: "3", payerId: "c", amountCents: 3_900, shares: equal("a", "b", "c", "d") },
            { id: "4", payerId: "d", amountCents: 480, shares: equal("a", "d") },
        ];

        const { transfers } = simplifyDebts(expenses);

        // Reconstruct balances and confirm the transfers clear them.
        const net: Record<string, number> = {};
        for (const e of expenses) {
            const split = splitCents(e.amountCents, e.shares);
            net[e.payerId] = (net[e.payerId] ?? 0) + e.amountCents;
            for (const s of e.shares) {
                net[s.userId] = (net[s.userId] ?? 0) - split[s.userId];
            }
        }
        for (const tr of transfers) {
            net[tr.fromMemberId] += tr.amountCents;
            net[tr.toMemberId] -= tr.amountCents;
        }
        for (const v of Object.values(net)) expect(v).toBe(0);
    });

    it("needs at most n-1 transfers", () => {
        const expenses: ExpenseInput[] = [
            { id: "1", payerId: "a", amountCents: 10_000, shares: equal("a", "b", "c", "d", "e") },
            { id: "2", payerId: "b", amountCents: 2_500, shares: equal("a", "b", "c", "d", "e") },
            { id: "3", payerId: "c", amountCents: 700, shares: equal("c", "d") },
        ];
        const { transfers } = simplifyDebts(expenses);
        const people = new Set(transfers.flatMap((t) => [t.fromMemberId, t.toMemberId]));
        expect(transfers.length).toBeLessThanOrEqual(Math.max(0, people.size - 1));
    });

    it("reports the naive count it simplified from", () => {
        const { transfers, naiveCount } = simplifyDebts([
            { id: "1", payerId: "a", amountCents: 3000, shares: equal("a", "b", "c") },
            { id: "2", payerId: "b", amountCents: 3000, shares: equal("a", "b", "c") },
        ]);
        expect(naiveCount).toBe(4);
        expect(transfers.length).toBeLessThan(naiveCount);
    });

    it("never emits a zero-amount transfer", () => {
        const { transfers } = simplifyDebts([
            { id: "1", payerId: "a", amountCents: 1000, shares: equal("a") },
        ]);
        expect(transfers).toHaveLength(0);
    });

    it("returns nothing for a trip with no expenses", () => {
        expect(simplifyDebts([]).transfers).toHaveLength(0);
    });
});

describe("burden and settle-up agree", () => {
    /**
     * The constraint from design doc § 6: both views read ExpenseShare.weight.
     * If someone later adds a second source for shares, this test fails.
     */
    it("the sum of what everyone owes equals the sum of what everyone fronted", () => {
        const members: MemberCostInput[] = [
            { memberId: "a", travelCents: 50_000, lodgingCents: 0 },
            { memberId: "b", travelCents: 10_000, lodgingCents: 0 },
            { memberId: "c", travelCents: 0, lodgingCents: 20_000 },
        ];
        const expenses: ExpenseInput[] = [
            {
                id: "1",
                payerId: "a",
                amountCents: 12_345,
                shares: [
                    { userId: "a", weight: 1 },
                    { userId: "b", weight: 2 },
                    { userId: "c", weight: 3 },
                ],
            },
        ];

        const burden = computeBurden(members, expenses);
        const sharedFromBurden = burden.rows.reduce((s, r) => s + r.sharedCents, 0);
        const fronted = expenses.reduce((s, e) => s + e.amountCents, 0);

        // Every cent of every expense is carried by exactly one member.
        expect(sharedFromBurden).toBe(fronted);

        // And settle-up moves money consistent with those same shares.
        const { transfers } = simplifyDebts(expenses);
        const owedToA = transfers
            .filter((t) => t.toMemberId === "a")
            .reduce((s, t) => s + t.amountCents, 0);
        const aShare = burden.rows.find((r) => r.memberId === "a")!.sharedCents;
        expect(owedToA).toBe(fronted - aShare);
    });
});
