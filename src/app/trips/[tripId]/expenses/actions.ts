"use server";

/**
 * Expense writes.
 *
 * Invariant 5: every function here is a POST endpoint reachable without ever
 * loading the page, so each one runs `requireMembership` on the tripId itself.
 * The trip layout having done so is not enough — and neither is the caller.
 *
 * Invariant 1: the amount arrives from the form as a typed string in the
 * currency the person picked, and becomes integer minor units of the TRIP's
 * currency exactly once, server-side, in `toTripCurrency` (`fx.ts`). When it
 * was typed in another currency the original amount, its code and the rate
 * are stored beside it; nothing downstream ever sees a second currency.
 *
 * Invariant 3: this writes `expense_shares.weight` and nothing else. There is
 * no per-person amount column to keep in step, because the share is always
 * derived from the weight by `splitCents`. Excluded members get no row at all;
 * a zero-weight row would be a second way to say "excluded" and the two would
 * eventually disagree. Exact amounts are stored as weights equal to those
 * amounts, which `splitCents` reproduces to the minor unit.
 */

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { expenseShares, expenses, memberships, trips, users } from "@/db/schema";
import { requireMembership } from "@/lib/auth";
import { notifyTrip } from "@/lib/notify";
import { parseAmountToMinor } from "@/lib/money";
import { fromZonedParts, inZone, money } from "@/lib/format";
import { readCurrencyField } from "@/lib/currency-entry";
import { toTripCurrency } from "@/lib/fx";
import {
    exactAmountsToWeights,
    isValidWeight,
    mergeShareWeights,
    parseWeightsField,
    type ShareWeight,
} from "@/lib/expense-split";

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
    currency: z.string().max(3).optional().or(z.literal("")),
    category: z.string().trim().max(60).optional().or(z.literal("")),
    date: z.string().regex(DATE, "Use the date picker."),
    /** Comma-separated user ids: the members this expense is split between. */
    sharedWith: z.string().optional().or(z.literal("")),
    /** Optional JSON map of userId -> weight from the split editor. */
    weights: z.string().max(10_000).optional().or(z.literal("")),
});

/**
 * Create or update one expense and its shares.
 *
 * The write is a transaction because an expense and its share rows are one
 * fact, not two: an amount saved without its split divides among nobody, and
 * a split saved against a rolled-back amount belongs to no expense. Both
 * halves land or neither does.
 *
 * Editing preserves the split. A member who stays on the expense keeps the
 * weight they had — an applied rebalance, or a hand-set uneven split — so
 * fixing a typo in the description cannot quietly revert the division the
 * group agreed. Only members newly added start at weight 1, unless the form
 * sent an explicit weight for them.
 */
