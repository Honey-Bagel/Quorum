import { describe, it, expect } from "vitest";
import {
    applySettlements,
    computeBurden,
    netBalances,
    simplifyDebts,
    splitCents,
    type ExpenseInput,
    type MemberCostInput,
    type SettlementInput,
} from "../burden";
import {
    buildBalanceModel,
    buildSettleModel,
    countSinceRebalance,
    firstNameOf,
    toSettlementInputs,
    type BalancePerson,
    type RecordedSettlement,
} from "../balance";
import type { TripMember } from "../trips";

const equal = (...ids: string[]) => ids.map((userId) => ({ userId, weight: 1 }));

const paid = (
    fromMemberId: string,
    toMemberId: string,
    amountCents: number,
): SettlementInput => ({ fromMemberId, toMemberId, amountCents });

/** a fronts $90 for a, b, c: b and c each owe a $30. */
const dinner: ExpenseInput[] = [
    { id: "dinner", payerId: "a", amountCents: 9_000, shares: equal("a", "b", "c") },
];

const sum = (r: Record<string, number>) => Object.values(r).reduce((s, v) => s + v, 0);

describe("applySettlements", () => {
    it("leaves balances untouched with no settlements", () => {
        const { balance } = netBalances(dinner);
        expect(applySettlements(balance, [])).toEqual(balance);
    });

    it("does not mutate its input", () => {
        const { balance } = netBalances(dinner);
        const before = { ...balance };
        applySettlements(balance, [paid("b", "a", 3_000)]);
        expect(balance).toEqual(before);
    });

    it("keeps the ledger summing to zero whatever is recorded", () => {
        const { balance } = netBalances(dinner);
        const after = applySettlements(balance, [
            paid("b", "a", 3_000),
            paid("c", "a", 12_345),
            paid("b", "c", 77),
            paid("x", "y", 500),
        ]);
        expect(sum(after)).toBe(0);
    });

    it("ignores zero, negative, fractional and self payments", () => {
        const { balance } = netBalances(dinner);
        const after = applySettlements(balance, [
            paid("b", "a", 0),
            paid("b", "a", -500),
            paid("b", "a", 10.5),
            paid("a", "a", 1_000),
        ]);
        expect(after).toEqual(balance);
    });
});

