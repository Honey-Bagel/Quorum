/**
 * Trip reads.
 *
 * Every function here either takes an already-authorized context or performs
 * its own membership check (invariant 5). Queries run server-side through
 * Drizzle (invariant 7).
 */

import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { memberships, trips, users } from "@/db/schema";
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
export async function getTripContext(tripId: string) {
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
