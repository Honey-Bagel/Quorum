/**
 * Formatting helpers.
 *
 * Two rules from DESIGN.md that this file exists to enforce:
 *   1. Money is stored in cents and only ever becomes a string here.
 *   2. Instants are stored in UTC and converted at render, using a real
 *      timezone library. Never hand-roll an offset. (Design doc § 11.)
 */

import { TZDate } from "@date-fns/tz";
import { format } from "date-fns";
import { minorUnitDigits } from "./money";

/* --- Money --------------------------------------------------------------- */

/**
 * 61200 -> "$612.00". Set `compact` for "$612" when the cents are zero.
 *
 * `cents` means minor units of `currency` (the trip's base currency — see
 * `trips.currency`). For JPY that is whole yen, for KWD thousandths: the
 * scale comes from `minorUnitDigits`, never an assumed 100.
 */
export function money(
    cents: number,
    opts: { compact?: boolean; sign?: boolean; currency?: string } = {},
) {
    const { compact = false, sign = false, currency = "USD" } = opts;
    const digits = minorUnitDigits(currency);
    const scale = 10 ** digits;
    const value = Math.abs(cents) / scale;
    const hasCents = Math.abs(cents) % scale !== 0;

    const body = value.toLocaleString("en-US", {
        style: "currency",
        currency,
        minimumFractionDigits: compact && !hasCents ? 0 : digits,
        maximumFractionDigits: compact && !hasCents ? 0 : digits,
    });

    if (sign && cents > 0) return `+${body}`;
    if (cents < 0) return `−${body}`; // U+2212, not a hyphen
    return body;
}

/* --- Time ---------------------------------------------------------------- */

/**
 * Render a UTC instant in a specific IANA zone.
 *
 * `timezone` is always explicit — there is no "local time" default, because
 * in this app the reader's local time is almost never the relevant one. The
 * trip timeline renders in the destination zone; a member's own segments
 * render in their home zone.
 */
export function inZone(instant: Date | number, timezone: string, pattern: string) {
    const ms = instant instanceof Date ? instant.getTime() : instant;
    return format(new TZDate(ms, timezone), pattern);
}

/** "Thu 24 Oct, 11:40pm" */
export function dateTime(instant: Date | number, timezone: string) {
    return inZone(instant, timezone, "EEE d MMM, h:mmaaa");
}

/** "11:40pm" */
export function timeOnly(instant: Date | number, timezone: string) {
    return inZone(instant, timezone, "h:mmaaa");
}

/** "Thu 24 Oct" */
export function dayLabel(instant: Date | number, timezone: string) {
    return inZone(instant, timezone, "EEE d MMM");
}

/** The short zone name for a label, e.g. "PDT". */
export function zoneAbbrev(instant: Date | number, timezone: string) {
    return new Intl.DateTimeFormat("en-US", {
        timeZone: timezone,
        timeZoneName: "short",
    })
        .formatToParts(new Date(instant))
        .find((p) => p.type === "timeZoneName")?.value ?? "";
}

/**
 * The inverse of `inZone`: a wall-clock date and time *as read in `timezone`*
 * becomes the UTC instant to store.
 *
 * This is what a form gives us — the organizer types "12 Sep, 5:00pm" meaning
 * 5pm at the destination, not 5pm wherever the browser happens to be. Going
 * through TZDate keeps invariant 2 intact: the offset is looked up from the
 * zone's real rules, including DST, and never hand-computed.
 *
 * Returns null when the input is not a well-formed date/time.
 */
export function fromZonedParts(
    /** "2026-09-12" */
    date: string,
    /** "17:00", or "" for midnight. */
    time: string,
    timezone: string,
): Date | null {
    const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
    if (!d) return null;

    const t = /^(\d{2}):(\d{2})$/.exec(time || "00:00");
    if (!t) return null;

    const [, year, month, day] = d.map(Number);
    const [, hour, minute] = t.map(Number);

    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    if (hour > 23 || minute > 59) return null;

    // TZDate takes a 0-indexed month, like Date.
    const zoned = new TZDate(year, month - 1, day, hour, minute, 0, timezone);
    const instant = new Date(zoned.getTime());

    if (Number.isNaN(instant.getTime())) return null;

    // Reject dates that rolled over (e.g. 31 February became 3 March).
    if (inZone(instant, timezone, "yyyy-MM-dd") !== date) return null;

    return instant;
}

