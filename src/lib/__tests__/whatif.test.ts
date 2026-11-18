import { describe, expect, it } from "vitest";
import { previewFlight, type WhatIfEdit, type WhatIfMember } from "../whatif";
import type { ExpenseInput } from "../burden";

const H = 3_600_000;
const T0 = Date.UTC(2026, 9, 1, 0, 0, 0);
const at = (hours: number) => T0 + hours * H;

function member(
    id: string,
    name: string,
    arrivalH: number | null,
    departureH: number | null,
    costs: [number | null, number | null] = [null, null],
    lodgingCents = 0,
): WhatIfMember {
    return {
        memberId: id,
        name,
        arrivalMs: arrivalH === null ? null : at(arrivalH),
        departureMs: departureH === null ? null : at(departureH),
        arrivalCostCents: costs[0],
        departureCostCents: costs[1],
        arrivalSegmentId: arrivalH === null ? null : `${id}-arr`,
        departureSegmentId: departureH === null ? null : `${id}-dep`,
        lodgingCents,
    };
}

const none: ExpenseInput[] = [];

function edit(over: Partial<WhatIfEdit> & Pick<WhatIfEdit, "memberId" | "kind">): WhatIfEdit {
    return { segmentId: null, atMs: null, costCents: null, ...over };
}

describe("previewFlight, window", () => {
    // Maya 0-100, Liz 10-90: window 80h (10 to 90).
    const roster = [
        member("m", "Maya", 0, 100, [50000, 0]),
        member("l", "Liz", 10, 90, [30000, 0]),
    ];

    it("reports a shrink and names the new last arrival", () => {
        // Maya's arrival moves to hour 30: window 30-90 = 60h.
        const r = previewFlight(
            roster,
            none,
            edit({ memberId: "m", kind: "arrival", segmentId: "m-arr", atMs: at(30) }),
        );
        expect(r.window.direction).toBe("shrinks");
        expect(r.window.beforeHours).toBe(80);
        expect(r.window.afterHours).toBe(60);
        expect(r.window.deltaHours).toBe(-20);
        expect(r.window.headline).toContain("Would shrink to 60h");
        expect(r.window.detail).toBe("Maya is then the last to arrive.");
    });

    it("names the first to leave when an early departure cuts the end", () => {
        const r = previewFlight(
            roster,
            none,
            edit({ memberId: "m", kind: "departure", segmentId: "m-dep", atMs: at(50) }),
        );
        expect(r.window.direction).toBe("shrinks");
        expect(r.window.detail).toBe("Maya is then the first to leave.");
    });

    it("reports a growth", () => {
        // Liz leaves later and arrives earlier... only Maya limits: Liz arr 10 -> 5.
        const r = previewFlight(
            roster,
            none,
            edit({ memberId: "l", kind: "arrival", segmentId: "l-arr", atMs: at(5) }),
        );
        expect(r.window.direction).toBe("grows");
        expect(r.window.beforeHours).toBe(80);
        expect(r.window.afterHours).toBe(85);
        expect(r.window.headline).toBe("Everyone-here window: 80h → 85h (+5h)");
    });

    it("says no change when the leg does not touch the window", () => {
        // Maya arrives at hour 2 instead of 0: Liz (10) still gates the start.
        const r = previewFlight(
            roster,
            none,
            edit({ memberId: "m", kind: "arrival", segmentId: "m-arr", atMs: at(2) }),
        );
        expect(r.window.direction).toBe("same");
        expect(r.window.deltaHours).toBe(0);
    });

    it("counts a member who is currently missing a leg once the leg completes them", () => {
        const withSam = [...roster, member("s", "Sam", 20, null)];
        const before = previewFlight(
            withSam,
            none,
            edit({ memberId: "m", kind: "arrival", segmentId: "m-arr", atMs: at(0) }),
        );
        // Sam is not in the window yet, so the window stays 80h.
        expect(before.window.afterHours).toBe(80);
        expect(before.notes.join(" ")).toContain("Sam");

        // Sam's departure at hour 60 completes him: window 20-60 = 40h.
        const after = previewFlight(
            withSam,
            none,
            edit({ memberId: "s", kind: "departure", atMs: at(60) }),
        );
        expect(after.window.direction).toBe("shrinks");
        expect(after.window.afterHours).toBe(40);
        expect(after.window.detail).toBe("Sam is then the last to arrive. Sam is then the first to leave.");
    });

    it("opens a first window when nobody had one", () => {
        const first = [member("m", "Maya", 0, null), member("l", "Liz", 10, null)];
        const r = previewFlight(first, none, edit({ memberId: "l", kind: "departure", atMs: at(90) }));
        expect(r.window.direction).toBe("opens");
        expect(r.window.afterHours).toBe(80);
    });

    it("flags a departure before arrival and leaves that member out", () => {
        const r = previewFlight(
            roster,
            none,
            edit({ memberId: "l", kind: "departure", segmentId: "l-dep", atMs: at(5) }),
        );
        expect(r.inverted).toBe(true);
        expect(r.notes[0]).toContain("Liz would leave before arriving");
        // Liz drops out, leaving Maya alone: 100h. Shown, but flagged.
        expect(r.window.afterHours).toBe(100);
    });

    it("reports a window that would close entirely", () => {
        const r = previewFlight(
            roster,
            none,
            edit({ memberId: "m", kind: "departure", segmentId: "m-dep", atMs: at(10) }),
        );
        // Maya leaves at 10, the same moment Liz arrives: no overlap, and Maya
        // is still valid (0-10), so the group window closes.
        expect(r.window.direction).toBe("closes");
        expect(r.window.afterHours).toBe(0);
    });

    it("ignores an incomplete date/time", () => {
        const r = previewFlight(roster, none, edit({ memberId: "m", kind: "arrival", atMs: null }));
        expect(r.window.direction).toBe("same");
    });

    it("keeps the later leg when a new one would be earlier than the saved one", () => {
        // A new (unsaved) Liz arrival at hour 2 while hers is at 10: latest wins.
        const r = previewFlight(roster, none, edit({ memberId: "l", kind: "arrival", atMs: at(2) }));
        expect(r.window.direction).toBe("same");
    });
});

