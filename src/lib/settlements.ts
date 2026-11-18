/**
 * Settlement reads — the recorded-payments ledger behind settle-up.
 *
 * A settlement is money that already moved between two members outside the
 * app ("Noah paid Maya $120"). It reduces what settle-up says is still owed
 * and never touches the burden; see `applySettlements` in `burden.ts`.
 *
 * Invariant 5: every read starts with `requireMembership`.
 * Invariant 7: queried server-side through Drizzle.
 * Invariant 1: amounts are trip-currency minor units, as stored.
 */

import { desc, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { memberships, settlements, users } from "@/db/schema";
import { requireMembership } from "./auth";

export interface SettlementRow {
    id: string;
    fromUserId: string;
    toUserId: string;
    amountCents: number;
    note: string | null;
    recordedByName: string;
    createdAt: Date;
}

/** Every recorded payment on a trip, newest first. */
export async function listSettlements(tripId: string): Promise<SettlementRow[]> {
    await requireMembership(tripId);

    const recorder = alias(users, "recorder");

    const rows = await db
        .select({
            id: settlements.id,
            fromUserId: settlements.fromUserId,
            toUserId: settlements.toUserId,
            amountCents: settlements.amountCents,
            note: settlements.note,
            recordedByName: recorder.displayName,
            createdAt: settlements.createdAt,
        })
        .from(settlements)
        .innerJoin(recorder, eq(recorder.id, settlements.recordedBy))
        .where(eq(settlements.tripId, tripId))
        .orderBy(desc(settlements.createdAt));

    return rows;
}

/**
 * Each member's payment handles, keyed by membership id, for the pay links.
 * Raw as typed — `pay-links.ts` validates them before any URL is built.
 */
export async function listPayHandles(
    tripId: string,
): Promise<Map<string, { venmo: string | null; paypal: string | null }>> {
    await requireMembership(tripId);

    const rows = await db
        .select({
            membershipId: memberships.id,
            venmo: users.venmoHandle,
            paypal: users.paypalHandle,
        })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .where(eq(memberships.tripId, tripId));

    return new Map(rows.map((r) => [r.membershipId, { venmo: r.venmo, paypal: r.paypal }]));
}
