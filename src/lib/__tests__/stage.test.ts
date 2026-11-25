import { describe, expect, it } from "vitest";
import { deriveStage, myTodos, stageSteps, type StageInput } from "../stage";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 10, 1, 12);

const base: StageInput = {
    startDate: "2026-11-13",
    endDate: "2026-11-15",
    today: "2026-11-01",
    nowMs: NOW,
    quorumMet: false,
    committedCount: 0,
    firstArrivalMs: null,
    lastDepartureMs: null,
};

describe("deriveStage", () => {
    it("is forming before quorum", () => {
        expect(deriveStage(base)).toBe("forming");
    });

    it("is forming when quorum is met but there are no dates yet", () => {
        expect(deriveStage({ ...base, quorumMet: true, startDate: null, endDate: null })).toBe(
            "forming",
        );
    });

    it("is booking once quorum is met and dates are set", () => {
        expect(deriveStage({ ...base, quorumMet: true })).toBe("booking");
    });

    it("treats two people booking as happening even without pledges", () => {
        expect(deriveStage({ ...base, committedCount: 2 })).toBe("booking");
    });

    it("is on the ground inside the trip dates", () => {
        expect(deriveStage({ ...base, today: "2026-11-13" })).toBe("on-the-ground");
        expect(deriveStage({ ...base, today: "2026-11-15" })).toBe("on-the-ground");
    });

    it("is on the ground once the first person lands, even before the start date", () => {
        expect(
            deriveStage({
                ...base,
                today: "2026-11-12",
                firstArrivalMs: NOW - DAY,
                lastDepartureMs: NOW + 3 * DAY,
            }),
        ).toBe("on-the-ground");
    });

    it("is wrap-up after the end date", () => {
        expect(deriveStage({ ...base, today: "2026-11-16", quorumMet: true })).toBe("wrap-up");
    });

    it("uses journeys for wrap-up when the trip never set dates", () => {
        expect(
            deriveStage({
                ...base,
                startDate: null,
                endDate: null,
                firstArrivalMs: NOW - 5 * DAY,
                lastDepartureMs: NOW - DAY,
            }),
        ).toBe("wrap-up");
    });

    it("lets the end date win over a late departure", () => {
        // Someone stayed on after the trip: the trip is still over.
        expect(
            deriveStage({
                ...base,
                today: "2026-11-17",
                firstArrivalMs: NOW - 5 * DAY,
                lastDepartureMs: NOW + DAY,
            }),
        ).toBe("wrap-up");
    });
});

describe("stageSteps", () => {
    it("marks earlier steps done and later ones upcoming", () => {
        expect(stageSteps("on-the-ground").map((s) => s.state)).toEqual([
            "done",
            "done",
            "current",
            "upcoming",
        ]);
    });
});

describe("myTodos", () => {
    const todo = {
        stage: "forming" as const,
        hasJourney: false,
        journeyComplete: false,
        journeyMissingCost: false,
        hasLodging: false,
        commitment: "interested" as const,
        owesCents: 0,
    };

    it("asks an undecided member to commit first", () => {
        expect(myTodos(todo).map((t) => t.id)).toEqual(["commit", "journey", "lodging"]);
    });

    it("asks for the missing leg and cost rather than the whole journey", () => {
        const ids = myTodos({ ...todo, hasJourney: true, journeyMissingCost: true }).map((t) => t.id);
        expect(ids).toContain("journey-leg");
        expect(ids).toContain("journey-cost");
        expect(ids).not.toContain("journey");
    });

    it("has nothing for someone who is out", () => {
        expect(myTodos({ ...todo, commitment: "out" })).toEqual([]);
    });

    it("only asks for settle-up once the trip is happening or over", () => {
        expect(myTodos({ ...todo, owesCents: 500 }).map((t) => t.id)).not.toContain("settle");
        expect(
            myTodos({ ...todo, stage: "wrap-up", owesCents: 500, commitment: "committed" }).map(
                (t) => t.id,
            ),
        ).toEqual(["settle"]);
    });
});
