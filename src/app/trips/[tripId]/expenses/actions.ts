"use server";

/**
 * Expense writes.
 *
 * Invariant 5: every function here is a POST endpoint reachable without ever
 * loading the page, so each one runs `requireMembership` on the tripId itself.
 * The trip layout having done so is not enough — and neither is the caller.
 *
 * Invariant 1: the amount arrives from the form as dollars and becomes integer
 * cents exactly once, in `parseDollarsToCents` at this boundary.
 *
 * Invariant 3: this writes `expense_shares.weight` and nothing else. There is
 * no per-person amount column to keep in step, because the share is always
 * derived from the weight by `splitCents`. Excluded members get no row at all;
 * a zero-weight row would be a second way to say "excluded" and the two would
 * eventually disagree.
 */

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { expenseShares, expenses, memberships, trips } from "@/db/schema";
import { requireMembership } from "@/lib/auth";
import { parseDollarsToCents } from "@/lib/money";
import { fromZonedParts } from "@/lib/format";

export interface ExpenseFormState {
    error?: string;
    fieldErrors?: Record<string, string>;
    values?: Record<string, string>;
    ok?: boolean;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

const ExpenseSchema = z.object({
    expenseId: z.string().uuid().optional().or(z.literal("")),
    description: z.string().trim().min(1, "Give this expense a name.").max(200),
    payerUserId: z.string().uuid("Pick who paid."),
    amount: z.string().min(1, "Enter an amount."),
    category: z.string().trim().max(60).optional().or(z.literal("")),
    date: z.string().regex(DATE, "Use the date picker."),
    /** Comma-separated user ids: the members this expense is split between. */
    sharedWith: z.string().optional().or(z.literal("")),
});

/**
 * Create or update one expense and its shares.
 *
 * The write is a transaction because an expense and its share rows are one
 * fact, not two: an amount saved without its split divides among nobody, and
 * a split saved against a rolled-back amount belongs to no expense. Both
 * halves land or neither does.
 */
export async function saveExpense(
    tripId: string,
    _prev: ExpenseFormState,
    formData: FormData,
): Promise<ExpenseFormState> {
    await requireMembership(tripId);

    const raw = {
        expenseId: String(formData.get("expenseId") ?? ""),
        description: String(formData.get("description") ?? ""),
        payerUserId: String(formData.get("payerUserId") ?? ""),
        amount: String(formData.get("amount") ?? ""),
        category: String(formData.get("category") ?? ""),
        date: String(formData.get("date") ?? ""),
        sharedWith: String(formData.get("sharedWith") ?? ""),
    };

    const parsed = ExpenseSchema.safeParse(raw);
    if (!parsed.success) {
        const fieldErrors: Record<string, string> = {};
        for (const issue of parsed.error.issues) {
            const key = String(issue.path[0] ?? "form");
            fieldErrors[key] ??= issue.message;
        }
        return { fieldErrors, values: raw };
    }

    const v = parsed.data;

    const cents = parseDollarsToCents(v.amount);
    if (cents === "invalid") {
        return { fieldErrors: { amount: "Enter an amount like 318.40." }, values: raw };
    }
    if (cents === null || cents <= 0) {
        return {
            fieldErrors: { amount: "Enter an amount greater than zero." },
            values: raw,
        };
    }

    // The roster is the authorization boundary for every id in this form. A
    // valid uuid from another trip must not be able to become a payer or a
    // share here, so both are checked against it rather than merely parsed.
    const roster = await db
        .select({ userId: memberships.userId })
        .from(memberships)
        .where(eq(memberships.tripId, tripId));

    const rosterIds = new Set(roster.map((r) => r.userId));

    if (!rosterIds.has(v.payerUserId)) {
        return { error: "That person is not on this trip.", values: raw };
    }

    const requested = (v.sharedWith ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

    const shareUserIds = [...new Set(requested)].filter((id) => rosterIds.has(id));

    if (shareUserIds.length === 0) {
        return {
            fieldErrors: { sharedWith: "Pick at least one person to split this between." },
            values: raw,
        };
    }
    if (shareUserIds.length !== requested.length) {
        // Someone in the submitted split is not on this trip. Saving the rest
        // would quietly change the division, so it fails instead.
        return { error: "Someone in that split is not on this trip.", values: raw };
    }

    // Invariant 2: a date typed on the form is a calendar day at the
    // destination, and becomes an instant through that zone's real rules.
    // Never a hand-rolled offset, and never `new Date(string)` with its
    // browser-local parse.
    const [trip] = await db
        .select({ zone: trips.destinationTimezone })
        .from(trips)
        .where(eq(trips.id, tripId));

    if (!trip) return { error: "Trip not found." };

    // Anchored at noon, the hour furthest from both day boundaries: no DST
    // transition and no rendering zone can push it onto the adjacent date.
    // Expenses are logged by day — nobody records that dinner was at 19:42.
    const occurredAt = fromZonedParts(v.date, "12:00", trip.zone);
    if (!occurredAt) {
        return { fieldErrors: { date: "Use the date picker." }, values: raw };
    }

    const values = {
        tripId,
        payerId: v.payerUserId,
        amountCents: cents,
        description: v.description,
        category: v.category || null,
        occurredAt,
        // Saving by hand takes an activity's expense over: from now on it
        // holds what the person typed, and RSVP changes no longer rewrite it.
        activityId: null,
    };

    try {
        await db.transaction(async (tx) => {
            let expenseId = v.expenseId || null;

            if (expenseId) {
                // Scope the update to this trip: an id alone must not be
                // enough to write across the boundary (invariant 5, at the
                // row level).
                const [existing] = await tx
                    .select({ id: expenses.id })
                    .from(expenses)
                    .where(and(eq(expenses.id, expenseId), eq(expenses.tripId, tripId)));

                if (!existing) throw new ExpenseNotFoundError();

                await tx.update(expenses).set(values).where(eq(expenses.id, expenseId));
            } else {
                const [created] = await tx
                    .insert(expenses)
                    .values(values)
                    .returning({ id: expenses.id });
                expenseId = created.id;
            }

            // Shares are replaced wholesale rather than diffed. The form
            // submits the complete intended split, so "who is on this expense"
            // is one value being overwritten, not a set of edits to reconcile
            // — and the rewrite is what makes removal work at all, since an
            // excluded member is represented by the absence of a row.
            //
            // Week 7's dial will write weights other than 1 here. Until then
            // every included member is weight 1: exactly an equal split.
            await tx.delete(expenseShares).where(eq(expenseShares.expenseId, expenseId));
            await tx.insert(expenseShares).values(
                shareUserIds.map((userId) => ({
                    expenseId: expenseId as string,
                    userId,
                    weight: 1,
                })),
            );
        });
    } catch (err) {
        if (err instanceof ExpenseNotFoundError) {
            return { error: err.message, values: raw };
        }
        throw err;
    }

    revalidatePath(`/trips/${tripId}/expenses`);
    // Expenses feed the cost-per-person card and the cost-spread stat.
    revalidatePath(`/trips/${tripId}`);
    revalidatePath(`/trips/${tripId}/balance`);

    return { ok: true };
}

class ExpenseNotFoundError extends Error {
    constructor() {
        super("That expense no longer exists.");
        this.name = "ExpenseNotFoundError";
    }
}

export interface DeleteExpenseState {
    error?: string;
    ok?: boolean;
}

/**
 * Remove an expense, scoped to this trip.
 *
 * The share rows go with it through `ON DELETE CASCADE` — unlike
 * `segment_changes`, there is nothing here worth keeping once the expense is
 * gone: a share of a deleted expense is not a record of anything.
 */
export async function deleteExpense(
    tripId: string,
    _prev: DeleteExpenseState,
    formData: FormData,
): Promise<DeleteExpenseState> {
    await requireMembership(tripId);

    const expenseId = String(formData.get("expenseId") ?? "");
    if (!expenseId) return { error: "Nothing to remove." };

    const [row] = await db
        .select({ id: expenses.id })
        .from(expenses)
        .where(and(eq(expenses.id, expenseId), eq(expenses.tripId, tripId)));

    if (!row) return { error: "That expense no longer exists." };

    await db.delete(expenses).where(eq(expenses.id, expenseId));

    revalidatePath(`/trips/${tripId}/expenses`);
    revalidatePath(`/trips/${tripId}`);
    revalidatePath(`/trips/${tripId}/balance`);

    return { ok: true };
}

/**
 * Toggle one member on or off an expense's split.
 *
 * The quick path from the detail panel, and the reason `expense_shares` has no
 * "included" flag: including someone is inserting their row, excluding them is
 * deleting it. There is no third state to get out of step.
 */
export async function toggleExpenseShare(
    tripId: string,
    _prev: DeleteExpenseState,
    formData: FormData,
): Promise<DeleteExpenseState> {
    await requireMembership(tripId);

    const expenseId = String(formData.get("expenseId") ?? "");
    const userId = String(formData.get("userId") ?? "");
    const include = String(formData.get("include") ?? "") === "true";

    if (!expenseId || !userId) return { error: "Nothing to change." };

    // Both ids checked against this trip before anything is written.
    const [expense] = await db
        .select({ id: expenses.id })
        .from(expenses)
        .where(and(eq(expenses.id, expenseId), eq(expenses.tripId, tripId)));

    if (!expense) return { error: "That expense no longer exists." };

    const [member] = await db
        .select({ userId: memberships.userId })
        .from(memberships)
        .where(and(eq(memberships.tripId, tripId), eq(memberships.userId, userId)));

    if (!member) return { error: "That person is not on this trip." };

    // A hand-picked split takes an activity's expense over, as `saveExpense`
    // does — otherwise the next RSVP would quietly undo this toggle.
    await db.update(expenses).set({ activityId: null }).where(eq(expenses.id, expenseId));

    if (include) {
        await db
            .insert(expenseShares)
            .values({ expenseId, userId, weight: 1 })
            // Idempotent: a double-click must not fail on the unique index.
            .onConflictDoNothing();
    } else {
        const remaining = await db
            .select({ userId: expenseShares.userId })
            .from(expenseShares)
            .where(eq(expenseShares.expenseId, expenseId));

        // An expense split between nobody has an amount that divides among no
        // one, and would silently drop out of every burden total. Refuse the
        // last removal and say why rather than accepting an unreadable state.
        if (remaining.length <= 1) {
            return { error: "An expense has to be split between at least one person." };
        }

        await db
            .delete(expenseShares)
            .where(
                and(
                    eq(expenseShares.expenseId, expenseId),
                    eq(expenseShares.userId, userId),
                ),
            );
    }

    revalidatePath(`/trips/${tripId}/expenses`);
    revalidatePath(`/trips/${tripId}`);
    revalidatePath(`/trips/${tripId}/balance`);

    return { ok: true };
}
