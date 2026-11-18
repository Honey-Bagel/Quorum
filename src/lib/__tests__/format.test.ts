import { describe, it, expect } from "vitest";
import {
    money,
    duration,
    daysUntil,
    deadlineStatus,
    relativeOrTime,
    dateTime,
    timeOnly,
    zoneAbbrev,
    fromZonedParts,
    inZone,
    addCalendarDays,
} from "../format";

describe("addCalendarDays", () => {
    it("steps across a month and a year boundary", () => {
        expect(addCalendarDays("2026-10-31", 1)).toBe("2026-11-01");
        expect(addCalendarDays("2026-12-31", 1)).toBe("2027-01-01");
    });

    it("handles a leap day", () => {
        expect(addCalendarDays("2028-02-28", 1)).toBe("2028-02-29");
    });

    it("rejects a malformed date", () => {
        expect(addCalendarDays("31/10/2026", 1)).toBeNull();
    });

    it("lands on the next wall-clock day across a DST change", () => {
        // US DST ends 1 Nov 2026: that day is 25 hours long in Los Angeles.
        // 11pm Saturday to 12:30am Sunday must be the next calendar day.
        const next = addCalendarDays("2026-10-31", 1)!;
        const end = fromZonedParts(next, "00:30", "America/Los_Angeles");
        expect(inZone(end!, "America/Los_Angeles", "yyyy-MM-dd HH:mm")).toBe("2026-11-01 00:30");
    });
});

describe("money", () => {
    it("renders cents as dollars", () => {
        expect(money(61_200)).toBe("$612.00");
        expect(money(1200, { currency: "JPY" })).toBe("¥1,200");
        expect(money(31_840, { currency: "EUR" })).toBe("€318.40");
    });

    it("keeps cents when they are non-zero", () => {
        expect(money(31_840)).toBe("$318.40");
    });

    it("drops cents in compact mode only when they are zero", () => {
        expect(money(61_200, { compact: true })).toBe("$612");
        expect(money(31_840, { compact: true })).toBe("$318.40");
    });

    it("groups thousands", () => {
        expect(money(124_000)).toBe("$1,240.00");
    });

    it("uses a real minus sign for negatives, not a hyphen", () => {
        expect(money(-9_400)).toBe("−$94.00");
    });

    it("can show an explicit plus", () => {
        expect(money(9_400, { sign: true })).toBe("+$94.00");
        expect(money(0, { sign: true })).toBe("$0.00");
    });
});

describe("duration", () => {
    it("renders whole hours", () => {
        expect(duration(41)).toBe("41h");
    });

    it("renders hours and minutes", () => {
        expect(duration(41.5)).toBe("41h 30m");
    });

    it("handles zero", () => {
        expect(duration(0)).toBe("0h");
    });
});

describe("daysUntil", () => {
    it("counts whole days ahead", () => {
        const now = new Date("2026-09-14T00:00:00Z");
        expect(daysUntil(new Date("2026-09-23T00:00:00Z"), now)).toBe(9);
    });

    it("floors at zero once the deadline has passed", () => {
        const now = new Date("2026-09-24T00:00:00Z");
        expect(daysUntil(new Date("2026-09-23T00:00:00Z"), now)).toBe(0);
    });
});

describe("deadlineStatus", () => {
    // `daysUntil` floors at zero, so a deadline that passed last month reads
    // as "Today" forever. Week 8 needs the three cases apart, because the
    // decision deadline is supposed to resolve.
    it("counts whole days ahead while upcoming", () => {
        const now = new Date("2026-09-14T00:00:00Z");
        expect(deadlineStatus(new Date("2026-09-23T00:00:00Z"), now)).toEqual({
            state: "upcoming",
            days: 9,
        });
    });

    it("reads as today inside the last 24 hours", () => {
        // Claiming "1 day left" with six hours to go overstates it by most of
        // a day, and the last day is where that matters most.
        const now = new Date("2026-09-23T18:00:00Z");
        expect(deadlineStatus(new Date("2026-09-24T00:00:00Z"), now)).toEqual({
            state: "today",
            days: 0,
        });
    });

    it("reads as passed at the exact instant, not today", () => {
        const at = new Date("2026-09-23T00:00:00Z");
        expect(deadlineStatus(at, at)).toEqual({ state: "passed", days: 0 });
    });

    it("counts elapsed days once passed, as a positive number", () => {
        const now = new Date("2026-09-26T12:00:00Z");
        expect(deadlineStatus(new Date("2026-09-23T00:00:00Z"), now)).toEqual({
            state: "passed",
            days: 3,
        });
    });

    it("never reports a negative day count", () => {
        const now = new Date("2027-01-01T00:00:00Z");
        const status = deadlineStatus(new Date("2026-09-23T00:00:00Z"), now);

        expect(status.state).toBe("passed");
        expect(status.days).toBeGreaterThan(0);
    });
});

