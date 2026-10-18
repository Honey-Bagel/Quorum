import { describe, expect, it } from "vitest";
import {
    buildIcs,
    escapeIcsText,
    foldIcsLine,
    icsDateTime,
    icsFilename,
} from "../ics";

/* --- Escaping ------------------------------------------------------------ */

describe("escapeIcsText", () => {
    it("escapes the four characters RFC 5545 reserves", () => {
        expect(escapeIcsText("a;b")).toBe("a\\;b");
        expect(escapeIcsText("a,b")).toBe("a\\,b");
        expect(escapeIcsText("a\\b")).toBe("a\\\\b");
        expect(escapeIcsText("a\nb")).toBe("a\\nb");
    });

    it("escapes the backslash before the others, not after", () => {
        // Escaping ";" first and "\" second would turn "a;b" into "a\\;b" —
        // a literal backslash followed by an unescaped semicolon, which ends
        // the property value early.
        expect(escapeIcsText("a\\;b")).toBe("a\\\\\\;b");
    });

    it("turns a real newline into the two-character escape", () => {
        // An actual newline inside a value would terminate the property.
        const out = escapeIcsText("line one\nline two");
        expect(out).not.toContain("\n");
        expect(out).toBe("line one\\nline two");
    });

    it("handles CRLF as one break, not two", () => {
        expect(escapeIcsText("a\r\nb")).toBe("a\\nb");
    });

    it("leaves ordinary text alone", () => {
        expect(escapeIcsText("Dinner at Nodoguro")).toBe("Dinner at Nodoguro");
    });
});

/* --- Timestamps ---------------------------------------------------------- */

describe("icsDateTime", () => {
    it("emits a UTC date-time with no separators", () => {
        expect(icsDateTime(new Date("2026-10-25T14:00:00Z"))).toBe("20261025T140000Z");
    });

    it("zero-pads every component", () => {
        expect(icsDateTime(new Date("2026-01-02T03:04:05Z"))).toBe("20260102T030405Z");
    });

    it("is always UTC regardless of the host zone", () => {
        // Built from the UTC getters, so the machine running the export cannot
        // shift the output.
        const instant = new Date("2026-10-25T06:30:00Z");
        expect(icsDateTime(instant)).toBe("20261025T063000Z");
        expect(icsDateTime(instant)).toMatch(/Z$/);
    });

    it("handles a four-digit year boundary", () => {
        expect(icsDateTime(new Date("2026-12-31T23:59:59Z"))).toBe("20261231T235959Z");
    });
});

/* --- Line folding -------------------------------------------------------- */

describe("foldIcsLine", () => {
    const bytes = (s: string) => new TextEncoder().encode(s).length;

    it("leaves a short line alone", () => {
        expect(foldIcsLine("SUMMARY:Dinner")).toBe("SUMMARY:Dinner");
    });

    it("folds a long line with a leading space on continuations", () => {
        const long = `SUMMARY:${"a".repeat(200)}`;
        const folded = foldIcsLine(long);

        expect(folded).toContain("\r\n ");
        for (const segment of folded.split("\r\n")) {
            // Continuations carry a leading space that counts toward the 75.
            expect(bytes(segment)).toBeLessThanOrEqual(75);
        }
    });

    it("measures octets, not characters", () => {
        // 40 four-byte emoji is 160 octets but only 40 characters. A
        // character-counting implementation would emit an over-long line.
        const long = `SUMMARY:${"😀".repeat(40)}`;
        const folded = foldIcsLine(long);

        for (const segment of folded.split("\r\n")) {
            expect(bytes(segment)).toBeLessThanOrEqual(75);
        }
    });

    it("never splits a multi-byte character across a fold", () => {
        // Splitting one would produce invalid UTF-8. Re-joining must give
        // back exactly the original.
        const long = `SUMMARY:${"é".repeat(90)}`;
        const rejoined = foldIcsLine(long).split("\r\n ").join("");

        expect(rejoined).toBe(long);
        expect(rejoined).not.toContain("�");
    });

    it("round-trips a folded line back to the original", () => {
        const long = `DESCRIPTION:${"Portland trip detail. ".repeat(20)}`;
        expect(foldIcsLine(long).split("\r\n ").join("")).toBe(long);
    });
});

/* --- Whole documents ----------------------------------------------------- */

