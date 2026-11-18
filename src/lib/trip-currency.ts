/**
 * Whether a trip's base currency can still change.
 *
 * Every `*Cents` column on a trip is in minor units of `trips.currency`. Once
 * any amount is recorded, changing the currency would silently reinterpret it
 * — $240.00 would become ¥24,000, not ¥36,000 — so the currency is editable
 * only while nothing has been recorded. Converting every stored amount at a
 * rate is possible but is a different, much larger decision, and nobody has
 * asked for it.
 *
 * Invariant 5: starts with `requireMembership`.
 * Invariant 7: queried server-side through Drizzle.
 */

import { and, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { activities, expenses, lodging, memberships, segments, settlements } from "@/db/schema";
import { requireMembership } from "./auth";

export interface RecordedAmounts {
    expenses: number;
    journeyCosts: number;
    lodgingCosts: number;
    activityCosts: number;
    payments: number;
    total: number;
}

/** How many stored amounts on this trip are in its current currency. */
export async function recordedAmounts(tripId: string): Promise<RecordedAmounts> {
    await requireMembership(tripId);

    const [expenseCount, journeyCosts, lodgingCosts, activityCosts, payments] = await Promise.all([
        db.$count(expenses, eq(expenses.tripId, tripId)),
        db
            .select({ id: segments.id })
            .from(segments)
            .innerJoin(memberships, eq(memberships.id, segments.membershipId))
            .where(and(eq(memberships.tripId, tripId), isNotNull(segments.costCents)))
            .then((r) => r.length),
        db
            .select({ id: lodging.id })
            .from(lodging)
            .innerJoin(memberships, eq(memberships.id, lodging.membershipId))
            .where(and(eq(memberships.tripId, tripId), isNotNull(lodging.costCents)))
            .then((r) => r.length),
        db.$count(
            activities,
            and(eq(activities.tripId, tripId), isNotNull(activities.estimatedCostCents)),
        ),
        db.$count(settlements, eq(settlements.tripId, tripId)),
    ]);

    return {
        expenses: expenseCount,
        journeyCosts,
        lodgingCosts,
        activityCosts,
        payments,
        total: expenseCount + journeyCosts + lodgingCosts + activityCosts + payments,
    };
}

/** "3 expenses and 2 journey costs" — what is holding the currency in place. */
export function describeRecordedAmounts(r: RecordedAmounts): string {
    const parts: string[] = [];
    const add = (n: number, one: string, many: string) => {
        if (n > 0) parts.push(`${n} ${n === 1 ? one : many}`);
    };
    add(r.expenses, "expense", "expenses");
    add(r.journeyCosts, "journey cost", "journey costs");
    add(r.lodgingCosts, "lodging cost", "lodging costs");
    add(r.activityCosts, "activity estimate", "activity estimates");
    add(r.payments, "recorded payment", "recorded payments");

    if (parts.length <= 1) return parts[0] ?? "";
    return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}