describe("deadline round-trip through a zone change (phase 2)", () => {
    // The settings form shows a stored UTC instant as a wall-clock date and
    // time in the trip's zone, and posts those same parts back. Re-anchoring
    // them in a NEW zone is what makes "decide by 5pm" keep meaning 5pm where
    // the trip is — so the stored instant moves, which the action reports.
    it("keeps the wall-clock reading and moves the instant", () => {
        const stored = fromZonedParts("2026-09-12", "17:00", "America/Los_Angeles");
        expect(stored).not.toBeNull();

        // What the form renders for the old zone.
        const shownDate = inZone(stored!, "America/Los_Angeles", "yyyy-MM-dd");
        const shownTime = inZone(stored!, "America/Los_Angeles", "HH:mm");
        expect(shownDate).toBe("2026-09-12");
        expect(shownTime).toBe("17:00");

        // Posted back unchanged, but re-anchored in Tokyo.
        const reanchored = fromZonedParts(shownDate, shownTime, "Asia/Tokyo");
        expect(reanchored).not.toBeNull();

        // Still 5pm, now 5pm in Tokyo — so the underlying instant differs.
        expect(inZone(reanchored!, "Asia/Tokyo", "HH:mm")).toBe("17:00");
        expect(reanchored!.getTime()).not.toBe(stored!.getTime());
    });

    it("round-trips unchanged when the zone is unchanged", () => {
        const stored = fromZonedParts("2026-09-12", "17:00", "America/Los_Angeles");
        const again = fromZonedParts(
            inZone(stored!, "America/Los_Angeles", "yyyy-MM-dd"),
            inZone(stored!, "America/Los_Angeles", "HH:mm"),
            "America/Los_Angeles",
        );

        expect(again!.getTime()).toBe(stored!.getTime());
    });

    it("survives a DST boundary in the trip's own zone", () => {
        // 1 Nov 2026 is the fall-back day in America/Los_Angeles, the same
        // date the week-3 timeline test uses.
        const stored = fromZonedParts("2026-11-01", "12:00", "America/Los_Angeles");
        const again = fromZonedParts(
            inZone(stored!, "America/Los_Angeles", "yyyy-MM-dd"),
            inZone(stored!, "America/Los_Angeles", "HH:mm"),
            "America/Los_Angeles",
        );

        expect(again!.getTime()).toBe(stored!.getTime());
        expect(inZone(again!, "America/Los_Angeles", "HH:mm")).toBe("12:00");
    });
});

describe("relativeOrTime (phase 4 chat timestamps)", () => {
    const zone = "America/Los_Angeles";

    it("shows a bare time for a message sent today", () => {
        // 2026-10-25T02:42Z is 7:42pm PDT on the 24th.
        const now = new Date("2026-10-25T05:00:00Z");
        expect(relativeOrTime(new Date("2026-10-25T02:42:00Z"), zone, now)).toBe("7:42pm");
    });

    it("includes the date for an older message", () => {
        // The comp shows a bare time on every bubble, which would make two
        // messages on different days look minutes apart.
        const now = new Date("2026-10-26T05:00:00Z");
        expect(relativeOrTime(new Date("2026-10-25T02:42:00Z"), zone, now)).toBe(
            "Sat 24 Oct, 7:42pm",
        );
    });

    it("decides same-day in the trip's zone, not in UTC", () => {
        // Both instants fall on 24 Oct in America/Los_Angeles (11:30pm and
        // 11:50pm PDT) but on 25 Oct in UTC. Comparing in UTC would call these
        // "today" and split them across a day divider twenty minutes apart.
        const now = new Date("2026-10-25T06:50:00Z");
        const sent = new Date("2026-10-25T06:30:00Z");

        expect(relativeOrTime(sent, zone, now)).toBe("11:30pm");
        // Stated explicitly: the same pair compared in UTC straddles midnight.
        expect(inZone(sent, "UTC", "yyyy-MM-dd")).not.toBe(
            inZone(sent, zone, "yyyy-MM-dd"),
        );
    });
});

