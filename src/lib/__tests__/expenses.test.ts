/**
 * Tests for the pure half of the expense layer.
 *
 * `listExpenses` does I/O and is verified against the live database; these
 * cover the functions that decide what the burden sees — above all
 * `toBurdenExpenses`, the one place a user id becomes a membership id. A bug
 * there would silently drop people out of the cost model.
 */

import { describe, it, expect } from "vitest";
import { expenseCategories, expenseTotalCents, toBurdenExpenses } from "../expenses";
import type { ExpenseRow } from "../expenses";
import { computeBurden, splitCents } from "../burden";

function expense(overrides: Partial<ExpenseRow> = {}): ExpenseRow {
    return {
        id: "e1",
        description: "Group dinner",
        category: "Food",
        amountCents: 10000,
        originalAmountMinor: null,
        originalCurrency: null,
        fxRate: null,
        occurredAt: new Date("2026-10-26T19:00:00Z"),
        createdAt: new Date("2026-10-26T19:05:00Z"),
        payerId: "user-a",
        activityId: null,
        payerName: "Ana",
        payerColorIndex: 1,
        shares: [
            { userId: "user-a", membershipId: "m-a", displayName: "Ana", colorIndex: 1, weight: 1, shareCents: 3334 },
            { userId: "user-b", membershipId: "m-b", displayName: "Bo", colorIndex: 2, weight: 1, shareCents: 3333 },
            { userId: "user-c", membershipId: "m-c", displayName: "Cy", colorIndex: 3, weight: 1, shareCents: 3333 },
        ],
        excluded: [],
        orphaned: false,
        ...overrides,
    };
}

const ROSTER = [
    { membershipId: "m-a", userId: "user-a" },
    { membershipId: "m-b", userId: "user-b" },
    { membershipId: "m-c", userId: "user-c" },
];

describe("toBurdenExpenses", () => {
    it("maps payer and share user ids to membership ids", () => {
        const [mapped] = toBurdenExpenses([expense()], ROSTER);

        expect(mapped.payerId).toBe("m-a");
        expect(mapped.shares.map((s) => s.userId)).toEqual(["m-a", "m-b", "m-c"]);
    });

    it("carries weights through unchanged", () => {
        const [mapped] = toBurdenExpenses(
            [
                expense({
                    shares: [
                        { userId: "user-a", membershipId: "m-a", displayName: "Ana", colorIndex: 1, weight: 2, shareCents: 5000 },
                        { userId: "user-b", membershipId: "m-b", displayName: "Bo", colorIndex: 2, weight: 1, shareCents: 2500 },
                        { userId: "user-c", membershipId: "m-c", displayName: "Cy", colorIndex: 3, weight: 1, shareCents: 2500 },
                    ],
                }),
            ],
            ROSTER,
        );

        // Week 7 writes weights other than 1; the mapping must not flatten them.
        expect(mapped.shares.map((s) => s.weight)).toEqual([2, 1, 1]);
    });

    it("drops a share belonging to someone no longer on the roster", () => {
        const [mapped] = toBurdenExpenses(
            [
                expense({
                    shares: [
                        ...expense().shares,
                        {
                            userId: "user-gone",
                            membershipId: "",
                            displayName: "Former member",
                            colorIndex: 1,
                            weight: 1,
                            shareCents: 0,
                        },
                    ],
                }),
            ],
            ROSTER,
        );

        // Kept as a nameless membership id, they would appear as a blank row
        // in the burden list.
        expect(mapped.shares).toHaveLength(3);
        expect(mapped.shares.every((s) => s.userId !== "")).toBe(true);
    });

    it("produces a burden whose shared cents sum to the expense total", () => {
        const mapped = toBurdenExpenses([expense(), expense({ id: "e2", amountCents: 4500 })], ROSTER);

        const burden = computeBurden(
            ROSTER.map((r) => ({ memberId: r.membershipId, travelCents: 0, lodgingCents: 0 })),
            mapped,
        );

        expect(burden.rows.reduce((s, r) => s + r.sharedCents, 0)).toBe(14500);
    });

    it("agrees with splitCents — the invariant-3 seam", () => {
        const [mapped] = toBurdenExpenses([expense()], ROSTER);
        const split = splitCents(mapped.amountCents, mapped.shares);

        const burden = computeBurden(
            ROSTER.map((r) => ({ memberId: r.membershipId, travelCents: 0, lodgingCents: 0 })),
            [mapped],
        );

        // The burden row and a direct splitCents call must give the same cents
        // for the same person, or the burden view and settle-up could differ.
        for (const row of burden.rows) {
            expect(row.sharedCents).toBe(split[row.memberId]);
        }
    });

    it("gives an expense nobody shares no burden at all", () => {
        const mapped = toBurdenExpenses([expense({ shares: [], orphaned: true })], ROSTER);

        const burden = computeBurden(
            ROSTER.map((r) => ({ memberId: r.membershipId, travelCents: 0, lodgingCents: 0 })),
            mapped,
        );

        // It divides among no one, so it lands on no one — which is why the
        // screen flags an orphaned expense rather than hiding it.
        expect(burden.rows.every((r) => r.sharedCents === 0)).toBe(true);
    });
});

describe("expenseTotalCents", () => {
    it("sums in integer cents", () => {
        expect(expenseTotalCents([expense(), expense({ id: "e2", amountCents: 4500 })])).toBe(
            14500,
        );
    });

    it("is zero for no expenses", () => {
        expect(expenseTotalCents([])).toBe(0);
    });
});

describe("expenseCategories", () => {
    it("lists the distinct categories present, sorted", () => {
        const rows = [
            expense({ category: "Transport" }),
            expense({ id: "e2", category: "Food" }),
            expense({ id: "e3", category: "Food" }),
        ];

        expect(expenseCategories(rows)).toEqual(["Food", "Transport"]);
    });

    it("ignores uncategorised expenses", () => {
        expect(expenseCategories([expense({ category: null })])).toEqual([]);
    });
});
