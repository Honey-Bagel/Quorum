/**
 * Authorization boundary.
 *
 * Every server-side read or write that touches a trip goes through one of
 * these guards first. This is the app's real access control — RLS in the
 * database is defence in depth behind it, not a substitute for it.
 *
 * The rule: never accept a tripId from the client without calling
 * `requireMembership` on it in the same request.
 */

import { cache } from "react";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { memberships, users } from "@/db/schema";
import { createServerSupabase } from "./supabase";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class NotAuthenticatedError extends Error {
    constructor() {
        super("Not signed in.");
        this.name = "NotAuthenticatedError";
    }
}

export class NotAMemberError extends Error {
    constructor() {
        // Deliberately does not distinguish "trip does not exist" from
        // "you are not in it" — that difference leaks trip existence.
        super("Trip not found.");
        this.name = "NotAMemberError";
    }
}

export class NotOrganizerError extends Error {
    constructor() {
        super("Only the trip organizer can do that.");
        this.name = "NotOrganizerError";
    }
}

/**
 * The signed-in auth user, or null.
 *
 * `getUser()` is an HTTP round trip to Supabase Auth, not a cookie read — it
 * revalidates the token server-side, which is why it is the right call for an
 * authorization check. A trip page used to make it three or four times per
 * request (layout, page, and each `require*` helper the page's data functions
 * call), and every one sat on the critical path. React's `cache` makes it
 * once per request. It never outlives the request, so no other session can
 * read it.
 *
 * Only the identity is cached, not `requireUser`/`requireMembership`: their
 * rows can change inside one request (a settings save re-renders the page in
 * the same response), and a cached profile would render the old name.
 */
export const getSessionUser = cache(async () => {
    const supabase = await createServerSupabase();
    const {
        data: { user },
    } = await supabase.auth.getUser();
    return user;
});

/** The signed-in user's profile row. Throws when not signed in. */
export async function requireUser() {
    const authUser = await getSessionUser();
    if (!authUser) throw new NotAuthenticatedError();

    const [profile] = await db.select().from(users).where(eq(users.id, authUser.id));

    if (profile) return profile;

    // First sign-in: materialize the profile row from the auth identity.
    const metadata = authUser.user_metadata ?? {};
    const [created] = await db
        .insert(users)
        .values({
            id: authUser.id,
            email: authUser.email ?? "",
            displayName:
                metadata.full_name ??
                metadata.name ??
                metadata.user_name ??
                authUser.email?.split("@")[0] ??
                "Member",
            avatarUrl: metadata.avatar_url ?? null,
            discordId: authUser.app_metadata?.provider === "discord" ? metadata.provider_id : null,
        })
        .onConflictDoNothing()
        .returning();

    return created;
}

/**
 * Assert the signed-in user belongs to this trip, and return both the user
 * and their membership. Every trip-scoped page and action starts here.
 */
export async function requireMembership(tripId: string) {
    const user = await requireUser();

    // A tripId that is not a uuid (a mistyped URL, `/trips/journeys`) would
    // reach Postgres as invalid uuid input and surface as a 500. It cannot
    // name a trip, so it gets the same answer as any trip you are not in.
    if (!UUID.test(tripId)) throw new NotAMemberError();

    const [membership] = await db
        .select()
        .from(memberships)
        .where(and(eq(memberships.tripId, tripId), eq(memberships.userId, user.id)));

    if (!membership) throw new NotAMemberError();

    return { user, membership };
}

/** As above, but additionally requires the organizer role. */
export async function requireOrganizer(tripId: string) {
    const ctx = await requireMembership(tripId);
    if (ctx.membership.role !== "organizer") throw new NotOrganizerError();
    return ctx;
}
