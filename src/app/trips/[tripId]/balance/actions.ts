"use server";

/**
 * Balance writes: applying a rebalance to the expense weights, and recording
 * (or undoing) a payment between two members.
 *
 * "Apply to expenses" turns a previewed dial position into real
 * `expense_shares.weight` values and stamps `trips.lastRebalancedAt`, so the
 * screen can say when expenses were added after it.
 *
 * Recorded payments go to `settlements`, a separate ledger. Settle-up
 * subtracts them from the debts the shares imply; the burden never reads
 * them (invariant 3 — a payment is not a share).
 *
 * Invariant 5: this is a POST endpoint reachable without ever loading the
 * page, so it runs `requireMembership(tripId)` itself and re-checks that every
 * expense it touches belongs to *this* trip.
 *
 * Invariant 3: it writes `weight` and nothing else. No per-person amount is
 * stored, so there is nothing to keep in step — the share stays derived from
 * the weight by `splitCents`, for the burden view and the settle-up view
 * alike.
 *
 * THE THING THAT WOULD SILENTLY CORRUPT THE SPLIT: `previewRebalance` returns
 * weights keyed by *membership* id, because that is what `computeBurden` keys
 * on. `expense_shares.userId` is a *user* id. This file crosses that seam back
 * the other way, and it refuses to write rather than guess if any id fails to
 * map.
 */

import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { expenseShares, expenses, memberships, settlements, trips, users } from "@/db/schema";
import { requireMembership } from "@/lib/auth";
import { money } from "@/lib/format";
import { parseAmountToMinor } from "@/lib/money";
import { writeSystemCard } from "@/lib/messages";
import { notifyTrip } from "@/lib/notify";
import { rateLimit, rateLimitMessage, HOUR } from "@/lib/rate-limit";
import { listExpenses, toBurdenExpenses } from "@/lib/expenses";
import { listJourneys } from "@/lib/journeys";
import { listLodging, lodgingCentsByMember } from "@/lib/lodging";
import { previewRebalance } from "@/lib/rebalance";
import type { MemberCostInput } from "@/lib/burden";

export interface RebalanceState {
    error?: string;
    ok?: boolean;
    /** How many expenses had their weights rewritten. */
    changed?: number;
}

const RebalanceSchema = z.object({
    /** The dial position, 0..1, as the range input submitted it. */
    amount: z.coerce.number().min(0).max(1),
});

/**
 * Write the weights for a dial position.
 *
 * The amount is the *only* thing the client sends. The weights themselves are
 * recomputed here from the database rather than accepted from the form: a
 * client-supplied weight map would let anyone post an arbitrary division of
 * other people's money, and the preview the user saw is reproducible from the
 * dial position alone. This is the same reason `extract.ts` cannot write
 * (invariant 4) — a number that arrived from outside is a candidate, not a
 * fact.
 */
export async function applyRebalance(
    tripId: string,
    _prev: RebalanceState,
    formData: FormData,
): Promise<RebalanceState> {
    await requireMembership(tripId);

    const parsed = RebalanceSchema.safeParse({
        amount: String(formData.get("amount") ?? ""),
    });

    if (!parsed.success) {
        return { error: "That is not a valid adjustment." };
    }

    const { amount } = parsed.data;

    // Rebuild the solver's inputs exactly as the page did. Reading them again
    // rather than trusting the form is what makes the recomputation above
    // meaningful, and it also means a concurrent expense edit is reflected
    // instead of silently overwritten with a stale division.
    const [{ rows: expenseRows, roster }, { journeys }, { rows: lodgingRows }] =
        await Promise.all([listExpenses(tripId), listJourneys(tripId), listLodging(tripId)]);

    if (expenseRows.length === 0) {
        return { error: "There are no shared expenses to rebalance yet." };
    }

    const lodgingCents = lodgingCentsByMember(lodgingRows);
    const journeyByMember = new Map(journeys.map((j) => [j.membershipId, j]));

    const memberInputs: MemberCostInput[] = roster.map((r) => ({
        memberId: r.membershipId,
        travelCents: journeyByMember.get(r.membershipId)?.totalCostCents ?? 0,
        lodgingCents: lodgingCents[r.membershipId] ?? 0,
    }));

    const burdenExpenses = toBurdenExpenses(expenseRows, roster);
    const preview = previewRebalance(memberInputs, burdenExpenses, amount);

    // Back across the seam: the solver speaks membership ids, the table stores
    // user ids.
    const userByMembership = new Map(roster.map((r) => [r.membershipId, r.userId]));

    // Which expenses belong to this trip, checked against the database rather
    // than inferred from the ids we happen to be holding.
    const expenseIds = expenseRows.map((e) => e.id);
    const owned = await db
        .select({ id: expenses.id })
        .from(expenses)
        .where(and(eq(expenses.tripId, tripId), inArray(expenses.id, expenseIds)));

    const ownedIds = new Set(owned.map((e) => e.id));

    type WeightWrite = { expenseId: string; userId: string; weight: number };
    const writes: WeightWrite[] = [];

    for (const [expenseId, byMembership] of Object.entries(preview.weights)) {
        if (!ownedIds.has(expenseId)) {
            // An expense the solver knows about that this trip does not own is
            // not something to skip quietly — it means the two reads
            // disagreed, and writing the rest would apply half a division.
            return { error: "The expense list changed while you were adjusting. Try again." };
        }

        for (const [membershipId, weight] of Object.entries(byMembership)) {
            const userId = userByMembership.get(membershipId);
            if (!userId) {
                return { error: "The roster changed while you were adjusting. Try again." };
            }
            if (!Number.isFinite(weight) || weight <= 0) {
                // A non-positive weight would make `splitCents` fall back to an
                // even split for that expense, which is not what the preview
                // showed. Refuse rather than write something that renders
                // differently from what was approved.
                return { error: "That adjustment produced an invalid split." };
            }
            writes.push({ expenseId, userId, weight });
        }
    }

    if (writes.length === 0) {
        return { error: "There is nothing to rebalance." };
    }

    // One transaction: a half-applied rebalance would leave some expenses
    // divided by the new dial and some by the old, which is a division nobody
    // chose and no screen would explain.
    await db.transaction(async (tx) => {
        await tx.update(trips).set({ lastRebalancedAt: new Date() }).where(eq(trips.id, tripId));
        for (const w of writes) {
            await tx
                .update(expenseShares)
                .set({ weight: w.weight })
                .where(
                    and(
                        eq(expenseShares.expenseId, w.expenseId),
                        eq(expenseShares.userId, w.userId),
                    ),
                );
        }
    });

    revalidatePath(`/trips/${tripId}/balance`);
    revalidatePath(`/trips/${tripId}/expenses`);
    revalidatePath(`/trips/${tripId}`);

    return { ok: true, changed: Object.keys(preview.weights).length };
}

