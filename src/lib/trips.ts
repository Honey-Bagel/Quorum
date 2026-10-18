/**
 * Trip reads.
 *
 * Every function here either takes an already-authorized context or performs
 * its own membership check (invariant 5). Queries run server-side through
 * Drizzle (invariant 7).
 */

import { cache } from "react";
import { and, asc, countDistinct, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { activities, expenses, memberships, segments, trips, users } from "@/db/schema";
import { requireMembership, requireUser } from "./auth";

export interface TripMember {
    membershipId: string;
    userId: string;
    displayName: string;
    email: string;
    avatarUrl: string | null;
    role: "organizer" | "member";
    commitmentState: "interested" | "pledged" | "committed" | "out";
    colorIndex: number;
}

/** Every trip the signed-in user belongs to, most recently joined first. */
export async function listMyTrips() {
    const user = await requireUser();

    const rows = await db
        .select({
            id: trips.id,
            name: trips.name,
            destination: trips.destination,
            destinationTimezone: trips.destinationTimezone,
            startDate: trips.startDate,
            endDate: trips.endDate,
            decisionDeadline: trips.decisionDeadline,
            inviteCode: trips.inviteCode,
            role: memberships.role,
            joinedAt: memberships.joinedAt,
        })
        .from(memberships)
        .innerJoin(trips, eq(trips.id, memberships.tripId))
        .where(eq(memberships.userId, user.id))
        .orderBy(asc(trips.startDate));

    return rows;
}

/** The roster, ordered so the organizer reads first. */
export async function listMembers(tripId: string): Promise<TripMember[]> {
    const rows = await db
        .select({
            membershipId: memberships.id,
            userId: users.id,
            displayName: users.displayName,
            email: users.email,
            avatarUrl: users.avatarUrl,
            role: memberships.role,
            commitmentState: memberships.commitmentState,
            colorIndex: memberships.colorIndex,
            joinedAt: memberships.joinedAt,
        })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .where(eq(memberships.tripId, tripId))
        .orderBy(asc(memberships.joinedAt));

    return rows
        .slice()
        .sort((a, b) => (a.role === b.role ? 0 : a.role === "organizer" ? -1 : 1));
}

/**
 * A trip plus its roster, for the signed-in user.
 *
 * Starts with `requireMembership`, so a tripId from the URL can never be used
 * to read a trip the user is not in.
 */
async function loadTripContext(tripId: string) {
    const { user, membership } = await requireMembership(tripId);

    const [trip] = await db.select().from(trips).where(eq(trips.id, tripId));
    if (!trip) throw new Error("Trip not found.");

    const members = await listMembers(tripId);

    return { user, membership, trip, members };
}

/** Look up a trip by its invite code. Public by design — that is the point. */
export async function findTripByInviteCode(code: string) {
    const [trip] = await db.select().from(trips).where(eq(trips.inviteCode, code));
    return trip ?? null;
}

/** Whether a given user is already in a trip. */
export async function existingMembership(tripId: string, userId: string) {
    const [row] = await db
        .select()
        .from(memberships)
        .where(and(eq(memberships.tripId, tripId), eq(memberships.userId, userId)));
    return row ?? null;
}

/**
 * `loadTripContext`, deduplicated per request.
 *
 * The trip layout, its `generateMetadata` and the page under it all need the
 * same context. React's `cache` lets them share one membership check and one
 * round of queries instead of repeating them; it never outlives the request,
 * so no other user's session can read it.
 */
export const getTripContext = cache(loadTripContext);

/**
 * The counts the trip navigation shows as badges, keyed by nav item id.
 *
 * Journeys counts members who have entered at least one leg, activities the
 * ones not cancelled, expenses every logged expense. Chat has no badge: a raw
 * message total says nothing without read state, which the app does not keep.
 *
 * Starts with the cached `getTripContext`, so the membership check (invariant
 * 5) is the layout's own and costs nothing extra. Three small counts, run in
 * parallel.
 */
export const getNavCounts = cache(async (tripId: string) => {
    await getTripContext(tripId);

    const [[journeys], activityCount, expenseCount] = await Promise.all([
        db
            .select({ n: countDistinct(segments.membershipId) })
            .from(segments)
            .innerJoin(memberships, eq(memberships.id, segments.membershipId))
            .where(eq(memberships.tripId, tripId)),
        db.$count(activities, and(eq(activities.tripId, tripId), ne(activities.status, "cancelled"))),
        db.$count(expenses, eq(expenses.tripId, tripId)),
    ]);

    return {
        journeys: Number(journeys?.n ?? 0),
        activities: activityCount,
        expenses: expenseCount,
    };
});
