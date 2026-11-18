import { describe, expect, it } from "vitest";
import {
    MAX_POLL_OPTIONS,
    MAX_RANGE_DAYS,
    leadingOptionId,
    lockedOptionId,
    rangeDays,
    rankOptions,
    scoreOf,
    tallyOption,
    validateRange,
    type OptionCounts,
} from "../date-poll";

function opt(
    id: string,
    startDate: string,
    yes: number,
    maybe: number,
    no: number,
    endDate = startDate,
): OptionCounts {
    return { optionId: id, startDate, endDate, yes, maybe, no };
}

describe("scoreOf", () => {
    it("counts yes as 1 and maybe as 0.5", () => {
        expect(scoreOf({ yes: 3, maybe: 2 })).toBe(4);
        expect(scoreOf({ yes: 0, maybe: 0 })).toBe(0);
    });
});

describe("leadingOptionId", () => {
    it("picks the highest score", () => {
        const a = opt("a", "2026-10-01", 2, 0, 0);
        const b = opt("b", "2026-10-08", 2, 2, 0);
        expect(leadingOptionId([a, b])).toBe("b");
    });

    it("breaks a score tie on more yes votes", () => {
        // 2 yes = 2.0, and 1 yes + 2 maybe = 2.0.
        const a = opt("a", "2026-10-01", 1, 2, 0);
        const b = opt("b", "2026-10-08", 2, 0, 0);
        expect(leadingOptionId([a, b])).toBe("b");
    });

    it("then breaks on fewer no votes", () => {
        const a = opt("a", "2026-10-01", 2, 0, 3);
        const b = opt("b", "2026-10-08", 2, 0, 1);
        expect(leadingOptionId([a, b])).toBe("b");
    });

    it("then on the earlier start, whatever the input order", () => {
        const a = opt("a", "2026-10-01", 2, 0, 1);
        const b = opt("b", "2026-09-20", 2, 0, 1);
        expect(leadingOptionId([a, b])).toBe("b");
        expect(leadingOptionId([b, a])).toBe("b");
    });

    it("names nothing when there is no availability at all", () => {
        expect(leadingOptionId([])).toBeNull();
        expect(leadingOptionId([opt("a", "2026-10-01", 0, 0, 0)])).toBeNull();
        expect(leadingOptionId([opt("a", "2026-10-01", 0, 0, 4)])).toBeNull();
    });

    it("a lone maybe is enough to lead", () => {
        expect(leadingOptionId([opt("a", "2026-10-01", 0, 1, 0)])).toBe("a");
    });
});

describe("rankOptions", () => {
    it("does not mutate its input", () => {
        const input = [opt("a", "2026-10-08", 0, 0, 0), opt("b", "2026-10-01", 1, 0, 0)];
        const copy = input.slice();
        rankOptions(input);
        expect(input).toEqual(copy);
    });
});

describe("rangeDays", () => {
    it("is inclusive", () => {
        expect(rangeDays("2026-10-24", "2026-10-24")).toBe(1);
        expect(rangeDays("2026-10-24", "2026-10-27")).toBe(4);
    });

    it("is not shifted by a month boundary or leap day", () => {
        expect(rangeDays("2026-10-30", "2026-11-02")).toBe(4);
        expect(rangeDays("2028-02-28", "2028-03-01")).toBe(3);
    });

    it("rejects dates that are not real", () => {
        expect(rangeDays("2026-02-31", "2026-03-02")).toBeNull();
        expect(rangeDays("nope", "2026-03-02")).toBeNull();
    });
});

describe("validateRange", () => {
    it("accepts a normal range", () => {
        expect(validateRange("2026-10-24", "2026-10-27", [])).toBeNull();
        expect(validateRange("2026-10-24", "2026-10-24", [])).toBeNull();
    });

    it("rejects an end before the start", () => {
        expect(validateRange("2026-10-27", "2026-10-24", [])).toMatch(/on or after/);
    });

    it("rejects missing or impossible dates", () => {
        expect(validateRange("", "2026-10-24", [])).toMatch(/Pick/);
        expect(validateRange("2026-02-30", "2026-03-02", [])).toMatch(/Pick/);
    });

    it("rejects a range longer than the maximum", () => {
        expect(validateRange("2026-10-01", "2026-10-31", [])).toBeNull();
        expect(validateRange("2026-10-01", "2026-11-01", [])).toMatch(/at most 31 days/);
    });

    it("caps the number of options", () => {
        const existing = Array.from({ length: MAX_POLL_OPTIONS }, (_, i) => ({
            startDate: `2026-10-${String(i + 1).padStart(2, "0")}`,
            endDate: `2026-10-${String(i + 1).padStart(2, "0")}`,
        }));
        expect(validateRange("2026-12-01", "2026-12-03", existing)).toMatch(/at most/);
        expect(validateRange("2026-12-01", "2026-12-03", existing.slice(1))).toBeNull();
    });

    it("rejects a duplicate range", () => {
        const existing = [{ startDate: "2026-10-24", endDate: "2026-10-27" }];
        expect(validateRange("2026-10-24", "2026-10-27", existing)).toMatch(/already/);
        expect(validateRange("2026-10-24", "2026-10-28", existing)).toBeNull();
    });

    it("exposes the length limit", () => {
        expect(MAX_RANGE_DAYS).toBeGreaterThan(7);
    });
});

describe("lockedOptionId", () => {
    const options = [
        { optionId: "a", startDate: "2026-10-01", endDate: "2026-10-04" },
        { optionId: "b", startDate: "2026-10-08", endDate: "2026-10-11" },
    ];

    it("is the option the trip dates match", () => {
        expect(lockedOptionId({ startDate: "2026-10-08", endDate: "2026-10-11" }, options)).toBe(
            "b",
        );
    });

    it("is null when the trip has no dates or dates matching no option", () => {
        expect(lockedOptionId({ startDate: null, endDate: null }, options)).toBeNull();
        expect(lockedOptionId({ startDate: "2026-10-08", endDate: "2026-10-12" }, options)).toBeNull();
        expect(lockedOptionId({ startDate: "2026-10-08", endDate: null }, options)).toBeNull();
    });
});

describe("tallyOption", () => {
    const roster = [
        { userId: "u1", displayName: "Maya" },
        { userId: "u2", displayName: "Liz" },
        { userId: "u3", displayName: "Sam" },
        { userId: "u4", displayName: "Ben" },
    ];

    it("buckets every roster member exactly once", () => {
        const t = tallyOption(roster, [
            { userId: "u1", vote: "yes" },
            { userId: "u2", vote: "maybe" },
            { userId: "u3", vote: "no" },
        ]);
        expect(t.yes.map((p) => p.displayName)).toEqual(["Maya"]);
        expect(t.maybe.map((p) => p.displayName)).toEqual(["Liz"]);
        expect(t.no.map((p) => p.displayName)).toEqual(["Sam"]);
        expect(t.notVoted.map((p) => p.displayName)).toEqual(["Ben"]);
    });

    it("ignores votes from people no longer on the roster", () => {
        const t = tallyOption(roster, [{ userId: "gone", vote: "yes" }]);
        expect(t.yes).toEqual([]);
        expect(t.notVoted).toHaveLength(4);
    });
});
