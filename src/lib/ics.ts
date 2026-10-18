/**
 * iCalendar (`.ics`) generation — phase 5. PURE, no I/O, no db.
 *
 * Replaces the balance screen's disabled Export button and its week-9
 * screen-reader note. A route handler generating an `.ics` download needs no
 * Google OAuth, so the blank `GOOGLE_CLIENT_ID` does not block it (PLAN.md
 * decision 2: degraded-first, nothing waits on a purchase).
 *
 * WHY HAND-ROLLED AND NOT A LIBRARY. RFC 5545 is large, but the subset a trip
 * needs is small and fully specified: VEVENT, UTC timestamps, folded lines,
 * escaped text. A dependency would be more code to audit than the forty lines
 * below, and the escaping rules are the only part that can silently corrupt a
 * file — which is exactly the part worth having tests for.
 *
 * Invariant 2: every timestamp is emitted as UTC with a trailing `Z`, which is
 * the one format RFC 5545 defines unambiguously. The calendar app converts to
 * the reader's own zone, which is correct — unlike the rest of the app, an
 * `.ics` file is read outside the trip's context.
 */

/** One event in the exported calendar. */
export interface IcsEvent {
    /** Stable across exports, so re-importing updates rather than duplicates. */
    uid: string;
    /** Start instant. Required. */
    start: Date;
    /** End instant. Omitted for an all-day-ish point event. */
    end?: Date | null;
    summary: string;
    description?: string | null;
    location?: string | null;
}

/**
 * Escape a text value per RFC 5545 § 3.3.11.
 *
 * Backslash first, or escaping the others would double-escape their own
 * backslashes. Newlines become the literal two characters `\n`, which is how
 * the format carries a line break inside a value — an actual newline would
 * end the property.
 */
export function escapeIcsText(value: string): string {
    return value
        .replace(/\\/g, "\\\\")
        .replace(/;/g, "\\;")
        .replace(/,/g, "\\,")
        .replace(/\r?\n/g, "\\n");
}

/**
 * Format an instant as an RFC 5545 UTC date-time: `20261025T140000Z`.
 *
 * Built from the Date's UTC getters rather than by slicing `toISOString()`,
 * because the format has no separators and the slicing version is one
 * off-by-one away from emitting a date nobody notices is wrong.
 */
export function icsDateTime(instant: Date): string {
    const p = (n: number, width = 2) => String(n).padStart(width, "0");

    return (
        `${p(instant.getUTCFullYear(), 4)}${p(instant.getUTCMonth() + 1)}${p(instant.getUTCDate())}` +
        `T${p(instant.getUTCHours())}${p(instant.getUTCMinutes())}${p(instant.getUTCSeconds())}Z`
    );
}

/**
 * Fold a content line to 75 octets, per RFC 5545 § 3.1.
 *
 * Continuation lines begin with a single space. Measured in UTF-8 *bytes*, not
 * characters: a line of 75 emoji is 300 octets, and a strict parser rejects
 * it. Multi-byte characters are never split across a fold, because splitting
 * one produces invalid UTF-8.
 */
export function foldIcsLine(line: string): string {
    const encoder = new TextEncoder();
    if (encoder.encode(line).length <= 75) return line;

    const out: string[] = [];
    let current = "";
    let currentBytes = 0;
    // The first line gets 75 octets; continuations lose one to the leading
    // space, so they get 74.
    let budget = 75;

    for (const char of line) {
        const size = encoder.encode(char).length;

        if (currentBytes + size > budget) {
            out.push(current);
            current = char;
            currentBytes = size;
            budget = 74;
        } else {
            current += char;
            currentBytes += size;
        }
    }

    if (current) out.push(current);

    return out.join("\r\n ");
}

/**
 * Build a complete `.ics` document.
 *
 * CRLF line endings throughout — RFC 5545 § 3.1 requires them, and some
 * calendar clients genuinely reject LF-only files.
 */
export function buildIcs(args: {
    /** Shown as the calendar's name in clients that honour it. */
    calendarName: string;
    events: IcsEvent[];
    /** The `DTSTAMP` on every event. Explicit so output is reproducible. */
    now?: Date;
}): string {
    const stamp = icsDateTime(args.now ?? new Date());

    const lines: string[] = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        // Required, and identifies what wrote the file.
        "PRODID:-//Quorum//Trip Export//EN",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        `X-WR-CALNAME:${escapeIcsText(args.calendarName)}`,
    ];

    for (const event of args.events) {
        lines.push(
            "BEGIN:VEVENT",
            `UID:${event.uid}`,
            `DTSTAMP:${stamp}`,
            `DTSTART:${icsDateTime(event.start)}`,
        );

        // An event with no end is a point in time. DTEND is optional, and
        // omitting it is better than inventing a duration the data does not
        // state — a one-hour default would be a claim nobody made.
        if (event.end) {
            lines.push(`DTEND:${icsDateTime(event.end)}`);
        }

        lines.push(`SUMMARY:${escapeIcsText(event.summary)}`);

        if (event.description) {
            lines.push(`DESCRIPTION:${escapeIcsText(event.description)}`);
        }
        if (event.location) {
            lines.push(`LOCATION:${escapeIcsText(event.location)}`);
        }

        lines.push("END:VEVENT");
    }

    lines.push("END:VCALENDAR");

    return lines.map(foldIcsLine).join("\r\n") + "\r\n";
}

/**
 * A filename-safe slug for the download.
 *
 * Used in `Content-Disposition`, so it must not contain a quote, a semicolon
 * or a path separator — any of which would let a trip name break the header
 * or suggest a path.
 */
export function icsFilename(tripName: string): string {
    const slug =
        tripName
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "")
            .slice(0, 60) || "trip";

    return `${slug}.ics`;
}
