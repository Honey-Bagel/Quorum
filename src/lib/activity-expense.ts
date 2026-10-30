/**
 * Activity → expense — the pure half.
 *
 * A confirmed activity with a per-person cost is money the group is going to
 * spend, so it belongs on the expense list without someone re-typing it. The
 * rule is deliberately narrow, and it is what the activity card says:
 *
 *     confirmed  +  cost each  +  N going   →   one expense of cost × N,
 *                                               split between those N
 *
 * Anything short of all three means no expense: a proposal is not money yet,
 * and an activity nobody is going to divides among no one. The db half
 * (`syncActivityExpense` in `activities.ts`) re-derives the expense from this
 * every time one of the inputs changes, so the expense follows the RSVPs.
 *
 * Invariant 1: the amount is integer cents times a head count — still integer
 * cents. No division happens here; the share of each person is `splitCents`'s
 * job, read through `expense_shares.weight` like every other expense
 * (invariant 3).
 *
 * Pure, so the expense dialog's client code could import it, and testable
 * without a database.
 */

import type { ExpenseCategory } from "./expense-categories";
import { activityIconName } from "./activity-kinds";

export interface ActivityExpensePlan {
    amountCents: number;
    shares: { userId: string; weight: number }[];
}

/**
 * The expense a confirmed activity should have right now, or null for none.
 *
 * `existingShares` are the linked expense's current weights. A member who is
 * still going keeps theirs, so applying a rebalance and then having someone
 * else RSVP does not quietly reset the rebalance. Someone new joins at weight
 * 1, an equal share, which is what every fresh expense starts at.
 */
export function planActivityExpense(args: {
    status: string;
    costEachCents: number | null;
    /** In roster order, so the split lists in the same order as everywhere else. */
    goingUserIds: string[];
    existingShares: { userId: string; weight: number }[];
}): ActivityExpensePlan | null {
    if (args.status !== "confirmed") return null;
    if (args.costEachCents === null || args.costEachCents <= 0) return null;

    const going = [...new Set(args.goingUserIds)];
    if (going.length === 0) return null;

    const prior = new Map(args.existingShares.map((s) => [s.userId, s.weight]));

    return {
        amountCents: args.costEachCents * going.length,
        shares: going.map((userId) => {
            const weight = prior.get(userId);
            return { userId, weight: weight !== undefined && weight > 0 ? weight : 1 };
        }),
    };
}

/** The expense category an activity lands in, from the same title heuristic as its icon. */
export function activityExpenseCategory(title: string): ExpenseCategory {
    switch (activityIconName(title)) {
        case "utensils":
        case "coffee":
        case "beer":
            return "Food";
        case "music":
        case "landmark":
        case "gamepad":
        case "film":
            return "Tickets";
        default:
            return "Other";
    }
}