/**
 * Put every expense back to an equal split.
 *
 * The comp's Reset button only moves the slider back to zero, which changes
 * the preview but not the database. Once "Apply" has written fractional
 * weights, something has to be able to undo it — and an equal split is not
 * "dial at 0" reconstructed through the solver, it is literally weight 1 for
 * every included member. Writing that directly avoids a rounding drift where
 * resetting twice produces subtly different weights.
 */
export async function resetWeights(
    tripId: string,
    _prev: RebalanceState,
    formData: FormData,
): Promise<RebalanceState> {
    await requireMembership(tripId);

    // The form states its intent explicitly. This is a destructive write that
    // discards whatever division the group last agreed on, and it should not
    // be reachable by an empty POST to the endpoint.
    if (String(formData.get("confirm") ?? "") !== "even") {
        return { error: "Nothing to reset." };
    }

    const owned = await db
        .select({ id: expenses.id })
        .from(expenses)
        .where(eq(expenses.tripId, tripId));

    if (owned.length === 0) {
        return { error: "There are no shared expenses to reset." };
    }

    await db.transaction(async (tx) => {
        await tx
            .update(expenseShares)
            .set({ weight: 1 })
            .where(
                inArray(
                    expenseShares.expenseId,
                    owned.map((e) => e.id),
                ),
            );
        // No rebalance is in effect any more, so nothing can drift from one.
        await tx.update(trips).set({ lastRebalancedAt: null }).where(eq(trips.id, tripId));
    });

    revalidatePath(`/trips/${tripId}/balance`);
    revalidatePath(`/trips/${tripId}/expenses`);
    revalidatePath(`/trips/${tripId}`);

    return { ok: true, changed: owned.length };
}

/* --- Recorded payments ------------------------------------------------------ */

export interface SettlementState {
    error?: string;
    fieldErrors?: Record<string, string>;
    values?: Record<string, string>;
    ok?: boolean;
}

const SettlementSchema = z.object({
    fromUserId: z.string().uuid("Pick who paid."),
    toUserId: z.string().uuid("Pick who they paid."),
    amount: z.string().trim().min(1, "Enter an amount."),
    note: z.string().trim().max(200, "Keep the note under 200 characters.").optional().or(z.literal("")),
});

/**
 * Record that one member paid another outside the app.
 *
 * Used by both "Mark as paid" on a settle-up transfer (which posts that
 * transfer's exact amount) and the "Record a payment" form. Any member may
 * record a payment between any two members — the group keeps one ledger, and
 * the chat card says who recorded it.
 *
 * Validated against this trip: both people must be on the roster, they must
 * be two different people, and the amount must be above zero in the trip's
 * currency. An amount larger than the open debt is allowed — that is a real
 * over-payment, and settle-up then shows the difference owed back.
 */
