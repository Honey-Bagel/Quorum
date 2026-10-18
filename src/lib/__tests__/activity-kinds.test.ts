import { describe, expect, it } from "vitest";
import {
    activityIconName,
    checkWindow,
    pinFraction,
    windowWarning,
} from "../activity-kinds";
import type { Window } from "../overlap";

/* --- Fixtures ------------------------------------------------------------ */

const ms = (iso: string) => new Date(iso).getTime();

/** Everyone present Fri 25 Oct 2pm — Sun 27 Oct 11am UTC. */
const WINDOW: Window = {
    start: ms("2026-10-25T14:00:00Z"),
    end: ms("2026-10-27T11:00:00Z"),
    hours: 45,
};

function at(start: string, end?: string) {
    return {
        startsAtUtc: ms(start),
        endsAtUtc: end ? ms(end) : null,
    };
}

/* --- Inside -------------------------------------------------------------- */

describe("checkWindow — inside", () => {
    it("accepts an activity fully inside the window", () => {
        const check = checkWindow(at("2026-10-26T19:00:00Z", "2026-10-26T21:00:00Z"), WINDOW);

        expect(check.fit).toBe("inside");
        expect(check.reason).toBeNull();
        expect(windowWarning(check)).toBeNull();
    });

    it("accepts an instant with no end time", () => {
        // The common case: "dinner Friday at 7" with no decided end. Treating
        // a missing end as "runs forever" would warn on every half-filled
        // proposal.
        const check = checkWindow(at("2026-10-26T19:00:00Z"), WINDOW);
        expect(check.fit).toBe("inside");
    });

    it("accepts an activity exactly on both boundaries", () => {
        const check = checkWindow(at("2026-10-25T14:00:00Z", "2026-10-27T11:00:00Z"), WINDOW);
        expect(check.fit).toBe("inside");
    });
});

/* --- Outside ------------------------------------------------------------- */

describe("checkWindow — outside", () => {
    it("flags an activity entirely before everyone arrives", () => {
        const check = checkWindow(at("2026-10-25T08:00:00Z", "2026-10-25T10:00:00Z"), WINDOW);

        expect(check.fit).toBe("outside");
        expect(check.reason).toBe("before everyone has arrived");
        expect(windowWarning(check)).toContain("Outside everyone-here window");
    });

    it("flags an activity entirely after the first departure", () => {
        const check = checkWindow(at("2026-10-27T18:00:00Z"), WINDOW);

        expect(check.fit).toBe("outside");
        expect(check.reason).toBe("after the first person leaves");
    });

    it("treats an activity ending exactly at the window start as outside", () => {
        // It ends the instant the window opens, so nobody is present for any
        // of it.
        const check = checkWindow(at("2026-10-25T12:00:00Z", "2026-10-25T13:59:59Z"), WINDOW);
        expect(check.fit).toBe("outside");
    });
});

/* --- Partial ------------------------------------------------------------- */

describe("checkWindow — partial", () => {
    it("flags an activity that starts early and ends inside", () => {
        const check = checkWindow(at("2026-10-25T10:00:00Z", "2026-10-25T18:00:00Z"), WINDOW);

        expect(check.fit).toBe("partial");
        expect(check.reason).toBe("starts before everyone has arrived");
        expect(windowWarning(check)).toContain("Partly outside");
    });

    it("flags an activity that starts inside and runs past the departure", () => {
        const check = checkWindow(at("2026-10-27T09:00:00Z", "2026-10-27T15:00:00Z"), WINDOW);

        expect(check.fit).toBe("partial");
        expect(check.reason).toBe("runs past the first departure");
    });

    it("flags an activity that swallows the whole window", () => {
        const check = checkWindow(at("2026-10-24T00:00:00Z", "2026-10-28T00:00:00Z"), WINDOW);

        expect(check.fit).toBe("partial");
        expect(check.reason).toContain("both ends");
    });

    it("distinguishes the two edges, because the fix differs", () => {
        const early = checkWindow(at("2026-10-25T10:00:00Z", "2026-10-25T18:00:00Z"), WINDOW);
        const late = checkWindow(at("2026-10-27T09:00:00Z", "2026-10-27T15:00:00Z"), WINDOW);

        expect(early.reason).not.toBe(late.reason);
    });
});