describe("timezone rendering", () => {
    // 2026-10-25T06:40Z is 11:40pm PDT on 24 Oct.
    const instant = new Date("2026-10-25T06:40:00Z");

    it("renders an instant in the destination zone", () => {
        expect(dateTime(instant, "America/Los_Angeles")).toBe("Sat 24 Oct, 11:40pm");
    });

    it("renders the same instant differently in another zone", () => {
        expect(dateTime(instant, "Asia/Seoul")).toBe("Sun 25 Oct, 3:40pm");
    });

    it("renders time only", () => {
        expect(timeOnly(instant, "America/Los_Angeles")).toBe("11:40pm");
    });

    it("reports the correct zone abbreviation for the date", () => {
        expect(zoneAbbrev(instant, "America/Los_Angeles")).toBe("PDT");
        // Same zone, winter date: standard time.
        expect(zoneAbbrev(new Date("2026-12-25T06:40:00Z"), "America/Los_Angeles")).toBe("PST");
    });

    it("accepts epoch milliseconds as well as a Date", () => {
        expect(dateTime(instant.getTime(), "America/Los_Angeles")).toBe(
            dateTime(instant, "America/Los_Angeles"),
        );
    });
});

/**
 * Invariant 2: a wall-clock time typed into a form is read in the trip's zone
 * and stored as a UTC instant. These cases are the ones a hand-rolled offset
 * gets wrong.
 */
describe("fromZonedParts", () => {
    it("reads a wall clock time in the given zone, not the machine's", () => {
        // 5pm in Los Angeles on a summer date is PDT (UTC-7) -> midnight UTC.
        expect(fromZonedParts("2026-09-12", "17:00", "America/Los_Angeles")?.toISOString()).toBe(
            "2026-09-13T00:00:00.000Z",
        );
    });

    it("uses standard time for a winter date in the same zone", () => {
        // The same wall clock time in January is PST (UTC-8) -> 01:00 UTC.
        expect(fromZonedParts("2026-01-12", "17:00", "America/Los_Angeles")?.toISOString()).toBe(
            "2026-01-13T01:00:00.000Z",
        );
    });

    it("handles zones ahead of UTC", () => {
        expect(fromZonedParts("2026-09-12", "09:00", "Asia/Tokyo")?.toISOString()).toBe(
            "2026-09-12T00:00:00.000Z",
        );
    });

    it("defaults an empty time to midnight in the zone", () => {
        expect(fromZonedParts("2026-09-12", "", "Asia/Tokyo")?.toISOString()).toBe(
            "2026-09-11T15:00:00.000Z",
        );
    });

    it("round-trips through inZone", () => {
        const zone = "Europe/Berlin";
        const instant = fromZonedParts("2026-10-24", "14:30", zone)!;
        expect(inZone(instant, zone, "yyyy-MM-dd")).toBe("2026-10-24");
        expect(inZone(instant, zone, "HH:mm")).toBe("14:30");
    });

    it("rejects malformed input rather than guessing", () => {
        expect(fromZonedParts("", "17:00", "UTC")).toBeNull();
        expect(fromZonedParts("12/09/2026", "17:00", "UTC")).toBeNull();
        expect(fromZonedParts("2026-09-12", "5pm", "UTC")).toBeNull();
        expect(fromZonedParts("2026-13-01", "10:00", "UTC")).toBeNull();
        expect(fromZonedParts("2026-09-12", "25:00", "UTC")).toBeNull();
    });

    it("rejects a date that does not exist instead of rolling it over", () => {
        expect(fromZonedParts("2026-02-31", "10:00", "UTC")).toBeNull();
    });
});
