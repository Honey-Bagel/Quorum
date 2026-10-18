import { describe, it, expect } from "vitest";
import {
    intersect,
    solveOverlap,
    compareWindows,
    clusterArrivals,
    type Presence,
} from "../overlap";

/** Helper: build an epoch-ms instant from a UTC ISO string. */
const t = (iso: string) => new Date(iso).getTime();

describe("intersect", () => {
    it("returns null for an empty group", () => {
        expect(intersect([])).toBeNull();
    });

    it("returns the single interval for one member", () => {
        const w = intersect([
            { memberId: "a", arrival: t("2026-10-24T18:00Z"), departure: t("2026-10-27T18:00Z") },
        ]);
        expect(w?.hours).toBe(72);
    });

    it("takes latest arrival and earliest departure", () => {
        const w = intersect([
            { memberId: "a", arrival: t("2026-10-24T12:00Z"), departure: t("2026-10-27T12:00Z") },
            { memberId: "b", arrival: t("2026-10-25T09:00Z"), departure: t("2026-10-26T20:00Z") },
        ]);
        expect(w?.start).toBe(t("2026-10-25T09:00Z"));
        expect(w?.end).toBe(t("2026-10-26T20:00Z"));
        expect(w?.hours).toBe(35);
    });

    it("returns null when intervals do not overlap at all", () => {
        expect(
            intersect([
                { memberId: "a", arrival: t("2026-10-24T00:00Z"), departure: t("2026-10-25T00:00Z") },
                { memberId: "b", arrival: t("2026-10-26T00:00Z"), departure: t("2026-10-27T00:00Z") },
            ]),
        ).toBeNull();
    });

    it("treats a zero-width touch as no overlap", () => {
        expect(
            intersect([
                { memberId: "a", arrival: t("2026-10-24T00:00Z"), departure: t("2026-10-25T00:00Z") },
                { memberId: "b", arrival: t("2026-10-25T00:00Z"), departure: t("2026-10-26T00:00Z") },
            ]),
        ).toBeNull();
    });
});

describe("solveOverlap", () => {
    /**
     * The demo roster from the mockups: six members, everyone present
     * Fri 2pm to Sun 11am. Times here are UTC; the mockup shows PDT.
     */
    const roster: Presence[] = [
        { memberId: "sam", arrival: t("2026-10-24T19:00Z"), departure: t("2026-10-27T19:00Z") },
        { memberId: "maya", arrival: t("2026-10-25T06:40Z"), departure: t("2026-10-28T01:15Z") },
        { memberId: "alex", arrival: t("2026-10-25T04:05Z"), departure: t("2026-10-27T22:20Z") },
        { memberId: "jae", arrival: t("2026-10-25T01:50Z"), departure: t("2026-10-27T20:10Z") },
        { memberId: "liz", arrival: t("2026-10-25T03:10Z"), departure: t("2026-10-27T21:45Z") },
        { memberId: "noah", arrival: t("2026-10-25T05:25Z"), departure: t("2026-10-27T18:00Z") },
    ];

    it("identifies the gating members", () => {
        const r = solveOverlap(roster);
        expect(r.lastToArrive).toBe("maya");
        expect(r.firstToLeave).toBe("noah");
    });

    it("computes the full-group window from those two", () => {
        const r = solveOverlap(roster);
        expect(r.window?.start).toBe(t("2026-10-25T06:40Z"));
        expect(r.window?.end).toBe(t("2026-10-27T18:00Z"));
    });

    it("drop-one grows the window when the gating member is removed", () => {
        const r = solveOverlap(roster);
        const full = r.window!.hours;
        // Dropping the last to arrive must extend the start.
        expect(r.dropOne["maya"]!.hours).toBeGreaterThan(full);
        // Dropping the first to leave must extend the end.
        expect(r.dropOne["noah"]!.hours).toBeGreaterThan(full);
    });

    it("drop-one leaves the window unchanged for a non-gating member", () => {
        const r = solveOverlap(roster);
        expect(r.dropOne["sam"]!.hours).toBe(r.window!.hours);
    });

    it("recovers a window that only exists without one member", () => {
        const withOutlier: Presence[] = [
            { memberId: "a", arrival: t("2026-10-24T00:00Z"), departure: t("2026-10-27T00:00Z") },
            { memberId: "b", arrival: t("2026-10-24T06:00Z"), departure: t("2026-10-26T00:00Z") },
            // Never overlaps the others at all.
            { memberId: "c", arrival: t("2026-11-01T00:00Z"), departure: t("2026-11-02T00:00Z") },
        ];
        const r = solveOverlap(withOutlier);
        expect(r.window).toBeNull();
        expect(r.dropOne["c"]).not.toBeNull();
        expect(r.dropOne["c"]!.hours).toBe(42);
    });

    it("ignores segments where departure precedes arrival", () => {
        const r = solveOverlap([
            { memberId: "a", arrival: t("2026-10-24T00:00Z"), departure: t("2026-10-27T00:00Z") },
            { memberId: "bad", arrival: t("2026-10-27T00:00Z"), departure: t("2026-10-24T00:00Z") },
        ]);
        expect(r.window?.hours).toBe(72);
    });

    it("handles an empty roster without throwing", () => {
        const r = solveOverlap([]);
        expect(r.window).toBeNull();
        expect(r.dropOne).toEqual({});
    });
});

