import { describe, it, expect } from "vitest";
import { buildCostModel } from "../overview";
import { lodgingCentsByMember, lodgingUnreported, kindTakesCost } from "../lodging";
import type { MemberLodging } from "../lodging";
import type { JourneyRow, SegmentRow } from "../journeys";
import type { TripMember } from "../trips";

/* --- Fixtures ------------------------------------------------------------ */

function member(
    membershipId: string,
    displayName: string,
    overrides: Partial<TripMember> = {},
): TripMember {
    return {
        membershipId,
        userId: `user-${membershipId}`,
        displayName,
        email: `${membershipId}@example.com`,
        avatarUrl: null,
        role: "member",
        commitmentState: "interested",
        colorIndex: 1,
        ...overrides,
    };
}

function segment(costCents: number | null): SegmentRow {
    return {
        id: "seg",
        membershipId: "m",
        kind: "arrival",
        datetimeUtc: new Date("2026-10-24T18:00:00Z"),
        origin: null,
        destination: null,
        carrier: null,
        confirmationCode: null,
        costCents,
        parsedFromText: null,
    };
}

function journey(
    membershipId: string,
    displayName: string,
    totalCostCents: number | null,
    missingCost = false,
): JourneyRow {
    return {
        membershipId,
        userId: `user-${membershipId}`,
        displayName,
        colorIndex: 1,
        homeTimezone: "UTC",
        arrival: segment(totalCostCents),
        departure: null,
        totalCostCents,
        missingCost,
    };
}

function lodgingRow(
    membershipId: string,
    displayName: string,
    lodging: MemberLodging["lodging"],
): MemberLodging {
    return {
        membershipId,
        userId: `user-${membershipId}`,
        displayName,
        colorIndex: 1,
        lodging,
    };
}

function hotel(membershipId: string, costCents: number | null): MemberLodging {
    return lodgingRow(membershipId, "X", {
        id: `lodging-${membershipId}`,
        membershipId,
        displayName: "X",
        colorIndex: 1,
        kind: "hotel",
        costCents,
        nights: 3,
        notes: null,
    });
}

/* --- Lodging ------------------------------------------------------------- */

describe("kindTakesCost", () => {
    it("only a separately-paid stay carries a personal cost", () => {
        expect(kindTakesCost("hotel")).toBe(true);
        // Shared lodging is paid through the group booking; counting it here
        // as well would double it against the expense that already holds it.
        expect(kindTakesCost("shared")).toBe(false);
        expect(kindTakesCost("home")).toBe(false);
        expect(kindTakesCost("hosted")).toBe(false);
    });
});

describe("lodgingCentsByMember", () => {
    it("reads the cost of a separately-paid stay", () => {
        expect(lodgingCentsByMember([hotel("a", 24000)])).toEqual({ a: 24000 });
    });

    it("gives a shared booking zero personal cost even when a figure is stored", () => {
        const shared = lodgingRow("a", "A", {
            id: "l1",
            membershipId: "a",
            displayName: "A",
            colorIndex: 1,
            kind: "shared",
            costCents: 50000,
            nights: 3,
            notes: null,
        });
        expect(lodgingCentsByMember([shared])).toEqual({ a: 0 });
    });

    it("treats an unreported hotel cost as zero, not as a guess", () => {
        expect(lodgingCentsByMember([hotel("a", null)])).toEqual({ a: 0 });
    });

    it("gives a member with no entry at all a zero", () => {
        expect(lodgingCentsByMember([lodgingRow("a", "A", null)])).toEqual({ a: 0 });
    });
});

describe("lodgingUnreported", () => {
    it("names members who have not answered", () => {
        const rows = [lodgingRow("a", "A", null), hotel("b", 10000)];
        expect(lodgingUnreported(rows).map((r) => r.membershipId)).toEqual(["a"]);
    });

    it("names a member who chose to pay separately but gave no figure", () => {
        // This is the distinction that matters: their zero is a gap, not a fact.
        expect(lodgingUnreported([hotel("b", null)]).map((r) => r.membershipId)).toEqual(["b"]);
    });

    it("does not flag kinds that legitimately cost nothing", () => {
        const home = lodgingRow("c", "C", {
            id: "l3",
            membershipId: "c",
            displayName: "C",
            colorIndex: 1,
            kind: "home",
            costCents: null,
            nights: null,
            notes: null,
        });
        expect(lodgingUnreported([home])).toEqual([]);
    });
});

