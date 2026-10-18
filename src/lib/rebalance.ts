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

/** Sum of every shared expense a member is included in, regardless of weight. */
function sharedPoolFor(memberId: string, expenses: ExpenseInput[]): number {
    let pool = 0;
    for (const e of expenses) {
        if (e.shares.some((s) => s.userId === memberId)) pool += e.amountCents;
    }
    return pool;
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

/**
 * Produce the weights and the resulting burden for a dial position.
 *
 * Weights are assigned per expense in proportion to how much of that member's
 * target contribution remains, which keeps a member excluded from an expense
 * excluded from it (their weight stays absent, not zero-and-present).
 */
export function previewRebalance(
    members: MemberCostInput[],
    expenses: ExpenseInput[],
    amount: number,
): RebalancePreview {
    const dial = Math.min(1, Math.max(0, amount));
    const targets = targetSharedCents(members, expenses, dial);

    const even = computeBurden(members, expenses);
    const evenShared: Record<string, number> = {};
    for (const r of even.rows) evenShared[r.memberId] = r.sharedCents;

    const weights: Record<string, Record<string, number>> = {};

    for (const e of expenses) {
        const perExpense: Record<string, number> = {};
        for (const s of e.shares) {
            const pool = sharedPoolFor(s.userId, expenses);
            // Fraction of this member's total shared exposure they should carry.
            // Weight is relative within the expense, so the scale is arbitrary;
            // using the target fraction keeps every expense consistent.
            const fraction = pool > 0 ? targets[s.userId] / pool : 0;
            // Guard against a zero row: an all-zero expense falls back to even.
            perExpense[s.userId] = Math.max(fraction, 0.0001);
        }
        weights[e.id] = perExpense;
    }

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