export async function saveExpense(
    tripId: string,
    _prev: ExpenseFormState,
    formData: FormData,
): Promise<ExpenseFormState> {
    const { user } = await requireMembership(tripId);

    const raw = {
        expenseId: String(formData.get("expenseId") ?? ""),
        description: String(formData.get("description") ?? ""),
        payerUserId: String(formData.get("payerUserId") ?? ""),
        amount: String(formData.get("amount") ?? ""),
        currency: String(formData.get("currency") ?? ""),
        category: String(formData.get("category") ?? ""),
        date: String(formData.get("date") ?? ""),
        sharedWith: String(formData.get("sharedWith") ?? ""),
        weights: String(formData.get("weights") ?? ""),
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

    // Invariant 2: a date typed on the form is a calendar day at the
    // destination, and becomes an instant through that zone's real rules.
    // Never a hand-rolled offset, and never `new Date(string)` with its
    // browser-local parse.
    const [trip] = await db
        .select({ zone: trips.destinationTimezone, currency: trips.currency })
        .from(trips)
        .where(eq(trips.id, tripId));

    if (!trip) return { error: "Trip not found." };

    const currency = readCurrencyField(v.currency ?? "", trip.currency);
    if (!currency) {
        return { fieldErrors: { currency: "Pick a currency from the list." }, values: raw };
    }

    // The roster is the authorization boundary for every id in this form. A
    // valid uuid from another trip must not be able to become a payer or a
    // share here, so both are checked against it rather than merely parsed.
    const roster = await db
        .select({ userId: memberships.userId })
        .from(memberships)
        .where(eq(memberships.tripId, tripId));

    const rosterIds = new Set(roster.map((r) => r.userId));

    // Someone who has left the trip keeps the share they already had on an
    // expense: removing them must not silently re-divide it. So an id is
    // allowed on the split if it is on the roster or already on this
    // expense — never a uuid from anywhere else.
    const shareableIds = new Set(rosterIds);
    if (v.expenseId) {
        const current = await db
            .select({ userId: expenseShares.userId })
            .from(expenseShares)
            .innerJoin(expenses, eq(expenses.id, expenseShares.expenseId))
            .where(and(eq(expenseShares.expenseId, v.expenseId), eq(expenses.tripId, tripId)));
        for (const c of current) shareableIds.add(c.userId);
    }

    if (!rosterIds.has(v.payerUserId)) {
        return { error: "That person is not on this trip.", values: raw };
    }

    const requested = (v.sharedWith ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

    const shareUserIds = [...new Set(requested)].filter((id) => shareableIds.has(id));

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

    const explicitWeights = parseWeightsField(v.weights ?? "", shareableIds);
    if (explicitWeights === "invalid") {
        return { error: "That split has a weight that is not a positive number.", values: raw };
    }

    // The stored conversion, so an edit that leaves amount, currency and date
    // alone keeps the rate it was saved at instead of re-fetching one.
    let previous: {
        originalAmountMinor: number | null;
        originalCurrency: string | null;
        fxRate: string | null;
        occurredAt: Date;
    } | null = null;

    if (v.expenseId) {
        const [row] = await db
            .select({
                originalAmountMinor: expenses.originalAmountMinor,
                originalCurrency: expenses.originalCurrency,
                fxRate: expenses.fxRate,
                occurredAt: expenses.occurredAt,
            })
            .from(expenses)
            .where(and(eq(expenses.id, v.expenseId), eq(expenses.tripId, tripId)));

        if (!row) return { error: "That expense no longer exists.", values: raw };
        previous = row;
    }

    const converted = await toTripCurrency({
        input: v.amount,
        currency,
        tripCurrency: trip.currency,
        date: v.date,
        previous: previous
            ? {
                  originalMinor: previous.originalAmountMinor,
                  originalCurrency: previous.originalCurrency,
                  fxRate: previous.fxRate,
                  date: inZone(previous.occurredAt, trip.zone, "yyyy-MM-dd"),
              }
            : null,
    });

    if (!converted.ok) {
        return converted.field === "amount"
            ? { fieldErrors: { amount: converted.error }, values: raw }
            : { error: converted.error, values: raw };
    }

    if (converted.cents <= 0) {
        return {
            fieldErrors: {
                amount:
                    converted.originalCurrency === null
                        ? "Enter an amount greater than zero."
                        : `That converts to less than ${money(1, { currency: trip.currency })}.`,
            },
            values: raw,
        };
    }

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
        amountCents: converted.cents,
        originalAmountMinor: converted.originalMinor,
        originalCurrency: converted.originalCurrency,
        fxRate: converted.fxRate,
        description: v.description,
        category: v.category || null,
        occurredAt,
        // Saving by hand takes an activity's expense over: from now on it
        // holds what the person typed, and RSVP changes no longer rewrite it.
        activityId: null,
    };

    let createdExpense = false;

    try {
        await db.transaction(async (tx) => {
            let expenseId = v.expenseId || null;
            let existing: ShareWeight[] = [];

            if (expenseId) {
                // Scope the update to this trip: an id alone must not be
                // enough to write across the boundary (invariant 5, at the
                // row level).
                const [found] = await tx
                    .select({ id: expenses.id })
                    .from(expenses)
                    .where(and(eq(expenses.id, expenseId), eq(expenses.tripId, tripId)));

                if (!found) throw new ExpenseNotFoundError();

                existing = await tx
                    .select({ userId: expenseShares.userId, weight: expenseShares.weight })
                    .from(expenseShares)
                    .where(eq(expenseShares.expenseId, expenseId));

                await tx.update(expenses).set(values).where(eq(expenses.id, expenseId));
            } else {
                const [created] = await tx
                    .insert(expenses)
                    .values(values)
                    .returning({ id: expenses.id });
                expenseId = created.id;
                createdExpense = true;
            }

            // The form submits the complete intended set of people, so the
            // rows are rewritten — that is what makes removal work, since an
            // excluded member is the absence of a row. The *weights* are not
            // rewritten: `mergeShareWeights` carries every stored weight over
            // for members who stay, read inside this transaction so a
            // concurrent rebalance is not overwritten with a stale value.
            const weights = mergeShareWeights(existing, shareUserIds, explicitWeights ?? {});

            await tx.delete(expenseShares).where(eq(expenseShares.expenseId, expenseId));
            await tx.insert(expenseShares).values(
                weights.map((w) => ({
                    expenseId: expenseId as string,
                    userId: w.userId,
                    weight: w.weight,
                })),
            );
        });
    } catch (err) {
        if (err instanceof ExpenseNotFoundError) {
            return { error: err.message, values: raw };
        }
        throw err;
    }

    // New expenses only: an edit (a typo, a re-split) is not news, and
    // notifying on every save would train people to ignore these. Sent after
    // the response; never fails the save.
    if (createdExpense) {
        const [payer] = await db
            .select({ displayName: users.displayName })
            .from(users)
            .where(eq(users.id, v.payerUserId));

        notifyTrip(tripId, {
            type: "expense_added",
            actorUserId: user.id,
            description: v.description,
            amountCents: converted.cents,
            payerName: payer?.displayName ?? "Someone",
            shareUserIds,
        });
    }

    revalidateMoney(tripId);

    return { ok: true };
}

/**
 * Write one expense's split from the split editor: who is on it and in what
 * proportion.
 *
 * Two modes, one storage:
 *   - "weights": relative weights from the ± stepper, as a JSON map.
 *   - "exact": amounts typed per person in the trip currency, which must sum
 *     to the expense total. Stored as weights equal to those amounts (reduced
 *     by their common divisor), which `splitCents` reproduces exactly.
 * Either way the only thing written is `expense_shares.weight` (invariant 3).
 *
 * Validation, all against this trip's roster and this trip's expense: every
 * id must be a current member, every weight finite and above zero, and at
 * least one person must remain on the split.
 */
export async function saveExpenseSplit(
    tripId: string,
    _prev: ExpenseFormState,
    formData: FormData,
): Promise<ExpenseFormState> {
    await requireMembership(tripId);

    const expenseId = String(formData.get("expenseId") ?? "");
    const mode = String(formData.get("mode") ?? "weights");
    const payload = String(formData.get("split") ?? "");

    if (!z.string().uuid().safeParse(expenseId).success) return { error: "Nothing to change." };
    if (mode !== "weights" && mode !== "exact") return { error: "Nothing to change." };
    if (payload.length > 10_000) return { error: "That split is too large to save." };

    const [expense] = await db
        .select({ id: expenses.id, amountCents: expenses.amountCents, currency: trips.currency })
        .from(expenses)
        .innerJoin(trips, eq(trips.id, expenses.tripId))
        .where(and(eq(expenses.id, expenseId), eq(expenses.tripId, tripId)));

    if (!expense) return { error: "That expense no longer exists." };

    const roster = await db
        .select({ userId: memberships.userId })
        .from(memberships)
        .where(eq(memberships.tripId, tripId));
    const rosterIds = new Set(roster.map((r) => r.userId));

    // As in `saveExpense`: a former member keeps the share they already had.
    const current = await db
        .select({ userId: expenseShares.userId })
        .from(expenseShares)
        .where(eq(expenseShares.expenseId, expenseId));
    for (const c of current) rosterIds.add(c.userId);

    let weights: ShareWeight[];

    if (mode === "weights") {
        const parsed = parseWeightsField(payload, rosterIds);
        if (parsed === "invalid") {
            return { error: "Every weight has to be a positive number for someone on this trip." };
        }
        weights = Object.entries(parsed ?? {}).map(([userId, weight]) => ({ userId, weight }));
        if (weights.some((w) => !isValidWeight(w.weight))) {
            return { error: "Every weight has to be a positive number." };
        }
    } else {
        let typed: unknown;
        try {
            typed = JSON.parse(payload || "{}");
        } catch {
            return { error: "Those amounts could not be read." };
        }
        if (!typed || typeof typed !== "object" || Array.isArray(typed)) {
            return { error: "Those amounts could not be read." };
        }

        const amounts: { userId: string; minor: number }[] = [];
        for (const [userId, value] of Object.entries(typed as Record<string, unknown>)) {
            if (!rosterIds.has(userId)) return { error: "Someone in that split is not on this trip." };
            const minor = parseAmountToMinor(String(value ?? ""), expense.currency);
            if (minor === "invalid" || minor === null || minor <= 0) {
                return {
                    error: "Each person's amount has to be greater than zero. To leave someone out, switch them off instead.",
                };
            }
            amounts.push({ userId, minor });
        }

        const check = exactAmountsToWeights(expense.amountCents, amounts);
        if (!check.ok) {
            const total = money(expense.amountCents, { currency: expense.currency });
            switch (check.reason) {
                case "empty":
                    return { error: "An expense has to be split between at least one person." };
                case "mismatch":
                    return {
                        error:
                            check.differenceMinor > 0
                                ? `Those amounts are ${money(check.differenceMinor, { currency: expense.currency })} short of the ${total} total.`
                                : `Those amounts are ${money(-check.differenceMinor, { currency: expense.currency })} over the ${total} total.`,
                    };
                case "unrepresentable":
                    return {
                        error: "Those amounts are too large to store exactly. Use relative weights for this expense instead.",
                    };
                default:
                    return { error: "Each person's amount has to be greater than zero." };
            }
        }
        weights = check.weights;
    }

    if (weights.length === 0) {
        return { error: "An expense has to be split between at least one person." };
    }

    await db.transaction(async (tx) => {
        await tx.delete(expenseShares).where(eq(expenseShares.expenseId, expenseId));
        await tx.insert(expenseShares).values(
            weights.map((w) => ({ expenseId, userId: w.userId, weight: w.weight })),
        );
        // A hand-set split takes an activity's expense over, as `saveExpense`
        // does — otherwise the next RSVP would quietly undo it.
        await tx.update(expenses).set({ activityId: null }).where(eq(expenses.id, expenseId));
    });

    revalidateMoney(tripId);

    return { ok: true };
}

function revalidateMoney(tripId: string) {
    revalidatePath(`/trips/${tripId}/expenses`);
    // Expenses feed the cost-per-person card and the cost-spread stat.
    revalidatePath(`/trips/${tripId}`);
    revalidatePath(`/trips/${tripId}/balance`);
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