describe("compareWindows", () => {
    const before: Presence[] = [
        { memberId: "a", arrival: t("2026-10-24T00:00Z"), departure: t("2026-10-27T00:00Z") },
        { memberId: "b", arrival: t("2026-10-24T00:00Z"), departure: t("2026-10-27T00:00Z") },
    ];

    it("detects a shrink and reports both durations", () => {
        const after: Presence[] = [
            before[0],
            { memberId: "b", arrival: t("2026-10-24T00:00Z"), departure: t("2026-10-25T00:00Z") },
        ];
        const w = compareWindows(before, after);
        expect(w.shrinks).toBe(true);
        expect(w.beforeHours).toBe(72);
        expect(w.afterHours).toBe(24);
        expect(w.deltaHours).toBe(-48);
    });

    it("does not warn when the window grows", () => {
        const after: Presence[] = [
            before[0],
            { memberId: "b", arrival: t("2026-10-23T00:00Z"), departure: t("2026-10-28T00:00Z") },
        ];
        expect(compareWindows(before, after).shrinks).toBe(false);
    });

    it("reports zero when the window disappears entirely", () => {
        const after: Presence[] = [
            before[0],
            { memberId: "b", arrival: t("2026-11-01T00:00Z"), departure: t("2026-11-02T00:00Z") },
        ];
        const w = compareWindows(before, after);
        expect(w.shrinks).toBe(true);
        expect(w.afterHours).toBe(0);
    });
});

describe("clusterArrivals", () => {
    it("clusters arrivals inside the window at the same airport", () => {
        const clusters = clusterArrivals([
            { memberId: "a", at: t("2026-10-24T20:00Z"), location: "PDX" },
            { memberId: "b", at: t("2026-10-24T20:45Z"), location: "PDX" },
            { memberId: "c", at: t("2026-10-25T06:00Z"), location: "PDX" },
        ]);
        expect(clusters).toHaveLength(1);
        expect(clusters[0].memberIds).toEqual(["a", "b"]);
        expect(clusters[0].location).toBe("PDX");
    });

    it("does not cluster across different airports", () => {
        const clusters = clusterArrivals([
            { memberId: "a", at: t("2026-10-24T20:00Z"), location: "PDX" },
            { memberId: "b", at: t("2026-10-24T20:10Z"), location: "SEA" },
        ]);
        expect(clusters).toHaveLength(0);
    });

    it("drops lone arrivals — there is nothing to share", () => {
        const clusters = clusterArrivals([
            { memberId: "a", at: t("2026-10-24T20:00Z"), location: "PDX" },
        ]);
        expect(clusters).toHaveLength(0);
    });

    it("keeps a cluster within the window end to end, not chained", () => {
        // Each is 60m after the previous. With a 90m window, a naive
        // neighbour-chaining implementation would put all three together.
        const clusters = clusterArrivals([
            { memberId: "a", at: t("2026-10-24T20:00Z"), location: "PDX" },
            { memberId: "b", at: t("2026-10-24T21:00Z"), location: "PDX" },
            { memberId: "c", at: t("2026-10-24T22:00Z"), location: "PDX" },
        ]);
        expect(clusters).toHaveLength(1);
        expect(clusters[0].memberIds).toEqual(["a", "b"]);
    });

    it("respects a custom window", () => {
        const clusters = clusterArrivals(
            [
                { memberId: "a", at: t("2026-10-24T20:00Z"), location: "PDX" },
                { memberId: "b", at: t("2026-10-24T20:45Z"), location: "PDX" },
            ],
            30,
        );
        expect(clusters).toHaveLength(0);
    });

    it("returns clusters in chronological order", () => {
        const clusters = clusterArrivals([
            { memberId: "c", at: t("2026-10-25T10:00Z"), location: "SEA" },
            { memberId: "d", at: t("2026-10-25T10:30Z"), location: "SEA" },
            { memberId: "a", at: t("2026-10-24T20:00Z"), location: "PDX" },
            { memberId: "b", at: t("2026-10-24T20:30Z"), location: "PDX" },
        ]);
        expect(clusters.map((c) => c.location)).toEqual(["PDX", "SEA"]);
    });
});
