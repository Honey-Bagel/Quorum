/**
 * Timeline projection tests.
 *
 * `buildTimeline` is the seam between the overlap solver (pure epoch ms) and
 * the rendered day axis. The solver is already tested in overlap.test.ts; what
 * is tested here is the projection — that instants land on the right
 * percentage of the right day, including across a DST boundary, and that a
 * member missing a leg cannot collapse the group window.
 */

import { describe, expect, it } from "vitest";
import {
    buildTimeline,
    dropOneRows,
    pickupSuggestions,
    presencesOf,
    type JourneyRow,
    type SegmentRow,
} from "../journeys";
import { solveOverlap } from "../overlap";

const PDX = "America/Los_Angeles";

function segment(iso: string, extra: Partial<SegmentRow> = {}): SegmentRow {
    return {
        id: `seg-${iso}`,
        membershipId: "m",
        kind: "arrival",
        datetimeUtc: new Date(iso),
        origin: null,
        destination: null,
        carrier: null,
        confirmationCode: null,
        costCents: null,
        parsedFromText: null,
        ...extra,
    };
}

function journey(
    id: string,
    name: string,
    arrivalIso: string | null,
    departureIso: string | null,
    extra: Partial<JourneyRow> = {},
): JourneyRow {
    return {
        membershipId: id,
        userId: `u-${id}`,
        displayName: name,
        colorIndex: 1,
        homeTimezone: "America/Toronto",
        arrival: arrivalIso ? segment(arrivalIso, { kind: "arrival", membershipId: id }) : null,
        departure: departureIso
            ? segment(departureIso, { kind: "departure", membershipId: id })
            : null,
        totalCostCents: null,
        missingCost: false,
        ...extra,
    };
}

describe("buildTimeline", () => {
    it("returns null when nobody has entered a segment", () => {
        expect(buildTimeline([journey("a", "Ana", null, null)], PDX)).toBeNull();
    });

    it("spans whole local days so day headers line up with the rules", () => {
        // Sat 24 Oct 11:40pm PDT -> Tue 27 Oct 11:00am PDT.
        const model = buildTimeline(
            [journey("a", "Ana Diaz", "2026-10-25T06:40:00Z", "2026-10-27T18:00:00Z")],
            PDX,
        )!;

        expect(model.days).toEqual(["Sat 24", "Sun 25", "Mon 26", "Tue 27"]);
        // Three internal boundaries across four days.
        expect(model.rulePcts).toEqual([25, 50, 75]);
    });

    it("places an instant at its true fraction of the axis", () => {
        // Single day axis: 6:00am local is a quarter of the way through it.
        const model = buildTimeline(
            [journey("a", "Ana", "2026-07-10T13:00:00Z", "2026-07-10T19:00:00Z")],
            PDX,
        )!;

        expect(model.days).toEqual(["Fri 10"]);
        expect(model.bars[0].startPct).toBeCloseTo(25, 5);
        expect(model.bars[0].endPct).toBeCloseTo(50, 5);
    });

    it("computes the band from the full-group window", () => {
        const model = buildTimeline(
            [
                journey("a", "Ana", "2026-07-10T07:00:00Z", "2026-07-10T19:00:00Z"),
                // Bo arrives later and leaves earlier: Bo gates both ends.
                journey("b", "Bo", "2026-07-10T13:00:00Z", "2026-07-10T16:00:00Z"),
            ],
            PDX,
        )!;

        expect(model.band).not.toBeNull();
        expect(model.band!.startPct).toBeCloseTo(25, 5);
        expect(model.band!.endPct).toBeCloseTo(37.5, 5);
        expect(model.band!.midPct).toBeCloseTo(31.25, 5);
        expect(model.band!.label).toBe("Everyone here · 3h");
    });

    it("reports no band when the group is never all present", () => {
        const model = buildTimeline(
            [
                journey("a", "Ana", "2026-07-10T07:00:00Z", "2026-07-10T09:00:00Z"),
                journey("b", "Bo", "2026-07-10T17:00:00Z", "2026-07-10T19:00:00Z"),
            ],
            PDX,
        )!;

        expect(model.band).toBeNull();
    });

    it("names who gates each end of the window", () => {
        const model = buildTimeline(
            [
                journey("a", "Ana Diaz", "2026-07-10T07:00:00Z", "2026-07-10T19:00:00Z"),
                journey("b", "Bo Chen", "2026-07-10T13:00:00Z", "2026-07-10T16:00:00Z"),
            ],
            PDX,
        )!;

        expect(model.gatingText).toContain("Bo arrives last");
        expect(model.gatingText).toContain("Bo leaves first");
    });

    it("draws a partial member open-ended but keeps them out of the window math", () => {
        const journeys = [
            journey("a", "Ana", "2026-07-10T07:00:00Z", "2026-07-10T19:00:00Z"),
            // Bo has an arrival but no departure yet.
            journey("b", "Bo", "2026-07-10T13:00:00Z", null),
        ];

        const model = buildTimeline(journeys, PDX)!;

        // Only the complete member reaches the solver, so the window is Ana's.
        expect(presencesOf(journeys)).toHaveLength(1);
        expect(model.band).not.toBeNull();
        expect(model.band!.label).toBe("Everyone here · 12h");

        const bo = model.bars.find((b) => b.membershipId === "b")!;
        expect(bo.complete).toBe(false);
        expect(bo.endPct).toBe(100);
        expect(bo.label).toContain("no departure entered yet");
        expect(model.excluded.map((e) => e.displayName)).toEqual(["Bo"]);
    });

    it("keeps a day 25 hours long across the autumn DST boundary", () => {
        // Sun 1 Nov 2026 is the fall-back day in America/Los_Angeles: the
        // clocks go back at 2am, so that local day is 25 hours long.
        // Sat 31 Oct 1:00am PDT (08:00Z) -> Sun 1 Nov 1:00am PDT (08:00Z).
        const model = buildTimeline(
            [journey("a", "Ana", "2026-10-31T08:00:00Z", "2026-11-01T08:00:00Z")],
            PDX,
        )!;

        expect(model.days).toEqual(["Sat 31", "Sun 1"]);

        // Midnight PDT on the 31st is 07:00Z; midnight PST on the 2nd is
        // 08:00Z. The axis therefore spans 49 hours, not 48 — the fall-back
        // day really is 25 hours long. The arrival sits one hour in.
        expect(model.bars[0].startPct).toBeCloseTo((1 / 49) * 100, 4);
        // And the departure sits 25 hours in: a naive 24-hour day would put
        // this at 50%, which is exactly the bug this test exists to catch.
        expect(model.bars[0].endPct).toBeCloseTo((25 / 49) * 100, 4);
    });

    it("clamps a stray instant rather than drawing off the axis", () => {
        const model = buildTimeline(
            [journey("a", "Ana", "2026-07-10T13:00:00Z", "2026-07-10T19:00:00Z")],
            PDX,
        )!;

        for (const bar of model.bars) {
            expect(bar.startPct).toBeGreaterThanOrEqual(0);
            expect(bar.endPct).toBeLessThanOrEqual(100);
        }
    });
});