export async function recordSettlement(
    tripId: string,
    _prev: SettlementState,
    formData: FormData,
): Promise<SettlementState> {
    const { user } = await requireMembership(tripId);

    const raw = {
        fromUserId: String(formData.get("fromUserId") ?? ""),
        toUserId: String(formData.get("toUserId") ?? ""),
        amount: String(formData.get("amount") ?? ""),
        note: String(formData.get("note") ?? ""),
    };

    const parsed = SettlementSchema.safeParse(raw);
    if (!parsed.success) {
        const fieldErrors: Record<string, string> = {};
        for (const issue of parsed.error.issues) {
            const key = String(issue.path[0] ?? "form");
            fieldErrors[key] ??= issue.message;
        }
        return { fieldErrors, values: raw };
    }

    const v = parsed.data;

    if (v.fromUserId === v.toUserId) {
        return { fieldErrors: { toUserId: "Pick two different people." }, values: raw };
    }

    const [trip] = await db
        .select({ currency: trips.currency })
        .from(trips)
        .where(eq(trips.id, tripId));
    if (!trip) return { error: "Trip not found." };

    const cents = parseAmountToMinor(v.amount, trip.currency);
    if (cents === "invalid" || cents === null) {
        return {
            fieldErrors: { amount: `Enter an amount in ${trip.currency}, like ${money(4250, { currency: trip.currency })}.` },
            values: raw,
        };
    }
    if (cents <= 0) {
        return { fieldErrors: { amount: "Enter an amount greater than zero." }, values: raw };
    }

    // Both ends must be on this trip's roster: a valid uuid from elsewhere
    // must not be able to appear in this trip's ledger.
    const people = await db
        .select({ userId: memberships.userId, displayName: users.displayName })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .where(
            and(
                eq(memberships.tripId, tripId),
                inArray(memberships.userId, [v.fromUserId, v.toUserId]),
            ),
        );

    const nameOf = new Map(people.map((p) => [p.userId, p.displayName]));
    if (!nameOf.has(v.fromUserId) || !nameOf.has(v.toUserId)) {
        return { error: "Both people have to be on this trip.", values: raw };
    }

    // Each payment writes a chat card the whole group sees, so it is a
    // fan-out worth bounding. Fails open, like every caller of `rateLimit`.
    const rl = await rateLimit(`settle:${user.id}`, { limit: 60, windowMs: HOUR });
    if (!rl.ok) return { error: rateLimitMessage(rl), values: raw };

    await db
        .insert(settlements)
        .values({
            tripId,
            fromUserId: v.fromUserId,
            toUserId: v.toUserId,
            amountCents: cents,
            note: v.note || null,
            recordedBy: user.id,
        });

    // The app reports; it does not editorialize. Best-effort — the payment is
    // already recorded, and a failed card must not fail it. No dedupe window:
    // two identical payments a minute apart are two payments.
    const first = (id: string) => firstWord(nameOf.get(id) ?? "Someone");
    const amountLabel = money(cents, { currency: trip.currency });
    const recorder = user.id === v.fromUserId || user.id === v.toUserId ? "" : ` (recorded by ${firstWord(user.displayName)})`;
    await writeSystemCard({
        tripId,
        kind: "settlement",
        body: `${first(v.fromUserId)} paid ${first(v.toUserId)} ${amountLabel}${v.note ? ` — ${v.note}` : ""}${recorder}.`,
        dedupeWithinMs: 0,
    });

    // Email the two people involved (the recorder excluded) and post to the
    // trip's Discord channel. Sent after the response; never fails the write.
    notifyTrip(tripId, {
        type: "settlement_recorded",
        actorUserId: user.id,
        fromUserId: v.fromUserId,
        toUserId: v.toUserId,
        fromName: nameOf.get(v.fromUserId) ?? "Someone",
        toName: nameOf.get(v.toUserId) ?? "Someone",
        amountCents: cents,
    });

    revalidatePath(`/trips/${tripId}/balance`);
    revalidatePath(`/trips/${tripId}/chat`);

    return { ok: true };
}

/**
 * Undo a recorded payment, scoped to this trip.
 *
 * Any member may undo, as any member may record. The chat card it produced
 * stays: it is a record of what was said at the time, and the thread is not
 * rewritten after the fact.
 */
export async function deleteSettlement(
    tripId: string,
    _prev: SettlementState,
    formData: FormData,
): Promise<SettlementState> {
    await requireMembership(tripId);

    const settlementId = String(formData.get("settlementId") ?? "");
    if (!z.string().uuid().safeParse(settlementId).success) return { error: "Nothing to remove." };

    const removed = await db
        .delete(settlements)
        .where(and(eq(settlements.id, settlementId), eq(settlements.tripId, tripId)))
        .returning({ id: settlements.id });

    if (removed.length === 0) return { error: "That payment was already removed." };

    revalidatePath(`/trips/${tripId}/balance`);

    return { ok: true };
}

function firstWord(name: string): string {
    return name.trim().split(/\s+/)[0] || name;
}
