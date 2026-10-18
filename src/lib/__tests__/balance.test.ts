import { describe, it, expect } from "vitest";
import {
    buildBalanceModel,
    buildBurdenChart,
    buildSettleModel,
    firstNameOf,
    REBALANCE_STOPS,
    type BalancePerson,
} from "../balance";
import { computeBurden, type ExpenseInput, type MemberCostInput } from "../burden";
import { previewRebalance } from "../rebalance";
import type { TripMember } from "../trips";

/* --- Fixtures ------------------------------------------------------------ */

const member = (
    membershipId: string,
    displayName: string,
    userId: string,
    colorIndex = 1,
): TripMember => ({
    membershipId,
    userId,
    displayName,
    email: `${userId}@example.test`,
    avatarUrl: null,
    role: membershipId === "m-maya" ? "organizer" : "member",
    commitmentState: "committed",
    colorIndex,
});

/**
 * The scenario the product exists for: Maya flew across the continent, Sam
 * drove twenty minutes, and they split the Airbnb evenly.
 */
const members: TripMember[] = [
    member("m-maya", "Maya Chen", "u-maya", 1),
    member("m-alex", "Alex Rivera", "u-alex", 2),
    member("m-sam", "Sam Okafor", "u-sam", 3),
];

const memberInputs: MemberCostInput[] = [
    { memberId: "m-maya", travelCents: 61_200, lodgingCents: 0 },
    { memberId: "m-alex", travelCents: 28_400, lodgingCents: 0 },
    { memberId: "m-sam", travelCents: 0, lodgingCents: 12_000 },
];

const equal = (...ids: string[]) => ids.map((userId) => ({ userId, weight: 1 }));

/** Membership-keyed, as `toBurdenExpenses` would have produced. */
const expenses: ExpenseInput[] = [
    {
        id: "airbnb",
        payerId: "m-sam",
        amountCents: 124_000,
        shares: equal("m-maya", "m-alex", "m-sam"),
    },
    {
        id: "dinner",
        payerId: "m-maya",
        amountCents: 9_100,
        shares: equal("m-maya", "m-alex", "m-sam"),
    },
];

const buildModel = (overrides: Partial<Parameters<typeof buildBalanceModel>[0]> = {}) =>
    buildBalanceModel({
        members,
        viewerUserId: "u-maya",
        viewerMembershipId: "m-maya",
        memberInputs,
        expenses,
        incompleteNames: [],
        ...overrides,
    });

/* --- The seam ------------------------------------------------------------ */

describe("the membership-id seam", () => {
    it("keys every burden row to a real member, not a user id", () => {
        const model = buildModel();

        expect(model.chart.rows).toHaveLength(3);
        for (const row of model.chart.rows) {
            expect(row.person.displayName).not.toBe("Former member");
            expect(row.person.membershipId).toMatch(/^m-/);
        }
    });

    it("keys every transfer to a real member", () => {
        const model = buildModel();

        expect(model.settle.transfers.length).toBeGreaterThan(0);
        for (const t of model.settle.transfers) {
            expect(t.from.displayName).not.toBe("Former member");
            expect(t.to.displayName).not.toBe("Former member");
        }
    });

    it("renders a readable row rather than throwing when an id is unknown", () => {
        // Defence in depth: `toBurdenExpenses` already drops non-members, so
        // this should be unreachable from the page. It must still not throw or
        // print "undefined" at someone mid-demo.
        const burden = computeBurden(
            [{ memberId: "ghost", travelCents: 5_000, lodgingCents: 0 }],
            [],
        );
        const chart = buildBurdenChart(burden, new Map<string, BalancePerson>());

        expect(chart.rows[0].person.displayName).toBe("Former member");
        expect(chart.rows[0].totalCents).toBe(5_000);
    });
});

/* --- Invariant 3: one source of truth ------------------------------------ */