describe("dropOneRows", () => {
    it("surfaces only members whose absence would lengthen the window", () => {
        const journeys = [
            journey("a", "Ana Diaz", "2026-07-10T07:00:00Z", "2026-07-11T07:00:00Z"),
            journey("b", "Bo Chen", "2026-07-10T07:00:00Z", "2026-07-11T07:00:00Z"),
            // Cy is the sole constraint: leaves far earlier than the others.
            journey("c", "Cy Ray", "2026-07-10T07:00:00Z", "2026-07-10T13:00:00Z"),
        ];

        const rows = dropOneRows(solveOverlap(presencesOf(journeys)), journeys);

        expect(rows).toHaveLength(1);
        expect(rows[0].displayName).toBe("Cy Ray");
        expect(rows[0].isConstraint).toBe(true);
        // 6h with Cy, 24h without.
        expect(rows[0].without!.hours).toBe(24);
        expect(rows[0].gainHours).toBe(18);
    });

    it("is empty when every member shares the same window", () => {
        const journeys = [
            journey("a", "Ana", "2026-07-10T07:00:00Z", "2026-07-11T07:00:00Z"),
            journey("b", "Bo", "2026-07-10T07:00:00Z", "2026-07-11T07:00:00Z"),
        ];

        expect(dropOneRows(solveOverlap(presencesOf(journeys)), journeys)).toEqual([]);
    });

    it("ranks the biggest constraint first", () => {
        const journeys = [
            journey("a", "Ana", "2026-07-10T00:00:00Z", "2026-07-14T00:00:00Z"),
            // Bo leaves early; Cy arrives late. Bo costs the group more.
            journey("b", "Bo", "2026-07-10T00:00:00Z", "2026-07-11T00:00:00Z"),
            journey("c", "Cy", "2026-07-10T18:00:00Z", "2026-07-14T00:00:00Z"),
        ];

        const rows = dropOneRows(solveOverlap(presencesOf(journeys)), journeys);
        expect(rows[0].displayName).toBe("Bo");
        expect(rows[0].gainHours).toBeGreaterThan(rows[1].gainHours);
    });
});

describe("pickupSuggestions", () => {
    it("groups arrivals landing within 90 minutes at the same airport", () => {
        const journeys = [
            journey("a", "Ana Diaz", "2026-10-25T06:40:00Z", null),
            journey("b", "Bo Chen", "2026-10-25T07:30:00Z", null),
            // Same time, different airport: never a shared ride.
            journey("c", "Cy Ray", "2026-10-25T07:00:00Z", null),
        ];

        journeys[0].arrival!.destination = "PDX";
        journeys[1].arrival!.destination = "PDX";
        journeys[2].arrival!.destination = "SEA";

        const suggestions = pickupSuggestions(journeys);

        expect(suggestions).toHaveLength(1);
        expect(suggestions[0].memberNames).toEqual(["Ana", "Bo"]);
        expect(suggestions[0].location).toBe("PDX");
        expect(suggestions[0].spanMinutes).toBe(50);
    });

    it("suggests nothing when arrivals are far apart", () => {
        const journeys = [
            journey("a", "Ana", "2026-10-25T06:00:00Z", null),
            journey("b", "Bo", "2026-10-25T18:00:00Z", null),
        ];
        journeys[0].arrival!.destination = "PDX";
        journeys[1].arrival!.destination = "PDX";

        expect(pickupSuggestions(journeys)).toEqual([]);
    });
});