/* --- Cost model ---------------------------------------------------------- */

describe("buildCostModel", () => {
    it("sums travel and separately-paid lodging per member", () => {
        const model = buildCostModel(
            [member("a", "Maya Chen"), member("b", "Noah Reed")],
            [journey("a", "Maya Chen", 61200), journey("b", "Noah Reed", 19000)],
            [hotel("a", 24000), lodgingRow("b", "Noah Reed", null)],
        );

        const maya = model.rows.find((r) => r.membershipId === "a")!;
        expect(maya.travelCents).toBe(61200);
        expect(maya.lodgingCents).toBe(24000);
        expect(maya.totalCents).toBe(85200);

        const noah = model.rows.find((r) => r.membershipId === "b")!;
        expect(noah.totalCents).toBe(19000);
    });

    it("reports the spread as the headline disparity", () => {
        const model = buildCostModel(
            [member("a", "Maya"), member("b", "Noah")],
            [journey("a", "Maya", 61200), journey("b", "Noah", 19000)],
            [],
        );

        expect(model.spreadCents).toBe(61200 - 19000);
        expect(model.highestName).toBe("Maya");
        expect(model.lowestName).toBe("Noah");
    });

    it("sorts rows high to low, so the costliest journey reads first", () => {
        const model = buildCostModel(
            [member("a", "Cheap"), member("b", "Dear")],
            [journey("a", "Cheap", 10000), journey("b", "Dear", 90000)],
            [],
        );
        expect(model.rows.map((r) => r.displayName)).toEqual(["Dear", "Cheap"]);
    });

    it("flags a member whose journey has no cost entered", () => {
        const model = buildCostModel(
            [member("a", "Maya"), member("b", "Noah")],
            [journey("a", "Maya", 61200), journey("b", "Noah", null, true)],
            [],
        );
        expect(model.incompleteNames).toEqual(["Noah"]);
    });

    it("flags a member who has not answered about lodging", () => {
        const model = buildCostModel(
            [member("a", "Maya")],
            [journey("a", "Maya", 61200)],
            [lodgingRow("a", "Maya", null)],
        );
        expect(model.incompleteNames).toEqual(["Maya"]);
    });

    it("is complete when every cost is known", () => {
        const model = buildCostModel(
            [member("a", "Maya")],
            [journey("a", "Maya", 61200)],
            [hotel("a", 24000)],
        );
        expect(model.incompleteNames).toEqual([]);
        expect(model.hasAnyCost).toBe(true);
    });

    it("reports no costs at all before anyone has entered one", () => {
        const model = buildCostModel([member("a", "Maya")], [], []);
        expect(model.hasAnyCost).toBe(false);
        expect(model.spreadCents).toBe(0);
    });

    it("includes a member with no journey row at all, at zero", () => {
        // A member who has entered nothing must still appear — the card asks
        // them for a figure, which it cannot do if they are absent.
        const model = buildCostModel(
            [member("a", "Maya"), member("b", "Ghost")],
            [journey("a", "Maya", 61200)],
            [],
        );
        expect(model.rows).toHaveLength(2);
        expect(model.rows.find((r) => r.membershipId === "b")!.totalCents).toBe(0);
    });

    it("keeps every total an integer number of cents", () => {
        const model = buildCostModel(
            [member("a", "A"), member("b", "B"), member("c", "C")],
            [journey("a", "A", 33333), journey("b", "B", 10001), journey("c", "C", 7)],
            [hotel("a", 1), hotel("b", 99999)],
        );

        for (const row of model.rows) {
            expect(Number.isInteger(row.totalCents)).toBe(true);
            expect(Number.isInteger(row.travelCents)).toBe(true);
            expect(Number.isInteger(row.lodgingCents)).toBe(true);
        }
    });

    it("scales bars against the largest total", () => {
        const model = buildCostModel(
            [member("a", "Big"), member("b", "Small")],
            [journey("a", "Big", 10000), journey("b", "Small", 5000)],
            [],
        );

        expect(model.rows[0].barFraction).toBe(1);
        expect(model.rows[1].barFraction).toBe(0.5);
    });

    it("does not divide by zero when nobody has spent anything", () => {
        const model = buildCostModel([member("a", "A")], [], []);
        expect(model.rows[0].barFraction).toBe(0);
    });
});

