/**
 * Rebalance solver — design doc § 6, the headline feature (week 7).
 *
 * Given current burdens, solve for shared-expense weights that move the group
 * toward a target spread. The app never imposes a fairness rule: this produces
 * a preview the group chooses to apply. (PRODUCT.md principle 2.)
 *
 * The control is a single 0..1 dial:
 *   0 = split evenly, ignore travel cost entirely
 *   1 = equal burden, everyone lands on the group average
 * Values between interpolate linearly, which is what makes the slider feel
 * continuous and predictable as it is dragged.
 *
 * Pure functions, no I/O. Tested in __tests__/rebalance.test.ts.
 */

import {
    computeBurden,
    splitCents,
    type BurdenResult,
    type ExpenseInput,
    type MemberCostInput,
} from "./burden";

export interface RebalancePreview {
    /** Dial position this preview was computed at, 0..1. */
    amount: number;
    /** New weights to write, keyed by expenseId then userId. */
    weights: Record<string, Record<string, number>>;
    /** The burden that results from applying those weights. */
    result: BurdenResult;
    /** Per-member change against the even split, in cents. Negative = pays less. */
    deltas: Record<string, number>;
}

/**
 * Compute the target shared-cost contribution for each member at dial `amount`.
 *
 * At amount = 1 we want total burden equal for everyone:
 *   target_shared_i = average_total - travel_i - lodging_i
 * Negative targets are clamped to zero — the model has no mechanism for one
 * member to be paid by the group, and the design doc does not ask for one.
 * Clamping means perfect equality is not always reachable; the preview reports
 * the spread it actually achieves rather than the spread it aimed for.
 */
function targetSharedCents(
    members: MemberCostInput[],
    expenses: ExpenseInput[],
    amount: number,
): Record<string, number> {
    const even = computeBurden(members, expenses);
    const evenShared: Record<string, number> = {};
    for (const r of even.rows) evenShared[r.memberId] = r.sharedCents;

    const sharedTotal = expenses.reduce((s, e) => s + e.amountCents, 0);
    const personalTotal = members.reduce(
        (s, m) => s + m.travelCents + m.lodgingCents,
        0,
    );
    const averageTotal =
        members.length > 0 ? (sharedTotal + personalTotal) / members.length : 0;

    const raw: Record<string, number> = {};
    let rawSum = 0;
    for (const m of members) {
        const equalized = Math.max(0, averageTotal - m.travelCents - m.lodgingCents);
        const blended = evenShared[m.memberId] * (1 - amount) + equalized * amount;
        raw[m.memberId] = blended;
        rawSum += blended;
    }

    // Renormalize so the targets still add up to the money that actually
    // exists. Clamping above can push the sum off; without this the weights
    // would encode a total the group never spent.
    const scale = rawSum > 0 ? sharedTotal / rawSum : 0;
    const out: Record<string, number> = {};
    for (const m of members) out[m.memberId] = raw[m.memberId] * scale;
    return out;
}

/** Fitting stops once every member is within half a cent of their target. */
const FIT_TOLERANCE_CENTS = 0.5;
const FIT_MAX_ROUNDS = 500;
/** A weight never reaches zero: zero-and-present would read as excluded. */
const MIN_WEIGHT = 1e-6;

/**
 * Produce the weights and the resulting burden for a dial position.
 *
 * The weights are fitted by iterative proportional fitting, starting from the
 * weights already stored. Each round computes every member's shared total
 * under the current weights and scales that member's weight on every expense
 * they are in by target / actual. Every expense's own total is untouched by
 * construction (shares are always that expense's amount split by its
 * weights), so rounds only move cost between people.
 *
 * This replaced a one-shot formula that gave each member a single fraction —
 * their target over the sum of every expense they were in — and used it as
 * their weight everywhere. That only reproduced an even split when everyone
 * was in the same expenses: on a trip where one member skipped the Airbnb and
 * two others shared an Uber, dial 0 ("split evenly") moved about $10 onto
 * each of the Uber pair. Fitting from the stored weights has no such case:
 * at dial 0 every target already equals the current share, so nothing moves,
 * and dial 0 short-circuits to the stored weights anyway.
 *
 * Exclusions are preserved: a member absent from an expense has no weight to
 * scale, so they stay absent (not zero-and-present).
 */
