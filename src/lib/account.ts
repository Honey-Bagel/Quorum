/**
 * Account data: the "Download my data" export and account deletion.
 *
 * Server only. Both are scoped to the user id passed in, which callers take
 * from the session (`requireUser`), never from a request parameter.
 *
 * DELETION MODEL. `expenses.payerId` and `settlements.*` reference `users`
 * without cascade, so the user row cannot simply be removed without erasing
 * other people's expense history. Instead:
 *   1. per trip: if they are the organizer, the role goes to the
 *      longest-standing remaining real member; if nobody real remains, the
 *      trip is deleted;
 *   2. their memberships go (taking journeys, lodging and pledges with them);
 *   3. their RSVPs and date-poll votes are removed;
 *   4. the users row is anonymized. Expenses, shares, settlements and chat
 *      messages stay attached to "Former member", so balances still add up.
 */

import { and, asc, eq, ne, or } from "drizzle-orm";
import { db } from "@/db";
import {
    activities,
    activityRsvps,
    datePollOptions,
    datePollVotes,
    expenseShares,
    expenses,
    lodging,
    memberships,
    messages,
    pledges,
    segments,
    settlements,
    trips,
    users,
} from "@/db/schema";
import { isExampleEmail } from "./example-seed";
import { deleteTripRows } from "./trip-lifecycle";

export const FORMER_MEMBER = "Former member";

/** Everything tied to one user, as plain JSON-serializable data. */
export async function exportAccountData(userId: string) {
    const [profile] = await db.select().from(users).where(eq(users.id, userId));

    const myMemberships = await db
        .select({
            id: memberships.id,
            tripId: memberships.tripId,
            tripName: trips.name,
            role: memberships.role,
            commitmentState: memberships.commitmentState,
            colorIndex: memberships.colorIndex,
            joinedAt: memberships.joinedAt,
        })
        .from(memberships)
        .innerJoin(trips, eq(trips.id, memberships.tripId))
        .where(eq(memberships.userId, userId));

    const [
        mySegments,
        myLodging,
        myPledges,
        paid,
        shares,
        myMessages,
        rsvps,
        votes,
        myActivities,
        myOptions,
        mySettlements,
    ] = await Promise.all([
        db
            .select({
                tripId: memberships.tripId,
                kind: segments.kind,
                datetimeUtc: segments.datetimeUtc,
                origin: segments.origin,
                destination: segments.destination,
                carrier: segments.carrier,
                confirmationCode: segments.confirmationCode,
                costCents: segments.costCents,
                originalCostMinor: segments.originalCostMinor,
                originalCurrency: segments.originalCurrency,
            })
            .from(segments)
            .innerJoin(memberships, eq(memberships.id, segments.membershipId))
            .where(eq(memberships.userId, userId)),
        db
            .select({
                tripId: memberships.tripId,
                kind: lodging.kind,
                costCents: lodging.costCents,
                originalCostMinor: lodging.originalCostMinor,
                originalCurrency: lodging.originalCurrency,
                nights: lodging.nights,
                notes: lodging.notes,
                placeName: lodging.placeName,
            })
            .from(lodging)
            .innerJoin(memberships, eq(memberships.id, lodging.membershipId))
            .where(eq(memberships.userId, userId)),
        db
            .select({
                tripId: memberships.tripId,
                thresholdCount: pledges.thresholdCount,
                createdAt: pledges.createdAt,
            })
            .from(pledges)
            .innerJoin(memberships, eq(memberships.id, pledges.membershipId))
            .where(eq(memberships.userId, userId)),
        db
            .select({
                id: expenses.id,
                tripId: expenses.tripId,
                description: expenses.description,
                category: expenses.category,
                amountCents: expenses.amountCents,
                originalAmountMinor: expenses.originalAmountMinor,
                originalCurrency: expenses.originalCurrency,
                occurredAt: expenses.occurredAt,
            })
            .from(expenses)
            .where(eq(expenses.payerId, userId)),
        db
            .select({
                expenseId: expenseShares.expenseId,
                tripId: expenses.tripId,
                description: expenses.description,
                amountCents: expenses.amountCents,
                weight: expenseShares.weight,
            })
            .from(expenseShares)
            .innerJoin(expenses, eq(expenses.id, expenseShares.expenseId))
            .where(eq(expenseShares.userId, userId)),
        db
            .select({
                tripId: messages.tripId,
                body: messages.body,
                createdAt: messages.createdAt,
            })
            .from(messages)
            .where(eq(messages.authorId, userId))
            .orderBy(asc(messages.createdAt)),
        db
            .select({
                activityId: activityRsvps.activityId,
                title: activities.title,
                tripId: activities.tripId,
                state: activityRsvps.state,
            })
            .from(activityRsvps)
            .innerJoin(activities, eq(activities.id, activityRsvps.activityId))
            .where(eq(activityRsvps.userId, userId)),
        db
            .select({
                tripId: datePollOptions.tripId,
                startDate: datePollOptions.startDate,
                endDate: datePollOptions.endDate,
                vote: datePollVotes.vote,
            })
            .from(datePollVotes)
            .innerJoin(datePollOptions, eq(datePollOptions.id, datePollVotes.optionId))
            .where(eq(datePollVotes.userId, userId)),
        db
            .select({
                id: activities.id,
                tripId: activities.tripId,
                title: activities.title,
                status: activities.status,
                startsAtUtc: activities.startsAtUtc,
                placeName: activities.placeName,
            })
            .from(activities)
            .where(eq(activities.proposedBy, userId)),
        db
            .select({
                tripId: datePollOptions.tripId,
                startDate: datePollOptions.startDate,
                endDate: datePollOptions.endDate,
            })
            .from(datePollOptions)
            .where(eq(datePollOptions.createdBy, userId)),
        db
            .select({
                id: settlements.id,
                tripId: settlements.tripId,
                fromUserId: settlements.fromUserId,
                toUserId: settlements.toUserId,
                amountCents: settlements.amountCents,
                note: settlements.note,
                recordedBy: settlements.recordedBy,
                createdAt: settlements.createdAt,
            })
            .from(settlements)
            .where(
                or(
                    eq(settlements.fromUserId, userId),
                    eq(settlements.toUserId, userId),
                    eq(settlements.recordedBy, userId),
                ),
            ),
    ]);

    return {
        exportedAt: new Date().toISOString(),
        note: "Money amounts are integer minor units (cents) of each trip's currency. Times are UTC.",
        profile: profile ?? null,
        memberships: myMemberships,
        segments: mySegments,
        lodging: myLodging,
        pledges: myPledges,
        expensesPaid: paid,
        expenseShares: shares,
        messages: myMessages,
        activityRsvps: rsvps,
        activitiesProposed: myActivities,
        datePollVotes: votes,
        datePollOptionsCreated: myOptions,
        settlements: mySettlements,
    };
}