describe("simplifyDebts with settlements", () => {
    it("a full payment clears that debt and only that debt", () => {
        const { transfers } = simplifyDebts(dinner, [paid("b", "a", 3_000)]);
        expect(transfers).toEqual([{ fromMemberId: "c", toMemberId: "a", amountCents: 3_000 }]);
    });

    it("a partial payment shrinks the debt", () => {
        const { transfers } = simplifyDebts(dinner, [paid("b", "a", 1_000)]);
        expect(transfers).toContainEqual({ fromMemberId: "b", toMemberId: "a", amountCents: 2_000 });
        expect(transfers).toContainEqual({ fromMemberId: "c", toMemberId: "a", amountCents: 3_000 });
    });

    it("everyone paying in full leaves nothing to settle", () => {
        const { transfers } = simplifyDebts(dinner, [paid("b", "a", 3_000), paid("c", "a", 3_000)]);
        expect(transfers).toHaveLength(0);
    });

    it("an over-payment flips the debt: the payee now owes the excess back", () => {
        const { transfers } = simplifyDebts(dinner, [paid("b", "a", 5_000), paid("c", "a", 3_000)]);
        expect(transfers).toEqual([{ fromMemberId: "a", toMemberId: "b", amountCents: 2_000 }]);
    });

    it("a payment between two people with no debt creates one in reverse", () => {
        // b and c both owe a. b hands c $10 for no reason the expenses know
        // about: c now owes b $10 on top of what both owe a.
        const { balance } = netBalances(dinner);
        const after = applySettlements(balance, [paid("b", "c", 1_000)]);
        expect(after).toEqual({ a: 6_000, b: -2_000, c: -4_000 });

        const { transfers } = simplifyDebts(dinner, [paid("b", "c", 1_000)]);
        const owed = (id: string) =>
            transfers.filter((t) => t.toMemberId === id).reduce((s, t) => s + t.amountCents, 0) -
            transfers.filter((t) => t.fromMemberId === id).reduce((s, t) => s + t.amountCents, 0);
        expect(owed("a")).toBe(6_000);
        expect(owed("b")).toBe(-2_000);
        expect(owed("c")).toBe(-4_000);
    });

    it("a payment with no expenses at all is still a debt to be repaid", () => {
        const { transfers } = simplifyDebts([], [paid("a", "b", 2_500)]);
        expect(transfers).toEqual([{ fromMemberId: "b", toMemberId: "a", amountCents: 2_500 }]);
    });

    it("nets against a former member, keyed by their raw id on both sides", () => {
        // `toBurdenExpenses` keeps a departed payer under their user id, and
        // `toSettlementInputs` does the same, so the two still meet.
        const roster = [
            { membershipId: "m-b", userId: "u-b" },
            { membershipId: "m-c", userId: "u-c" },
        ];
        const expenses: ExpenseInput[] = [
            { id: "1", payerId: "u-gone", amountCents: 6_000, shares: equal("m-b", "m-c") },
        ];
        const settlements = toSettlementInputs(
            [{ fromUserId: "u-b", toUserId: "u-gone", amountCents: 3_000 }],
            roster,
        );
        expect(settlements[0]).toEqual({
            fromMemberId: "m-b",
            toMemberId: "u-gone",
            amountCents: 3_000,
        });

        const { transfers } = simplifyDebts(expenses, settlements);
        expect(transfers).toEqual([{ fromMemberId: "m-c", toMemberId: "u-gone", amountCents: 3_000 }]);
    });

    it("never changes the naive count, which describes the expenses", () => {
        expect(simplifyDebts(dinner, [paid("b", "a", 3_000)]).naiveCount).toBe(
            simplifyDebts(dinner).naiveCount,
        );
    });

    it("after any payments, the transfers still clear every balance exactly", () => {
        const expenses: ExpenseInput[] = [
            { id: "1", payerId: "a", amountCents: 12_401, shares: equal("a", "b", "c", "d") },
            {
                id: "2",
                payerId: "b",
                amountCents: 3_185,
                shares: [
                    { userId: "a", weight: 1.5 },
                    { userId: "b", weight: 0.75 },
                    { userId: "c", weight: 1 },
                ],
            },
        ];
        const settlements = [paid("c", "a", 1_234), paid("d", "b", 9_999), paid("a", "d", 1)];
        const { transfers } = simplifyDebts(expenses, settlements);

        const net: Record<string, number> = {};
        for (const e of expenses) {
            const split = splitCents(e.amountCents, e.shares);
            net[e.payerId] = (net[e.payerId] ?? 0) + e.amountCents;
            for (const s of e.shares) net[s.userId] = (net[s.userId] ?? 0) - split[s.userId];
        }
        for (const s of settlements) {
            net[s.fromMemberId] = (net[s.fromMemberId] ?? 0) + s.amountCents;
            net[s.toMemberId] = (net[s.toMemberId] ?? 0) - s.amountCents;
        }
        for (const t of transfers) {
            net[t.fromMemberId] += t.amountCents;
            net[t.toMemberId] -= t.amountCents;
        }
        for (const v of Object.values(net)) expect(v).toBe(0);
    });
});