describe("burden and settle-up agree (invariant 3)", () => {
    it("reads the same shared totals the dashboard's computeBurden produces", () => {
        const model = buildModel();
        const direct = computeBurden(memberInputs, expenses);

        expect(model.chart.rows.map((r) => r.totalCents)).toEqual(
            direct.rows.map((r) => r.totalCents),
        );
        expect(model.totalCents).toBe(direct.totalCents);
        expect(model.spreadCents).toBe(direct.spreadCents);
    });

    it("settles exactly what the burden says each person owes", () => {
        const model = buildModel();

        // Every transfer nets out: what each person pays minus what they
        // receive must equal what they fronted minus their share.
        const net: Record<string, number> = {};
        for (const t of model.settle.transfers) {
            net[t.from.membershipId] = (net[t.from.membershipId] ?? 0) - t.amountCents;
            net[t.to.membershipId] = (net[t.to.membershipId] ?? 0) + t.amountCents;
        }

        for (const m of members) {
            const paid = expenses
                .filter((e) => e.payerId === m.membershipId)
                .reduce((s, e) => s + e.amountCents, 0);
            const owed =
                model.chart.rows.find((r) => r.person.membershipId === m.membershipId)
                    ?.sharedCents ?? 0;

            // Positive = this person is owed money back.
            expect(net[m.membershipId] ?? 0).toBe(paid - owed);
        }
    });

    it("never invents or loses a cent across the transfers", () => {
        const model = buildModel();
        const sum = model.settle.transfers.reduce((s, t) => s + t.amountCents, 0);

        // Every transfer moves money that one person fronted for another, so
        // the total moved can never exceed what was actually spent.
        expect(sum).toBeLessThanOrEqual(
            expenses.reduce((s, e) => s + e.amountCents, 0),
        );
        expect(sum).toBeGreaterThan(0);
    });
});

/* --- Chart shape --------------------------------------------------------- */

describe("buildBurdenChart", () => {
    it("segments sum to the whole bar", () => {
        const model = buildModel();

        for (const row of model.chart.rows) {
            const sum = row.travelFraction + row.lodgingFraction + row.sharedFraction;
            expect(sum).toBeCloseTo(1, 10);
            expect(row.travelCents + row.lodgingCents + row.sharedCents).toBe(row.totalCents);
        }
    });

    it("scales the longest bar to the full width and the rest below it", () => {
        const model = buildModel();

        expect(model.chart.rows[0].barFraction).toBeCloseTo(1, 10);
        for (const row of model.chart.rows) {
            expect(row.barFraction).toBeGreaterThan(0);
            expect(row.barFraction).toBeLessThanOrEqual(1);
        }
    });

    it("puts the average line on the same scale as the bars", () => {
        const model = buildModel();
        const max = Math.max(...model.chart.rows.map((r) => r.totalCents));

        expect(model.chart.averageFraction).toBeCloseTo(model.chart.averageCents / max, 10);
        expect(model.chart.averageFraction).toBeGreaterThan(0);
        expect(model.chart.averageFraction).toBeLessThanOrEqual(1);
    });

    it("survives a member with no costs rather than dividing by zero", () => {
        const burden = computeBurden(
            [
                { memberId: "m-maya", travelCents: 10_000, lodgingCents: 0 },
                { memberId: "m-sam", travelCents: 0, lodgingCents: 0 },
            ],
            [],
        );
        const people = new Map<string, BalancePerson>([
            [
                "m-sam",
                {
                    membershipId: "m-sam",
                    displayName: "Sam Okafor",
                    firstName: "Sam",
                    colorIndex: 3,
                    isViewer: false,
                },
            ],
        ]);

        const chart = buildBurdenChart(burden, people);
        const sam = chart.rows.find((r) => r.person.membershipId === "m-sam");

        expect(sam?.totalCents).toBe(0);
        expect(sam?.barFraction).toBe(0);
        expect(Number.isNaN(sam?.travelFraction)).toBe(false);
        expect(sam?.travelFraction).toBe(0);
    });

    it("reports no cost at all rather than an empty chart", () => {
        const burden = computeBurden(
            [{ memberId: "m-maya", travelCents: 0, lodgingCents: 0 }],
            [],
        );
        const chart = buildBurdenChart(burden, new Map());

        expect(chart.hasAnyCost).toBe(false);
        expect(chart.rows).toHaveLength(1);
    });
});

/* --- Settle up ----------------------------------------------------------- */

