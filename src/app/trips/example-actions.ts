"use server";

/**
 * The example trip: create a real, deletable trip for a user who has none, and
 * delete it again. See `src/lib/example-seed.ts` for how an example is
 * recognised and what it contains.
 */

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import {
    expenseShares,
    expenses,
    lodging,
    memberships,
    pledges,
    segments,
    trips,
    users,
} from "@/db/schema";
import { requireOrganizer, requireUser } from "@/lib/auth";
import {
    EXAMPLE_CODE_PREFIX,
    VIEWER_KEY,
    buildExampleSeed,
    exampleEmail,
    isExampleCode,
} from "@/lib/example-seed";
import { generateInviteCode } from "@/lib/invite";
import { DAY, rateLimit, rateLimitMessage } from "@/lib/rate-limit";
import { deleteTripRows } from "@/lib/trip-lifecycle";

export interface ExampleState {
    error?: string;
}

export async function createExampleTrip(): Promise<ExampleState> {
    const user = await requireUser();

    const rl = await rateLimit(`example-trip:${user.id}`, { limit: 3, windowMs: DAY });
    if (!rl.ok) return { error: rateLimitMessage(rl) };

    // The clock is read here, on the server, so every date is relative to now.
    const seed = buildExampleSeed(new Date());

    const tripId = await db.transaction(async (tx) => {
        // Placeholder users: fresh ids, `.invalid` emails, names from the example.
        const userIdByKey = new Map<string, string>([[VIEWER_KEY, user.id]]);
        const placeholders = seed.people
            .filter((p) => p.key !== VIEWER_KEY)
            .map((p) => {
                const id = randomUUID();
                userIdByKey.set(p.key, id);
                return {
                    id,
                    email: exampleEmail(id),
                    displayName: p.name ?? "Example member",
                    homeTimezone: seed.destinationTimezone,
                };
            });
        if (placeholders.length > 0) await tx.insert(users).values(placeholders);

        const [trip] = await tx
            .insert(trips)
            .values({
                name: seed.name,
                destination: seed.destination,
                destinationTimezone: seed.destinationTimezone,
                startDate: seed.startDate,
                endDate: seed.endDate,
                decisionDeadline: seed.decisionDeadline,
                inviteCode: `${EXAMPLE_CODE_PREFIX}${generateInviteCode(8)}`,
                createdBy: user.id,
            })
            .returning({ id: trips.id });

        const memberRows = await tx
            .insert(memberships)
            .values(
                seed.people.map((p, i) => ({
                    tripId: trip.id,
                    userId: userIdByKey.get(p.key)!,
                    role: p.role,
                    commitmentState: p.commitment,
                    colorIndex: p.colorIndex,
                    // Staggered so "longest-standing member" is well defined.
                    joinedAt: new Date(Date.now() + i),
                })),
            )
            .returning({ id: memberships.id, userId: memberships.userId });
        const membershipByUser = new Map(memberRows.map((m) => [m.userId, m.id]));
        const membershipOf = (key: string) => membershipByUser.get(userIdByKey.get(key)!)!;

        const segmentRows = seed.people.flatMap((p) =>
            p.segments.map((s) => ({
                membershipId: membershipOf(p.key),
                kind: s.kind,
                datetimeUtc: s.at,
                origin: s.origin,
                destination: s.destination,
                carrier: s.carrier,
                costCents: s.costCents,
            })),
        );
        if (segmentRows.length > 0) await tx.insert(segments).values(segmentRows);

        const lodgingRows = seed.people.flatMap((p) =>
            p.lodging
                ? [
                      {
                          membershipId: membershipOf(p.key),
                          kind: p.lodging.kind,
                          costCents: p.lodging.costCents,
                          nights: p.lodging.nights,
                      },
                  ]
                : [],
        );
        if (lodgingRows.length > 0) await tx.insert(lodging).values(lodgingRows);

        const pledgeRows = seed.people.flatMap((p) =>
            p.commitment === "pledged" && p.pledgeThreshold !== null
                ? [{ membershipId: membershipOf(p.key), thresholdCount: p.pledgeThreshold }]
                : [],
        );
        if (pledgeRows.length > 0) await tx.insert(pledges).values(pledgeRows);

        for (const e of seed.expenses) {
            const [row] = await tx
                .insert(expenses)
                .values({
                    tripId: trip.id,
                    payerId: userIdByKey.get(e.payerKey)!,
                    amountCents: e.amountCents,
                    description: e.description,
                    category: e.category,
                    occurredAt: e.occurredAt,
                })
                .returning({ id: expenses.id });

            await tx.insert(expenseShares).values(
                e.sharerKeys.map((k) => ({
                    expenseId: row.id,
                    userId: userIdByKey.get(k)!,
                    weight: 1,
                })),
            );
        }

        return trip.id;
    });

    revalidatePath("/trips");
    redirect(`/trips/${tripId}`);
}

/** Delete an example trip and its placeholder members. Organizer only. */
export async function deleteExampleTrip(tripId: string): Promise<void> {
    await requireOrganizer(tripId);

    const [trip] = await db
        .select({ inviteCode: trips.inviteCode })
        .from(trips)
        .where(eq(trips.id, tripId));

    // Only ever deletes examples; a real trip goes through the typed-name flow.
    if (!trip || !isExampleCode(trip.inviteCode)) redirect("/trips");

    await db.transaction((tx) => deleteTripRows(tx, tripId));

    revalidatePath("/trips");
    redirect("/trips");
}