describe("previewFlight, cost", () => {
    const roster = [
        member("m", "Maya", 0, 100, [60000, 0]),
        member("l", "Liz", 10, 90, [20000, 0]),
    ];

    it("shows the member's total and the spread before and after", () => {
        // Liz's arrival now costs 50000: total 20000 -> 50000, spread 40000 -> 10000.
        const r = previewFlight(
            roster,
            none,
            edit({
                memberId: "l",
                kind: "arrival",
                segmentId: "l-arr",
                atMs: at(10),
                costCents: 50000,
            }),
        );
        expect(r.cost).toEqual({
            memberId: "l",
            name: "Liz",
            beforeCents: 20000,
            afterCents: 50000,
            spreadBeforeCents: 40000,
            spreadAfterCents: 10000,
        });
    });

    it("adds a new leg's cost to the member's existing travel", () => {
        const r = previewFlight(
            roster,
            none,
            edit({ memberId: "m", kind: "departure", segmentId: "m-dep", atMs: at(100), costCents: 7000 }),
        );
        expect(r.cost?.beforeCents).toBe(60000);
        expect(r.cost?.afterCents).toBe(67000);
    });

    it("includes lodging and shared expenses in the total, from the same solver", () => {
        const withLodging = [
            member("m", "Maya", 0, 100, [60000, 0], 10000),
            member("l", "Liz", 10, 90, [20000, 0], 0),
        ];
        const shared: ExpenseInput[] = [
            {
                id: "e1",
                payerId: "m",
                amountCents: 10001,
                shares: [
                    { userId: "m", weight: 1 },
                    { userId: "l", weight: 1 },
                ],
            },
        ];
        const r = previewFlight(
            withLodging,
            shared,
            edit({ memberId: "l", kind: "arrival", segmentId: "l-arr", atMs: at(10), costCents: 20000 }),
        );
        // Maya 60000 + 10000 + 5001 (remainder penny to first); Liz 20000 + 5000.
        expect(r.cost?.beforeCents).toBe(25000);
        expect(r.cost?.afterCents).toBe(25000);
        expect(r.cost?.spreadBeforeCents).toBe(r.cost?.spreadAfterCents);
        expect(r.cost?.spreadBeforeCents).toBe(75001 - 25000);
    });

    it("clearing the cost removes that leg's amount", () => {
        const r = previewFlight(
            roster,
            none,
            edit({ memberId: "l", kind: "arrival", segmentId: "l-arr", atMs: at(10), costCents: null }),
        );
        expect(r.cost?.afterCents).toBe(0);
    });

    it("moving a saved leg to another member vacates the old slot", () => {
        const r = previewFlight(
            roster,
            none,
            edit({
                memberId: "m",
                kind: "arrival",
                segmentId: "l-arr",
                atMs: at(40),
                costCents: 1000,
            }),
        );
        // Liz loses her arrival (and its 20000); Maya's later arrival wins.
        expect(r.cost?.name).toBe("Maya");
        expect(r.cost?.afterCents).toBe(1000);
    });
});