describe("buildSettleModel", () => {
    const people = new Map<string, BalancePerson>(
        members.map((m) => [
            m.membershipId,
            {
                membershipId: m.membershipId,
                displayName: m.displayName,
                firstName: firstNameOf(m.displayName),
                colorIndex: m.colorIndex,
                isViewer: m.membershipId === "m-maya",
            },
        ]),
    );

    it("tells the viewer what they owe and are owed", () => {
        const settle = buildSettleModel(expenses, people, "m-maya");

        const owes = settle.transfers
            .filter((t) => t.from.membershipId === "m-maya")
            .reduce((s, t) => s + t.amountCents, 0);
        const owed = settle.transfers
            .filter((t) => t.to.membershipId === "m-maya")
            .reduce((s, t) => s + t.amountCents, 0);

        expect(settle.viewerOwesCents).toBe(owes);
        expect(settle.viewerOwedCents).toBe(owed);
    });

    it("marks the transfers the viewer is part of", () => {
        const settle = buildSettleModel(expenses, people, "m-maya");

        for (const t of settle.transfers) {
            const involved =
                t.from.membershipId === "m-maya" || t.to.membershipId === "m-maya";
            expect(t.involvesViewer).toBe(involved);
        }
    });

    it("distinguishes 'no expenses' from 'everyone is square'", () => {
        const none = buildSettleModel([], people, "m-maya");
        expect(none.allSquare).toBe(false);
        expect(none.transfers).toHaveLength(0);

        // One expense the payer is the only person on: nothing is owed.
        const solo = buildSettleModel(
            [
                {
                    id: "coffee",
                    payerId: "m-maya",
                    amountCents: 500,
                    shares: equal("m-maya"),
                },
            ],
            people,
            "m-maya",
        );
        expect(solo.allSquare).toBe(true);
        expect(solo.transfers).toHaveLength(0);
    });

    it("simplifies to fewer transfers than the naive count", () => {
        const settle = buildSettleModel(expenses, people, "m-maya");

        expect(settle.transfers.length).toBeGreaterThan(0);
        expect(settle.naiveCount).toBeGreaterThan(settle.transfers.length);
        // Never worse than n-1 transfers for n people.
        expect(settle.transfers.length).toBeLessThanOrEqual(members.length - 1);
    });
});

/* --- The whole model ----------------------------------------------------- */

describe("buildBalanceModel", () => {
    it("marks the signed-in reader among the people", () => {
        const model = buildModel();
        const viewer = model.people.filter((p) => p.isViewer);

        expect(viewer).toHaveLength(1);
        expect(viewer[0].membershipId).toBe("m-maya");
    });

    it("shortens names for the chart's narrow column", () => {
        const model = buildModel();
        expect(model.people.map((p) => p.firstName)).toEqual(["Maya", "Alex", "Sam"]);
    });

    it("carries the solver inputs through for the client's live preview", () => {
        const model = buildModel();

        // The rebalance dial recomputes in the browser from exactly these.
        expect(model.memberInputs).toEqual(memberInputs);
        expect(model.expenses).toEqual(expenses);
    });

    it("reports a trip with no expenses as having nothing shared", () => {
        const model = buildModel({ expenses: [] });

        expect(model.hasSharedExpenses).toBe(false);
        expect(model.settle.transfers).toHaveLength(0);
        expect(model.settle.allSquare).toBe(false);
        // Travel and lodging still count — the chart is not empty.
        expect(model.chart.hasAnyCost).toBe(true);
    });
});

/* --- The dial's stops ---------------------------------------------------- */

describe("REBALANCE_STOPS", () => {
    it("runs from an even split to equal burden", () => {
        expect(REBALANCE_STOPS.map((s) => s.amount)).toEqual([0, 0.5, 1]);
    });

    it("leaves the split untouched at stop 0 and narrows it at stop 2", () => {
        const even = computeBurden(memberInputs, expenses);

        const at0 = previewRebalance(memberInputs, expenses, REBALANCE_STOPS[0].amount);
        const at2 = previewRebalance(memberInputs, expenses, REBALANCE_STOPS[2].amount);

        expect(at0.result.spreadCents).toBe(even.spreadCents);
        expect(at2.result.spreadCents).toBeLessThan(even.spreadCents);
    });

    it("moves cost off whoever travelled furthest", () => {
        const preview = previewRebalance(memberInputs, expenses, 1);

        // Maya flew the furthest, so rebalancing must reduce her shared share.
        expect(preview.deltas["m-maya"]).toBeLessThan(0);
    });

    it("produces a chart whose rows still sum correctly after rebalancing", () => {
        const preview = previewRebalance(memberInputs, expenses, 1);
        const people = new Map<string, BalancePerson>(
            members.map((m) => [
                m.membershipId,
                {
                    membershipId: m.membershipId,
                    displayName: m.displayName,
                    firstName: firstNameOf(m.displayName),
                    colorIndex: m.colorIndex,
                    isViewer: false,
                },
            ]),
        );

        const chart = buildBurdenChart(preview.result, people);

        for (const row of chart.rows) {
            expect(row.travelCents + row.lodgingCents + row.sharedCents).toBe(row.totalCents);
            expect(row.travelFraction + row.lodgingFraction + row.sharedFraction).toBeCloseTo(
                1,
                10,
            );
        }

        // Rebalancing moves money between people; it never changes the total.
        expect(chart.totalCents).toBe(computeBurden(memberInputs, expenses).totalCents);
    });
});

describe("firstNameOf", () => {
    it("takes the first word", () => {
        expect(firstNameOf("Maya Chen")).toBe("Maya");
        expect(firstNameOf("Sam")).toBe("Sam");
    });

    it("falls back to the whole string rather than returning nothing", () => {
        expect(firstNameOf("   ")).toBe("   ");
    });
});