/* --- Unknown ------------------------------------------------------------- */

describe("checkWindow — unknown", () => {
    it("says nothing about an activity with no start time", () => {
        const check = checkWindow({ startsAtUtc: null, endsAtUtc: null }, WINDOW);

        expect(check.fit).toBe("unknown");
        expect(windowWarning(check)).toBeNull();
    });

    it("says nothing when the trip has no full-group window", () => {
        // Either nobody has entered a journey, or the group genuinely never
        // overlaps. There is no claim to make, and inventing one would be
        // worse than silence.
        const check = checkWindow(at("2026-10-26T19:00:00Z"), null);

        expect(check.fit).toBe("unknown");
        expect(check.reason).toBeNull();
    });

    it("never warns without a reason to render", () => {
        // Invariant 6 pairs the icon with text. A warning state with a null
        // reason would render an icon and nothing else.
        const cases = [
            checkWindow(at("2026-10-25T08:00:00Z"), WINDOW),
            checkWindow(at("2026-10-27T18:00:00Z"), WINDOW),
            checkWindow(at("2026-10-25T10:00:00Z", "2026-10-25T18:00:00Z"), WINDOW),
            checkWindow(at("2026-10-24T00:00:00Z", "2026-10-28T00:00:00Z"), WINDOW),
        ];

        for (const c of cases) {
            expect(c.fit).not.toBe("inside");
            expect(c.reason).toBeTruthy();
            expect(windowWarning(c)).toBeTruthy();
        }
    });
});

/* --- Pin positioning ----------------------------------------------------- */

describe("pinFraction", () => {
    const range = { start: ms("2026-10-25T00:00:00Z"), end: ms("2026-10-28T00:00:00Z") };

    it("puts the range start at 0 and the end at 1", () => {
        expect(pinFraction(range.start, range)).toBe(0);
        expect(pinFraction(range.end, range)).toBe(1);
    });

    it("puts the midpoint at 0.5", () => {
        expect(pinFraction(ms("2026-10-26T12:00:00Z"), range)).toBeCloseTo(0.5, 5);
    });

    it("clamps an activity outside the rendered range", () => {
        // It still has to be drawn somewhere; the warning explains the edge.
        expect(pinFraction(ms("2026-10-20T00:00:00Z"), range)).toBe(0);
        expect(pinFraction(ms("2026-11-01T00:00:00Z"), range)).toBe(1);
    });

    it("does not divide by zero on a degenerate range", () => {
        expect(pinFraction(range.start, { start: range.start, end: range.start })).toBe(0);
    });
});

/* --- Icons --------------------------------------------------------------- */

describe("activityIconName", () => {
    it("picks a glyph from words in the title", () => {
        expect(activityIconName("Group dinner at Nodoguro")).toBe("utensils");
        expect(activityIconName("Karaoke night")).toBe("music");
        expect(activityIconName("Forest Park hike")).toBe("trees");
        expect(activityIconName("Arcade + bowling")).toBe("gamepad");
    });

    it("is case-insensitive", () => {
        expect(activityIconName("DINNER")).toBe("utensils");
    });

    it("falls back to a neutral glyph", () => {
        // Decoration only: every card carries its title, time and place as
        // text, so a miss costs nothing.
        expect(activityIconName("Thing we have not named yet")).toBe("calendar");
    });

    it("matches whole words, not substrings", () => {
        // "barbecue" contains "bar" but is not a bar.
        expect(activityIconName("Backyard barbecue")).not.toBe("beer");
    });
});
