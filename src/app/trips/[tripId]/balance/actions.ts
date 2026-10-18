"use server";

/**
 * Balance writes — one action: applying a rebalance to the expense weights.
 *
 * Settle-up itself writes nothing. There is no `settlements` table and the
 * comp has no "mark as paid" control, so who-owes-whom is a derived view that
 * recomputes from the expense rows every time. This file exists only because
 * "Apply to expenses" turns a previewed dial position into real
 * `expense_shares.weight` values.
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
import { expenseShares, expenses } from "@/db/schema";
import { requireMembership } from "@/lib/auth";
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

    await db
        .update(expenseShares)
        .set({ weight: 1 })
        .where(
            inArray(
                expenseShares.expenseId,
                owned.map((e) => e.id),
            ),
        );

    revalidatePath(`/trips/${tripId}/balance`);
    revalidatePath(`/trips/${tripId}/expenses`);
    revalidatePath(`/trips/${tripId}`);

    return { ok: true, changed: owned.length };
}