/* --- Commitment ---------------------------------------------------------- */

// `buildCommitmentModel` was retired in week 8. Its tests moved with it: the
// commitment counts it computed are now fields on the quorum model, and
// `__tests__/quorum.test.ts` covers each state, the out-of-roster case and the
// empty roster against the single source that produces them. Keeping a second
// set of count assertions here would have outlived the function they described.

/* --- Cost model with shared expenses (week 5) ----------------------------- */

describe("buildCostModel with expenses", () => {
    const members = [member("a", "Maya Chen"), member("b", "Noah Reed")];
    const journeys = [journey("a", "Maya Chen", 61200), journey("b", "Noah Reed", 19000)];
    const lodgings = [hotel("a", 24000), lodgingRow("b", "Noah Reed", null)];

    it("defaults to no shared expenses when none are passed", () => {
        const model = buildCostModel(members, journeys, lodgings);

        expect(model.hasSharedExpenses).toBe(false);
        expect(model.rows.every((r) => r.sharedCents === 0)).toBe(true);
    });

    it("adds each member's share of a shared expense to their total", () => {
        const model = buildCostModel(members, journeys, lodgings, [
            {
                id: "e1",
                payerId: "a",
                amountCents: 10000,
                shares: [
                    { userId: "a", weight: 1 },
                    { userId: "b", weight: 1 },
                ],
            },
        ]);

        const maya = model.rows.find((r) => r.membershipId === "a")!;
        const noah = model.rows.find((r) => r.membershipId === "b")!;

        expect(maya.sharedCents).toBe(5000);
        expect(noah.sharedCents).toBe(5000);

        // Travel + lodging + share, with the earlier totals unchanged.
        expect(maya.totalCents).toBe(61200 + 24000 + 5000);
        expect(noah.totalCents).toBe(19000 + 5000);
        expect(model.hasSharedExpenses).toBe(true);
    });

    it("leaves an excluded member's share at zero", () => {
        const model = buildCostModel(members, journeys, lodgings, [
            {
                id: "e1",
                payerId: "a",
                amountCents: 10000,
                // Noah has no row: excluded, not zero-weighted.
                shares: [{ userId: "a", weight: 1 }],
            },
        ]);

        expect(model.rows.find((r) => r.membershipId === "a")!.sharedCents).toBe(10000);
        expect(model.rows.find((r) => r.membershipId === "b")!.sharedCents).toBe(0);
    });

    it("distributes remainder pennies so shares sum to the total exactly", () => {
        const three = [...members, member("c", "Cy Ortiz")];
        const model = buildCostModel(
            three,
            [...journeys, journey("c", "Cy Ortiz", 0)],
            [...lodgings, lodgingRow("c", "Cy Ortiz", null)],
            [
                {
                    id: "e1",
                    payerId: "a",
                    amountCents: 10000,
                    shares: three.map((m) => ({ userId: m.membershipId, weight: 1 })),
                },
            ],
        );

        const total = model.rows.reduce((s, r) => s + r.sharedCents, 0);
        expect(total).toBe(10000);
        expect(model.rows.map((r) => r.sharedCents).sort()).toEqual([3333, 3333, 3334]);
    });

    it("moves the spread when an expense falls on one person", () => {
        const withoutExpense = buildCostModel(members, journeys, lodgings);
        const withExpense = buildCostModel(members, journeys, lodgings, [
            {
                id: "e1",
                payerId: "b",
                amountCents: 20000,
                shares: [{ userId: "b", weight: 1 }],
            },
        ]);

        // Noah was the cheaper member; a $200 expense only he shares closes
        // the gap. The headline figure has to move with the real data.
        expect(withExpense.spreadCents).toBeLessThan(withoutExpense.spreadCents);
    });
});
