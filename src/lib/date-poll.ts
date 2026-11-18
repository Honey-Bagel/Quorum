/**
 * Date poll logic, pure.
 *
 * Which dates should the trip be on? Members propose calendar date ranges and
 * vote yes / maybe / no on each. Everything that decides something lives here
 * with no I/O so it can be tested and shipped to the browser: the scoring that
 * picks the leading option, the validation of a proposed range, and the rule
 * for when the poll counts as locked.
 *
 * Dates are calendar dates ("2026-10-24"), never instants. They are compared as
 * strings (ISO dates sort chronologically) and stepped through UTC arithmetic,
 * so no timezone can shift a day.
 */

export type PollVote = "yes" | "maybe" | "no";

export const POLL_VOTES: readonly PollVote[] = ["yes", "maybe", "no"];

/** Most options one trip can carry; past this a poll stops being a decision. */
export const MAX_POLL_OPTIONS = 12;

/** Longest range, in days inclusive. A month is a long trip; more is a typo. */
export const MAX_RANGE_DAYS = 31;

export function isPollVote(value: unknown): value is PollVote {
    return value === "yes" || value === "maybe" || value === "no";
}

/* --- Dates --------------------------------------------------------------- */

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Epoch day number of a "yyyy-MM-dd" string, or null when it is not a real date. */
function dayNumber(date: string): number | null {
    const m = DATE.exec(date);
    if (!m) return null;
    const [, y, mo, d] = m.map(Number);
    const ms = Date.UTC(y, mo - 1, d);
    const back = new Date(ms);
    // Reject roll-over such as 31 February.
    if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) {
        return null;
    }
    return ms / 86_400_000;
}

/** Days covered by a range, inclusive: one day for a same-day range. Null when invalid. */
export function rangeDays(start: string, end: string): number | null {
    const a = dayNumber(start);
    const b = dayNumber(end);
    if (a === null || b === null) return null;
    return b - a + 1;
}

/**
 * Validate a proposed range. Returns an error sentence, or null when it is fine.
 *
 * `existing` is the trip's current options, for the duplicate and capacity
 * checks.
 */
export function validateRange(
    start: string,
    end: string,
    existing: { startDate: string; endDate: string }[],
): string | null {
    const days = rangeDays(start, end);
    if (dayNumber(start) === null || dayNumber(end) === null) {
        return "Pick a start and an end date.";
    }
    if (days === null || days < 1) return "The end date has to be on or after the start date.";
    if (days > MAX_RANGE_DAYS) {
        return `A range can cover at most ${MAX_RANGE_DAYS} days.`;
    }
    if (existing.length >= MAX_POLL_OPTIONS) {
        return `A poll can hold at most ${MAX_POLL_OPTIONS} options. Remove one first.`;
    }
    if (existing.some((o) => o.startDate === start && o.endDate === end)) {
        return "That range is already in the poll.";
    }
    return null;
}

/* --- Scoring ------------------------------------------------------------- */

export interface OptionCounts {
    optionId: string;
    startDate: string;
    endDate: string;
    yes: number;
    maybe: number;
    no: number;
}

/** yes = 1, maybe = 0.5, no = 0. Kept as one function so the UI and the pick agree. */
export function scoreOf(c: Pick<OptionCounts, "yes" | "maybe">): number {
    return c.yes + c.maybe * 0.5;
}

/**
 * Options ordered best first: higher score, then more yes votes, then fewer no
 * votes, then the earlier start (then earlier end, then id, so the order is
 * total and never depends on input order).
 */
export function rankOptions<T extends OptionCounts>(options: T[]): T[] {
    return options.slice().sort((a, b) => {
        return (
            scoreOf(b) - scoreOf(a) ||
            b.yes - a.yes ||
            a.no - b.no ||
            a.startDate.localeCompare(b.startDate) ||
            a.endDate.localeCompare(b.endDate) ||
            a.optionId.localeCompare(b.optionId)
        );
    });
}

/**
 * The option to label "Most available", or null.
 *
 * Null when nobody has voted yes or maybe on anything: with no availability
 * there is nothing to lead, and naming an option on zero votes would be
 * the app inventing a result.
 */
export function leadingOptionId(options: OptionCounts[]): string | null {
    const [best] = rankOptions(options);
    if (!best || scoreOf(best) <= 0) return null;
    return best.optionId;
}

/* --- Locked state -------------------------------------------------------- */

/**
 * The option the trip's dates currently match, or null.
 *
 * Locking writes `trips.startDate/endDate` and nothing else, so "locked" is
 * derived: the trip's dates equal one option's range. Dates set some other way
 * that match no option leave the poll open.
 */
export function lockedOptionId(
    trip: { startDate: string | null; endDate: string | null },
    options: { optionId: string; startDate: string; endDate: string }[],
): string | null {
    if (!trip.startDate || !trip.endDate) return null;
    return (
        options.find((o) => o.startDate === trip.startDate && o.endDate === trip.endDate)
            ?.optionId ?? null
    );
}

/* --- Tally --------------------------------------------------------------- */

export interface Voter {
    userId: string;
    displayName: string;
}

export interface OptionTally {
    yes: Voter[];
    maybe: Voter[];
    no: Voter[];
    notVoted: Voter[];
}

/** Sort the roster into the four buckets for one option. Roster order is kept. */
export function tallyOption(
    roster: Voter[],
    votes: { userId: string; vote: PollVote }[],
): OptionTally {
    const byUser = new Map(votes.map((v) => [v.userId, v.vote]));
    const out: OptionTally = { yes: [], maybe: [], no: [], notVoted: [] };
    for (const person of roster) {
        const vote = byUser.get(person.userId);
        if (vote) out[vote].push(person);
        else out.notVoted.push(person);
    }
    return out;
}
