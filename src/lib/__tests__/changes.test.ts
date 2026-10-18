import { describe, it, expect } from "vitest";
import { relativeTime } from "../changes";

/**
 * `relativeTime` is the only pure function in changes.ts — `recentShrink`
 * does I/O and is exercised against the live database instead.
 *
 * A fixed `now` is passed explicitly rather than mocking the clock: these are
 * pure inputs, and the React lint rules in this project treat reading the
 * ambient clock as impure for good reason.
 */
const NOW = new Date("2026-10-24T12:00:00Z");

function ago(ms: number) {
    return new Date(NOW.getTime() - ms);
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

describe("relativeTime", () => {
    it("calls the last minute 'just now'", () => {
        expect(relativeTime(ago(0), NOW)).toBe("just now");
        expect(relativeTime(ago(59_000), NOW)).toBe("just now");
    });

    it("singularizes one minute", () => {
        expect(relativeTime(ago(MINUTE), NOW)).toBe("1 minute ago");
    });

    it("counts minutes up to the hour", () => {
        expect(relativeTime(ago(2 * MINUTE), NOW)).toBe("2 minutes ago");
        expect(relativeTime(ago(59 * MINUTE), NOW)).toBe("59 minutes ago");
    });

    it("singularizes one hour", () => {
        expect(relativeTime(ago(HOUR), NOW)).toBe("1 hour ago");
    });

    it("renders the comp's example", () => {
        // "Changed 2 hours ago by Maya" — mockups/overview.html.
        expect(relativeTime(ago(2 * HOUR), NOW)).toBe("2 hours ago");
    });

    it("counts hours up to the day", () => {
        expect(relativeTime(ago(23 * HOUR), NOW)).toBe("23 hours ago");
    });

    it("calls one day 'yesterday'", () => {
        expect(relativeTime(ago(DAY), NOW)).toBe("yesterday");
    });

    it("counts days beyond that", () => {
        expect(relativeTime(ago(2 * DAY), NOW)).toBe("2 days ago");
        expect(relativeTime(ago(10 * DAY), NOW)).toBe("10 days ago");
    });

    it("does not produce a negative phrase for a clock-skewed future instant", () => {
        // Server and client clocks disagree by seconds in practice; a change
        // stamped slightly ahead must not read as "-1 minutes ago".
        expect(relativeTime(new Date(NOW.getTime() + 30_000), NOW)).toBe("just now");
    });

    it("accepts epoch milliseconds as well as a Date", () => {
        expect(relativeTime(ago(2 * HOUR).getTime(), NOW.getTime())).toBe("2 hours ago");
    });
});
