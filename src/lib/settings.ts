/**
 * Trip settings reads — phase 2.
 *
 * The settings screen is mostly a form over columns that already exist. The
 * one thing it genuinely has to compute is the consequence of removing a
 * member, which is not obvious from the schema and which PLAN.md calls out:
 * removal must not *silently* re-divide that person's expenses.
 *
 * WHAT REMOVAL ACTUALLY DOES, and why it needs stating before the click:
 *
 *   - `memberships` cascades to `segments`, `lodging`, `pledges` and
 *     `activity_rsvps`. That person's journey, their lodging answer and their
 *     pledge all disappear, which changes the overlap window and can un-meet
 *     quorum for everyone else.
 *   - `expense_shares.userId` references `users`, NOT `memberships`. So their
 *     share rows SURVIVE the removal. `toBurdenExpenses` then drops any share
 *     whose user is no longer on the roster — but their weight still counted
 *     when `splitCents` ran, so the remaining members' shares do not grow to
 *     absorb the gap. The expense keeps its full amount and part of it is now
 *     attributed to nobody.
 *   - Expenses they *paid* keep `payerId` pointing at their user row, so the
 *     debt owed to them stays in the settle-up math as a transfer to someone
 *     no longer on the roster.
 *
 * That last pair is deliberate, not a bug: removing someone should not
 * silently re-divide an expense they were genuinely part of, and it should not
 * erase money they genuinely fronted. But it is only defensible if the
 * organizer is told, which is what `removalImpact` is for.
 *
 * Invariant 5: every read here starts with `requireMembership` or is called
 * from something that did.
 * Invariant 7: queried server-side through Drizzle.
 */

import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
    activities,
    activityRsvps,
    expenseShares,
    expenses,
    lodging,
    memberships,
    pledges,
    segments,
    users,
} from "@/db/schema";
import { requireMembership } from "./auth";

export interface RemovalImpact {
    membershipId: string;
    userId: string;
    displayName: string;
    /** Their travel legs, which leave the overlap window when they go. */
    segmentCount: number;
    /** Whether they had answered the lodging question. */
    hasLodging: boolean;
    /** Whether they had a pledge other people's thresholds were counting. */
    hasPledge: boolean;
    /** Expenses they are a share of. These rows survive removal. */
    sharedExpenseCount: number;
    /** Expenses they paid for. The debt owed to them survives removal. */
    paidExpenseCount: number;
    /** Total they fronted, in integer cents (invariant 1). */
    paidCents: number;
}

/**
 * What removing one member would affect.
 *
 * Counts rather than a boolean, because "this will drop 2 flights and leave
 * them on 7 expenses" is a sentence the organizer can act on and "this has
 * consequences" is not.
 */
export async function removalImpact(
    tripId: string,
    membershipId: string,
): Promise<RemovalImpact | null> {
    await requireMembership(tripId);

    const [member] = await db
        .select({
            membershipId: memberships.id,
            userId: memberships.userId,
            displayName: users.displayName,
        })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .where(and(eq(memberships.id, membershipId), eq(memberships.tripId, tripId)));

    if (!member) return null;

    // Scoped to this trip's expenses in every case: the same user may be on
    // other trips, and their rows there are none of this screen's business.
    const tripExpenses = await db
        .select({ id: expenses.id, payerId: expenses.payerId, amountCents: expenses.amountCents })
        .from(expenses)
        .where(eq(expenses.tripId, tripId));

    const expenseIds = tripExpenses.map((e) => e.id);

    const theirShares =
        expenseIds.length > 0
            ? await db
                  .select({ expenseId: expenseShares.expenseId })
                  .from(expenseShares)
                  .where(
                      and(
                          eq(expenseShares.userId, member.userId),
                          inArray(expenseShares.expenseId, expenseIds),
                      ),
                  )
            : [];

    const paid = tripExpenses.filter((e) => e.payerId === member.userId);

    const [theirSegments, theirLodging, theirPledge] = await Promise.all([
        db.select({ id: segments.id }).from(segments).where(eq(segments.membershipId, membershipId)),
        db.select({ id: lodging.id }).from(lodging).where(eq(lodging.membershipId, membershipId)),
        db
            .select({ membershipId: pledges.membershipId })
            .from(pledges)
            .where(eq(pledges.membershipId, membershipId)),
    ]);

    return {
        membershipId: member.membershipId,
        userId: member.userId,
        displayName: member.displayName,
        segmentCount: theirSegments.length,
        hasLodging: theirLodging.length > 0,
        hasPledge: theirPledge.length > 0,
        sharedExpenseCount: theirShares.length,
        paidExpenseCount: paid.length,
        paidCents: paid.reduce((sum, e) => sum + e.amountCents, 0),
    };
}

/** Removal impact for every member, for the settings roster. */
export async function removalImpacts(
    tripId: string,
    membershipIds: string[],
): Promise<Record<string, RemovalImpact>> {
    const out: Record<string, RemovalImpact> = {};

    for (const id of membershipIds) {
        const impact = await removalImpact(tripId, id);
        if (impact) out[id] = impact;
    }

    return out;
}

/**
 * How many of this trip's activities a member has RSVP'd to.
 *
 * Joined through `activities` so the count is scoped to the trip: the same
 * user may be on other trips, and their RSVPs there are not affected by
 * leaving this one.
 */
export async function activityRsvpCount(userId: string, tripId: string): Promise<number> {
    const rows = await db
        .select({ activityId: activityRsvps.activityId })
        .from(activityRsvps)
        .innerJoin(activities, eq(activities.id, activityRsvps.activityId))
        .where(and(eq(activityRsvps.userId, userId), eq(activities.tripId, tripId)));

    return rows.length;
}
