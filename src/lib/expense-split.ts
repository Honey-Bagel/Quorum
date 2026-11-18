/**
 * Expense split weights — the pure rules behind the split editor and the
 * expense save action.
 *
 * Invariant 3: nothing here computes a share. A share is always
 * `splitCents(amount, weights)` in `burden.ts`; this module only decides which
 * weights get written to `expense_shares.weight`, and checks they are sane.
 *
 * Two jobs:
 *   1. `mergeShareWeights` — editing an expense's description must not undo
 *      the split the group agreed. Members who stay on the expense keep their
 *      stored weight; members newly added start at 1 (or whatever the split
 *      editor sent for them).
 *   2. Exact amounts — "Maya pays $40, Sam pays $60" is stored as weights
 *      equal to those minor amounts. Because they sum to the total,
 *      `splitCents` reproduces them exactly, so there is still only one place
 *      a share comes from.
 *
 * Pure, no I/O — safe for a client component to import.
 */

import { splitCents } from "./burden";

export interface ShareWeight {
    userId: string;
    weight: number;
}

/** The stepper's bounds and increment. Exact-amount weights are not bound by these. */
export const WEIGHT_STEP = 0.5;
export const WEIGHT_MIN = 0.5;
export const WEIGHT_MAX = 10;

/** Weights above this are treated as exact amounts, not relative weights. */
export const RELATIVE_WEIGHT_CEILING = 100;

/**
 * The weights to write for a saved expense.
 *
 * `requested` is the complete set of members the form put on the expense.
 * `existing` is what is stored now. `explicit` is anything the split editor
 * sent — it wins over both.
 */
export function mergeShareWeights(
    existing: ShareWeight[],
    requested: string[],
    explicit: Record<string, number> = {},
): ShareWeight[] {
    const stored = new Map(existing.map((s) => [s.userId, s.weight]));
    const seen = new Set<string>();
    const out: ShareWeight[] = [];

    for (const userId of requested) {
        if (seen.has(userId)) continue;
        seen.add(userId);

        const fromEditor = explicit[userId];
        const kept = stored.get(userId);
        const weight =
            typeof fromEditor === "number" && isValidWeight(fromEditor)
                ? fromEditor
                : typeof kept === "number" && isValidWeight(kept)
                  ? kept
                  : 1;

        out.push({ userId, weight });
    }

    return out;
}

/** True for a weight `splitCents` can use as given: finite and above zero. */
export function isValidWeight(weight: number): boolean {
    return typeof weight === "number" && Number.isFinite(weight) && weight > 0;
}

/**
 * Parse the split editor's hidden field: a JSON object of userId -> weight.
 *
 * Returns `null` for an empty field (the form sent no explicit weights),
 * `"invalid"` for anything malformed, a non-finite or non-positive weight, or
 * an id that is not on the roster. Never coerces: a typo in a weight must be
 * an error, not a silently even split.
 */
export function parseWeightsField(
    raw: string,
    rosterIds: Set<string>,
): Record<string, number> | null | "invalid" {
    const trimmed = raw.trim();
    if (!trimmed) return null;

    let parsed: unknown;
    try {
        parsed = JSON.parse(trimmed);
    } catch {
        return "invalid";
    }

    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return "invalid";

    const out: Record<string, number> = {};
    for (const [userId, value] of Object.entries(parsed as Record<string, unknown>)) {
        if (!rosterIds.has(userId)) return "invalid";
        if (typeof value !== "number" || !isValidWeight(value)) return "invalid";
        // Bounded so a crafted post cannot store a weight that overflows the
        // real column or rounds a whole share away.
        if (value > Number.MAX_SAFE_INTEGER) return "invalid";
        out[userId] = value;
    }

    return out;
}

/* --- Exact amounts ------------------------------------------------------- */

export type ExactAmountsCheck =
    | { ok: true; weights: ShareWeight[] }
    | { ok: false; reason: "empty" | "nonpositive" | "mismatch" | "unrepresentable"; differenceMinor: number };

/**
 * Turn typed exact amounts into weights that `splitCents` reproduces exactly.
 *
 * The amounts must each be a positive whole number of minor units and must
 * sum to the expense total. They are reduced by their greatest common divisor
 * first (40.00/60.00 becomes 2/3), which keeps stored values small, and then
 * checked against single-precision rounding: `expense_shares.weight` is a
 * Postgres `real`, and a weight that does not survive that round trip would
 * reproduce a different split from the one typed. Such an amount is refused
 * rather than stored approximately.
 */
export function exactAmountsToWeights(
    totalMinor: number,
    amounts: { userId: string; minor: number }[],
): ExactAmountsCheck {
    if (amounts.length === 0) return { ok: false, reason: "empty", differenceMinor: totalMinor };

    let sum = 0;
    for (const a of amounts) {
        if (!Number.isSafeInteger(a.minor) || a.minor <= 0) {
            return { ok: false, reason: "nonpositive", differenceMinor: 0 };
        }
        sum += a.minor;
    }

    if (sum !== totalMinor) {
        return { ok: false, reason: "mismatch", differenceMinor: totalMinor - sum };
    }

    const divisor = amounts.reduce((g, a) => gcd(g, a.minor), 0);
    const weights = amounts.map((a) => ({
        userId: a.userId,
        weight: Math.fround(a.minor / divisor),
    }));

    const reproduced = splitCents(totalMinor, weights);
    for (const a of amounts) {
        if (reproduced[a.userId] !== a.minor) {
            return { ok: false, reason: "unrepresentable", differenceMinor: 0 };
        }
    }

    return { ok: true, weights };
}

function gcd(a: number, b: number): number {
    let x = Math.abs(a);
    let y = Math.abs(b);
    while (y) [x, y] = [y, x % y];
    return x;
}

/**
 * Whether stored weights read as exact amounts rather than relative weights.
 *
 * The stepper runs 0.5–10 and the rebalance solver writes weights averaging 1,
 * so anything far above that was typed as an amount. The split editor opens in
 * the matching mode so it never shows "4000.0" on a stepper.
 */
export function looksLikeExactAmounts(weights: ShareWeight[]): boolean {
    return weights.some((w) => w.weight > RELATIVE_WEIGHT_CEILING);
}

/** One stepper press, clamped to the stepper's bounds and snapped to the step. */
export function stepWeight(weight: number, direction: 1 | -1): number {
    const base = isValidWeight(weight) ? weight : 1;
    const snapped = Math.round(base / WEIGHT_STEP) * WEIGHT_STEP;
    // From an off-grid value (a rebalanced 0.83), the first press lands on the
    // nearest step in the pressed direction rather than skipping past it.
    const next =
        direction > 0
            ? snapped > base + 1e-9
                ? snapped
                : snapped + WEIGHT_STEP
            : snapped < base - 1e-9
              ? snapped
              : snapped - WEIGHT_STEP;
    return Math.min(WEIGHT_MAX, Math.max(WEIGHT_MIN, next));
}

/** "1", "1.5", "0.83" — a weight as the stepper prints it. */
export function formatWeight(weight: number): string {
    return String(Math.round(weight * 100) / 100);
}