describe("invariant 3 with settlements", () => {
    it("a settlement never changes the burden", () => {
        const members: MemberCostInput[] = [
            { memberId: "a", travelCents: 40_000, lodgingCents: 0 },
            { memberId: "b", travelCents: 0, lodgingCents: 0 },
            { memberId: "c", travelCents: 5_000, lodgingCents: 8_000 },
        ];
        const tripMembers: TripMember[] = ["a", "b", "c"].map((id, i) => ({
            membershipId: id,
            userId: `u-${id}`,
            displayName: id.toUpperCase(),
            email: `${id}@example.test`,
            avatarUrl: null,
            role: i === 0 ? "organizer" : "member",
            commitmentState: "committed",
            colorIndex: i + 1,
        }));
        const settlements: RecordedSettlement[] = [
            { id: "s1", ...paid("b", "a", 3_000), note: null, dateLabel: "1 Nov", recordedByName: "B" },
        ];

        const without = buildBalanceModel({
            members: tripMembers,
            viewerUserId: "u-a",
            viewerMembershipId: "a",
            memberInputs: members,
            expenses: dinner,
            incompleteNames: [],
        });
        const withPayment = buildBalanceModel({
            members: tripMembers,
            viewerUserId: "u-a",
            viewerMembershipId: "a",
            memberInputs: members,
            expenses: dinner,
            incompleteNames: [],
            settlements,
        });

        expect(withPayment.burden).toEqual(without.burden);
        expect(withPayment.burden).toEqual(computeBurden(members, dinner));
        // ...while settle-up moved.
        expect(withPayment.settle.viewerOwedCents).toBe(without.settle.viewerOwedCents - 3_000);
        expect(withPayment.settle.payments).toHaveLength(1);
        expect(withPayment.settle.payments[0].from.membershipId).toBe("b");
    });
});

describe("pay links in the settle model", () => {
    const person = (id: string, isViewer = false): [string, BalancePerson] => [
        id,
        {
            membershipId: id,
            displayName: `${id} Person`,
            firstName: firstNameOf(`${id} Person`),
            colorIndex: 1,
            isViewer,
            userId: `u-${id}`,
        },
    ];

    it("offers links only to the viewer paying, and only for handles that exist", () => {
        const people = new Map([person("a"), person("b", true), person("c")]);
        const payHandles = new Map([
            ["a", { venmo: "alice-a", paypal: "AliceA" }],
            ["b", { venmo: "bob", paypal: null }],
        ]);

        const settle = buildSettleModel(dinner, people, "b", {
            payHandles,
            currency: "USD",
            payNote: "Portland",
        });

        const mine = settle.transfers.find((t) => t.from.membershipId === "b")!;
        expect(mine.payLinks.venmo).toBe(
            "https://venmo.com/?txn=pay&recipients=alice-a&amount=30.00&note=Portland",
        );
        expect(mine.payLinks.paypal).toBe("https://www.paypal.com/paypalme/AliceA/30.00USD");

        const theirs = settle.transfers.find((t) => t.from.membershipId === "c")!;
        expect(theirs.payLinks).toEqual({ venmo: null, paypal: null });
    });

    it("drops the Venmo link for a non-USD trip but keeps PayPal", () => {
        const people = new Map([person("a"), person("b", true), person("c")]);
        const payHandles = new Map([["a", { venmo: "alice-a", paypal: "AliceA" }]]);
        const settle = buildSettleModel(dinner, people, "b", { payHandles, currency: "EUR" });
        const mine = settle.transfers.find((t) => t.from.membershipId === "b")!;
        expect(mine.payLinks.venmo).toBeNull();
        expect(mine.payLinks.paypal).toBe("https://www.paypal.com/paypalme/AliceA/30.00EUR");
    });
});

describe("countSinceRebalance", () => {
    const at = (iso: string) => new Date(iso);

    it("is zero when nothing was ever applied", () => {
        expect(countSinceRebalance([at("2026-11-01T00:00:00Z")], null)).toBe(0);
    });

    it("counts only expenses created strictly after the rebalance", () => {
        const applied = at("2026-11-03T12:00:00Z");
        expect(
            countSinceRebalance(
                [
                    at("2026-11-02T12:00:00Z"),
                    at("2026-11-03T12:00:00Z"),
                    at("2026-11-03T12:00:01Z"),
                    at("2026-11-05T09:00:00Z"),
                ],
                applied,
            ),
        ).toBe(2);
    });
});