/**
 * Step a plain calendar date by whole days — "2026-10-31", 1 -> "2026-11-01".
 *
 * Calendar arithmetic, not instant arithmetic: adding 24 hours to an instant
 * lands on the wrong wall-clock time across a DST change, so this works on
 * the date alone (in UTC, where no day is 23 or 25 hours long) and the caller
 * anchors the result in a zone through `fromZonedParts`.
 *
 * Returns null when the input is not a well-formed date.
 */
export function addCalendarDays(date: string, days: number): string | null {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
    if (!m) return null;
    const [, year, month, day] = m.map(Number);
    const ms = Date.UTC(year, month - 1, day + days);
    if (Number.isNaN(ms)) return null;
    return format(new TZDate(ms, "UTC"), "yyyy-MM-dd");
}

/**
 * Format a plain calendar date — "2026-10-24" -> "Thu 24 Oct".
 *
 * A `date` column is a calendar date, not an instant: the 24th is the 24th
 * wherever it is read. It deliberately does not take a timezone, because
 * converting one would shift it a day for readers far enough east or west.
 * Use `dayLabel` for real instants; this for `trips.startDate` and friends.
 */
export function calendarDayLabel(date: string) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
    if (!m) return date;
    const [, year, month, day] = m.map(Number);
    // Constructed in UTC and read back in UTC: no zone shift either way.
    return format(new TZDate(Date.UTC(year, month - 1, day), "UTC"), "EEE d MMM");
}

/**
 * A chat timestamp: bare time inside today, with the date before that.
 *
 * The comp shows "7:42pm" on every bubble, which only reads correctly for
 * messages sent today — on a thread with yesterday's messages in it, two
 * bubbles an hour apart on different days would look a minute apart. Older
 * messages therefore carry their date.
 *
 * `now` is explicit, like `daysUntil` and `deadlineStatus`, so the clock is
 * read in a data function rather than during render (`react-hooks/purity`).
 */
export function relativeOrTime(
    instant: Date | number,
    timezone: string,
    now: Date | number = Date.now(),
) {
    const sameDay =
        inZone(instant, timezone, "yyyy-MM-dd") === inZone(now, timezone, "yyyy-MM-dd");

    return sameDay
        ? inZone(instant, timezone, "h:mmaaa")
        : inZone(instant, timezone, "EEE d MMM, h:mmaaa");
}

/* --- Durations ----------------------------------------------------------- */

/** 41 -> "41h". 41.5 -> "41h 30m". Used for the overlap window chip. */
export function duration(hours: number) {
    const whole = Math.floor(hours);
    const minutes = Math.round((hours - whole) * 60);
    if (minutes === 0) return `${whole}h`;
    return `${whole}h ${minutes}m`;
}

/** Whole days until an instant, floored at 0. Drives the deadline countdown. */
export function daysUntil(instant: Date | number, now: Date | number = Date.now()) {
    const ms = new Date(instant).getTime() - new Date(now).getTime();
    return Math.max(0, Math.ceil(ms / 86_400_000));
}

/**
 * Where a deadline stands relative to now: upcoming, today, or passed.
 *
 * `daysUntil` floors at 0, which was right for the countdown it was written
 * for but means a deadline that passed last month reads as "Today" forever.
 * Week 8 needs the three cases apart, because the decision deadline is
 * supposed to *resolve* — the card says what happened at it, not that it is
 * perpetually imminent.
 *
 * Takes `now` explicitly, like `daysUntil`, so the clock is read in a data
 * function and never during render (`react-hooks/purity`).
 */
export function deadlineStatus(
    instant: Date | number,
    now: Date | number = Date.now(),
): { state: "upcoming" | "today" | "passed"; days: number } {
    const ms = new Date(instant).getTime() - new Date(now).getTime();

    // Already gone. `days` counts elapsed days as a positive number, so the
    // card can say "passed 3 days ago" rather than a negative countdown. The
    // `|| 0` is not redundant: at ms === 0, `-ms / n` is -0, and -0 would
    // serialize into a prop and render as "-0 days".
    if (ms <= 0) return { state: "passed", days: Math.floor(-ms / 86_400_000) || 0 };

    const days = Math.ceil(ms / 86_400_000);
    // Inside the last 24 hours. Calling that "1 day left" overstates it by up
    // to a day, and the group's last day is the one where that matters most.
    if (days <= 1) return { state: "today", days: 0 };

    return { state: "upcoming", days };
}
