/**
 * Trip deletion, shared by every path that can end a trip: the organizer's
 * "Delete trip", the last member leaving, deleting an example, and account
 * deletion handing off or removing the trips of a departing user.
 *
 * Server only (imports the database). Callers run it inside `db.transaction`.
 */

import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { memberships, trips, users } from "@/db/schema";
import { isExampleEmail } from "./example-seed";

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Delete a trip and everything under it.
 *
 * Expenses, shares, segments, lodging, activities, messages and settlements
 * all cascade from the trip. Placeholder members of an example trip
 * (`example+<uuid>@quorum.invalid`) exist only for that trip, so their user
 * rows go too. Real users are never touched.
 */
export async function deleteTripRows(tx: Tx, tripId: string) {
    const roster = await tx
        .select({ id: users.id, email: users.email })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .where(eq(memberships.tripId, tripId));

    const placeholderIds = roster.filter((r) => isExampleEmail(r.email)).map((r) => r.id);

    await tx.delete(trips).where(eq(trips.id, tripId));

    if (placeholderIds.length > 0) {
        await tx.delete(users).where(inArray(users.id, placeholderIds));
    }
}