export function previewRebalance(
    members: MemberCostInput[],
    expenses: ExpenseInput[],
    amount: number,
): RebalancePreview {
    const dial = Math.min(1, Math.max(0, amount));

    const even = computeBurden(members, expenses);
    const evenShared: Record<string, number> = {};
    for (const r of even.rows) evenShared[r.memberId] = r.sharedCents;

    const weights =
        dial === 0
            ? storedWeights(expenses)
            : fitWeights(expenses, targetSharedCents(members, expenses, dial));

    // Apply the weights and measure what actually came out.
    const applied: ExpenseInput[] = expenses.map((e) => ({
        ...e,
        shares: e.shares.map((s) => ({
            userId: s.userId,
            weight: weights[e.id][s.userId] ?? s.weight,
        })),
    }));

    const result = computeBurden(members, applied);

    const deltas: Record<string, number> = {};
    for (const r of result.rows) {
        deltas[r.memberId] = r.sharedCents - (evenShared[r.memberId] ?? 0);
    }

    return { amount: dial, weights, result, deltas };
}

/** The weights as stored, in the preview's shape. */
function storedWeights(expenses: ExpenseInput[]): Record<string, Record<string, number>> {
    const out: Record<string, Record<string, number>> = {};
    for (const e of expenses) {
        out[e.id] = {};
        for (const s of e.shares) out[e.id][s.userId] = s.weight;
    }
    return out;
}

/**
 * Fit per-expense weights so each member's shared total approaches `targets`.
 *
 * Works in fractional cents; `computeBurden` then splits each expense with
 * `splitCents`, so the rounded result still sums exactly to every expense.
 * When the targets cannot all be met — a member who is only in one small
 * expense cannot absorb more than its amount — fitting settles on the closest
 * reachable split rather than failing, and the preview reports the spread it
 * actually achieved.
 */
function fitWeights(
    expenses: ExpenseInput[],
    targets: Record<string, number>,
): Record<string, Record<string, number>> {
    const w = storedWeights(expenses);

    for (let round = 0; round < FIT_MAX_ROUNDS; round++) {
        const actual: Record<string, number> = {};
        for (const e of expenses) {
            const sum = e.shares.reduce((s, x) => s + w[e.id][x.userId], 0);
            if (sum <= 0) continue;
            for (const s of e.shares) {
                actual[s.userId] = (actual[s.userId] ?? 0) + (e.amountCents * w[e.id][s.userId]) / sum;
            }
        }

        let worst = 0;
        const factor: Record<string, number> = {};
        for (const [id, got] of Object.entries(actual)) {
            const want = targets[id] ?? 0;
            worst = Math.max(worst, Math.abs(want - got));
            factor[id] = got > 0 ? want / got : 1;
        }
        if (worst <= FIT_TOLERANCE_CENTS) break;

        for (const e of expenses) {
            for (const s of e.shares) {
                w[e.id][s.userId] = Math.max(w[e.id][s.userId] * factor[s.userId], MIN_WEIGHT);
            }
        }
    }

    // Weights are relative within an expense; rescale each expense so its
    // weights average 1. Same shares, but stored values a person can read.
    for (const e of expenses) {
        const sum = e.shares.reduce((s, x) => s + w[e.id][x.userId], 0);
        if (sum <= 0) continue;
        for (const s of e.shares) w[e.id][s.userId] = (w[e.id][s.userId] * e.shares.length) / sum;
    }

    return w;
}

/**
 * Convenience for the three labelled stops the mockup renders
 * (see mockups/assets/quorum.js, `rebalance.steps`).
 */
export function rebalanceSteps(
    members: MemberCostInput[],
    expenses: ExpenseInput[],
): RebalancePreview[] {
    return [0, 0.5, 1].map((a) => previewRebalance(members, expenses, a));
}

/** Re-exported so callers never hand-roll a split. */
export { splitCents };