describe("buildIcs", () => {
    const now = new Date("2026-10-20T00:00:00Z");

    const doc = buildIcs({
        calendarName: "Kumoricon · Portland",
        now,
        events: [
            {
                uid: "window-abc",
                start: new Date("2026-10-25T14:00:00Z"),
                end: new Date("2026-10-27T11:00:00Z"),
                summary: "Everyone is here",
                description: "The full-group overlap window.",
                location: "Portland, Oregon",
            },
            {
                uid: "seg-def",
                start: new Date("2026-10-25T13:40:00Z"),
                summary: "Arrive PDX",
            },
        ],
    });

    it("opens and closes the calendar", () => {
        expect(doc.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
        expect(doc.trimEnd().endsWith("END:VCALENDAR")).toBe(true);
    });

    it("declares the required properties", () => {
        expect(doc).toContain("VERSION:2.0");
        expect(doc).toContain("PRODID:-//Quorum//Trip Export//EN");
    });

    it("uses CRLF throughout, which some clients require", () => {
        expect(doc).toContain("\r\n");
        // No bare LF anywhere: every \n must be preceded by \r.
        expect(/[^\r]\n/.test(doc)).toBe(false);
    });

    it("writes one VEVENT per event, balanced", () => {
        const begins = doc.match(/BEGIN:VEVENT/g) ?? [];
        const ends = doc.match(/END:VEVENT/g) ?? [];

        expect(begins).toHaveLength(2);
        expect(ends).toHaveLength(2);
    });

    it("omits DTEND for an event with no end rather than inventing one", () => {
        // A one-hour default would be a claim the data does not make.
        const dtends = doc.match(/DTEND:/g) ?? [];
        expect(dtends).toHaveLength(1);
    });

    it("stamps every event with the supplied now, so output is reproducible", () => {
        const stamps = doc.match(/DTSTAMP:20261020T000000Z/g) ?? [];
        expect(stamps).toHaveLength(2);
    });

    it("escapes a calendar name containing a reserved character", () => {
        const out = buildIcs({
            calendarName: "Trip; with, punctuation",
            now,
            events: [],
        });

        expect(out).toContain("X-WR-CALNAME:Trip\\; with\\, punctuation");
    });

    it("escapes a summary containing a comma", () => {
        const out = buildIcs({
            calendarName: "T",
            now,
            events: [
                {
                    uid: "u",
                    start: now,
                    summary: "Dinner, then karaoke",
                },
            ],
        });

        expect(out).toContain("SUMMARY:Dinner\\, then karaoke");
    });

    it("produces a valid empty calendar", () => {
        const out = buildIcs({ calendarName: "Empty", now, events: [] });

        expect(out).toContain("BEGIN:VCALENDAR");
        expect(out).toContain("END:VCALENDAR");
        expect(out).not.toContain("BEGIN:VEVENT");
    });

    it("keeps UIDs stable so re-importing updates rather than duplicates", () => {
        const again = buildIcs({
            calendarName: "Kumoricon · Portland",
            now,
            events: [
                {
                    uid: "window-abc",
                    start: new Date("2026-10-25T14:00:00Z"),
                    end: new Date("2026-10-27T11:00:00Z"),
                    summary: "Everyone is here",
                    description: "The full-group overlap window.",
                    location: "Portland, Oregon",
                },
            ],
        });

        expect(again).toContain("UID:window-abc");
    });
});

/* --- Filenames ----------------------------------------------------------- */

describe("icsFilename", () => {
    it("slugifies the trip name", () => {
        expect(icsFilename("Kumoricon Portland")).toBe("kumoricon-portland.ics");
    });

    it("strips characters that would break a Content-Disposition header", () => {
        // A quote, a semicolon or a slash would let a trip name break the
        // header or suggest a path.
        const name = icsFilename('Trip "x"; rm -rf /; ../etc');

        expect(name).not.toMatch(/[";/\\]/);
        expect(name.endsWith(".ics")).toBe(true);
    });

    it("collapses runs of separators and trims them", () => {
        expect(icsFilename("  Trip   ---  Name  ")).toBe("trip-name.ics");
    });

    it("falls back when the name has no usable characters", () => {
        expect(icsFilename("···")).toBe("trip.ics");
        expect(icsFilename("")).toBe("trip.ics");
    });

    it("caps the length", () => {
        const name = icsFilename("x".repeat(200));
        expect(name.length).toBeLessThanOrEqual(64);
    });
});