export interface DeleteSummary {
    tripsDeleted: number;
    tripsHandedOver: number;
}

/**
 * The database half of account deletion. One transaction: either everything
 * below happens or none of it does.
 */
export async function deleteAccountRows(userId: string): Promise<DeleteSummary> {
    return db.transaction(async (tx) => {
        const summary: DeleteSummary = { tripsDeleted: 0, tripsHandedOver: 0 };

        const mine = await tx
            .select({
                id: memberships.id,
                tripId: memberships.tripId,
                role: memberships.role,
            })
            .from(memberships)
            .where(eq(memberships.userId, userId));

        for (const m of mine) {
            const others = await tx
                .select({
                    id: memberships.id,
                    email: users.email,
                })
                .from(memberships)
                .innerJoin(users, eq(users.id, memberships.userId))
                .where(and(eq(memberships.tripId, m.tripId), ne(memberships.userId, userId)))
                .orderBy(asc(memberships.joinedAt));

            // Placeholders of an example trip are not people to hand a trip to.
            const realOthers = others.filter((o) => !isExampleEmail(o.email));

            if (realOthers.length === 0) {
                await deleteTripRows(tx, m.tripId);
                summary.tripsDeleted += 1;
                continue;
            }

            if (m.role === "organizer") {
                await tx
                    .update(memberships)
                    .set({ role: "organizer" })
                    .where(eq(memberships.id, realOthers[0].id));
                summary.tripsHandedOver += 1;
            }

            await tx.delete(memberships).where(eq(memberships.id, m.id));
        }

        await tx.delete(activityRsvps).where(eq(activityRsvps.userId, userId));
        await tx.delete(datePollVotes).where(eq(datePollVotes.userId, userId));

        await tx
            .update(users)
            .set({
                displayName: FORMER_MEMBER,
                email: "",
                avatarUrl: null,
                discordId: null,
                venmoHandle: null,
                paypalHandle: null,
                notifyMentions: false,
                notifyExpenses: false,
                notifyTripUpdates: false,
            })
            .where(eq(users.id, userId));

        return summary;
    });
}

/**
 * Delete the Supabase auth user through the Auth admin REST API.
 *
 * Needs SUPABASE_SERVICE_ROLE_KEY, which is server-only and never reaches the
 * client. Returns "skipped" when the key is not set (logged once) and never
 * throws: by now the profile is already anonymized.
 */
let warnedNoServiceKey = false;

export async function deleteAuthUser(userId: string): Promise<"deleted" | "skipped" | "failed"> {
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const base = process.env.NEXT_PUBLIC_SUPABASE_URL;

    if (!key || !base) {
        if (!warnedNoServiceKey) {
            warnedNoServiceKey = true;
            console.info(
                "[account] SUPABASE_SERVICE_ROLE_KEY is not set: deleted accounts are " +
                    "anonymized but the Supabase login is left for the team to remove.",
            );
        }
        return "skipped";
    }

    try {
        const res = await fetch(`${base.replace(/\/$/, "")}/auth/v1/admin/users/${userId}`, {
            method: "DELETE",
            headers: { apikey: key, Authorization: `Bearer ${key}` },
        });
        if (!res.ok) {
            console.error(`[account] auth delete failed: ${res.status}`);
            return "failed";
        }
        return "deleted";
    } catch (err) {
        console.error("[account] auth delete threw", err);
        return "failed";
    }
}
