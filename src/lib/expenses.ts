/**
 * Expense reads — the shared half of what a trip costs a person.
 *
 * Journeys and lodging are what each person paid alone; this is what the group
 * paid together and has to divide. `computeBurden` adds the two, so this file
 * exists to hand it the second argument it has been receiving as `[]` since
 * week 4.
 *
 * THE ONE RULE HERE (invariant 3): this module does not compute a share. It
 * loads `expense_shares.weight` and passes it to `splitCents` in `burden.ts`,
 * which is also what the settle-up screen calls. A helper here that divided an
 * amount by a head count would be the second source of truth the invariant
 * exists to forbid — and `burden.test.ts` fails if the two can disagree.
 *
 * Invariant 1: amounts are integer cents, read and returned exactly as stored.
 * Invariant 5: `listExpenses` starts with `requireMembership`.
 * Invariant 7: queried server-side through Drizzle.
 */

import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { expenseShares, expenses, memberships, trips, users } from "@/db/schema";
import { requireMembership } from "./auth";
import { inZone } from "./format";
import { splitCents, type ExpenseInput } from "./burden";

/** A trip member as the expense screens need them. */
export interface ExpenseMember {
    membershipId: string;
    userId: string;
    displayName: string;
    colorIndex: number;
}

/** One person's stake in one expense, already costed by `splitCents`. */
export interface ExpenseShareRow {
    userId: string;
    membershipId: string;
    displayName: string;
    colorIndex: number;
    weight: number;
    /** This member's cents of this expense. From `splitCents`, never divided here. */
    shareCents: number;
}

export interface ExpenseRow {
    id: string;
    description: string;
    category: string | null;
    amountCents: number;
    /** Set when entered in another currency: the amount as typed, its code, the rate applied. */
    originalAmountMinor: number | null;
    originalCurrency: string | null;
    fxRate: string | null;
    occurredAt: Date;
    /** When it was logged — the balance screen compares this to the last rebalance. */
    createdAt: Date;
    payerId: string;
    /** Set while a confirmed activity keeps this expense in step with its RSVPs. */
    activityId: string | null;
    payerName: string;
    payerColorIndex: number;
    /** Included members only — exclusion is the absence of a row, not a zero. */
    shares: ExpenseShareRow[];
    /** Roster members with no share row on this expense. */
    excluded: { userId: string; displayName: string; colorIndex: number }[];
    /** True when nobody is on the split, so the amount divides among no one. */
    orphaned: boolean;
}

/**
 * Every expense on a trip, newest first, with its split resolved.
 *
 * Two queries rather than one join returning duplicated expense rows: the
 * shares are grouped in memory so each `splitCents` call sees that expense's
 * complete weight list. A partial list would round different pennies.
 */
export async function listExpenses(tripId: string) {
    const { user, membership } = await requireMembership(tripId);

    // The roster is needed whole: a member with no share row on an expense is
    // "excluded", and the screen says so in words, which it cannot do from the
    // share rows alone.
    const roster: ExpenseMember[] = await db
        .select({
            membershipId: memberships.id,
            userId: users.id,
            displayName: users.displayName,
            colorIndex: memberships.colorIndex,
        })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .where(eq(memberships.tripId, tripId))
        .orderBy(asc(memberships.joinedAt));

    const byUser = new Map(roster.map((r) => [r.userId, r]));
    const rosterIndex = new Map(roster.map((r, i) => [r.userId, i]));

    const expenseRows = await db
        .select({
            id: expenses.id,
            description: expenses.description,
            category: expenses.category,
            amountCents: expenses.amountCents,
            originalAmountMinor: expenses.originalAmountMinor,
            originalCurrency: expenses.originalCurrency,
            fxRate: expenses.fxRate,
            occurredAt: expenses.occurredAt,
            createdAt: expenses.createdAt,
            payerId: expenses.payerId,
            activityId: expenses.activityId,
        })
        .from(expenses)
        .where(eq(expenses.tripId, tripId))
        .orderBy(desc(expenses.occurredAt), desc(expenses.createdAt));

    if (expenseRows.length === 0) {
        return { user, membership, roster, rows: [] as ExpenseRow[] };
    }

    const shareRows = await db
        .select({
            expenseId: expenseShares.expenseId,
            userId: expenseShares.userId,
            weight: expenseShares.weight,
        })
        .from(expenseShares)
        .innerJoin(expenses, eq(expenses.id, expenseShares.expenseId))
        .where(eq(expenses.tripId, tripId));

    const sharesByExpense = new Map<string, { userId: string; weight: number }[]>();
    for (const s of shareRows) {
        const list = sharesByExpense.get(s.expenseId) ?? [];
        list.push({ userId: s.userId, weight: s.weight });
        sharesByExpense.set(s.expenseId, list);
    }

    const rows: ExpenseRow[] = expenseRows.map((e) => {
        const weights = sharesByExpense.get(e.id) ?? [];

        // The only division in this file, and it is delegated. `splitCents`
        // hands out remainder pennies so the shares sum to the total exactly.
        const split = splitCents(e.amountCents, weights);

        const included = new Set(weights.map((w) => w.userId));
        const payer = byUser.get(e.payerId);

        const shares: ExpenseShareRow[] = weights
            .map((w) => {
                const m = byUser.get(w.userId);
                return {
                    userId: w.userId,
                    membershipId: m?.membershipId ?? "",
                    displayName: m?.displayName ?? "Former member",
                    colorIndex: m?.colorIndex ?? 1,
                    weight: w.weight,
                    shareCents: split[w.userId] ?? 0,
                };
            })
            // Roster order, so the split list reads in the same order as every
            // other member list in the app.
            .sort(
                (a, b) =>
                    (rosterIndex.get(a.userId) ?? Number.MAX_SAFE_INTEGER) -
                    (rosterIndex.get(b.userId) ?? Number.MAX_SAFE_INTEGER),
            );

        return {
            id: e.id,
            description: e.description,
            category: e.category,
            amountCents: e.amountCents,
            originalAmountMinor: e.originalAmountMinor,
            originalCurrency: e.originalCurrency,
            fxRate: e.fxRate,
            occurredAt: e.occurredAt,
            createdAt: e.createdAt,
            payerId: e.payerId,
            activityId: e.activityId,
            payerName: payer?.displayName ?? "Former member",
            payerColorIndex: payer?.colorIndex ?? 1,
            shares,
            excluded: roster
                .filter((r) => !included.has(r.userId))
                .map((r) => ({
                    userId: r.userId,
                    displayName: r.displayName,
                    colorIndex: r.colorIndex,
                })),
            orphaned: weights.length === 0,
        };
    });

    return { user, membership, roster, rows };
}

/**
 * The trip's expenses as `computeBurden` wants them.
 *
 * THE SEAM. `expense_shares.userId` is a user id, because a debt is owed by a
 * person; `computeBurden` keys its rows by `membershipId`, because burden is a
 * fact about one person's participation in one trip. Both are right, and this
 * is the single place that translates — so the schema keeps its foreign key
 * and the tested solver keeps its signature.
 *
 * A share belonging to someone no longer on the roster is dropped rather than
 * mapped to a blank key, which would put a nameless row in the burden list.
 * Their weight still counted when `splitCents` ran above, and that is correct:
 * removing someone from the trip should not silently re-divide an expense they
 * were genuinely part of.
 */
export function toBurdenExpenses(
    rows: ExpenseRow[],
    roster: { membershipId: string; userId: string }[],
): ExpenseInput[] {
    const membershipByUser = new Map(roster.map((r) => [r.userId, r.membershipId]));

    return rows.map((e) => ({
        id: e.id,
        payerId: membershipByUser.get(e.payerId) ?? e.payerId,
        amountCents: e.amountCents,
        shares: e.shares
            .map((s) => ({
                userId: membershipByUser.get(s.userId),
                weight: s.weight,
            }))
            .filter((s): s is { userId: string; weight: number } => Boolean(s.userId)),
    }));
}

/**
 * Today's calendar date at the destination, as a date input's value.
 *
 * Lives here rather than in the page because reading the clock during render
 * is what `react-hooks/purity` forbids — and it is the right home anyway:
 * "today" for an expense is today where the trip is, not in the reader's zone.
 * Someone logging dinner from home at 1am should not date it tomorrow.
 */
export async function todayAtDestination(tripId: string): Promise<string> {
    const [trip] = await db
        .select({ zone: trips.destinationTimezone })
        .from(trips)
        .where(eq(trips.id, tripId));

    return inZone(Date.now(), trip?.zone ?? "UTC", "yyyy-MM-dd");
}

/** Total logged, for the page header's "$2,386 across 11 expenses". */
export function expenseTotalCents(rows: ExpenseRow[]): number {
    return rows.reduce((sum, r) => sum + r.amountCents, 0);
}

/**
 * The categories present on this trip, for the filter pills.
 *
 * Derived from the data rather than a fixed list: the comp shows Lodging /
 * Food / Transport / Tickets, but a trip that never logged a ticket should not
 * offer a pill that filters to nothing.
 */
export function expenseCategories(rows: ExpenseRow[]): string[] {
    const seen = new Set<string>();
    for (const r of rows) {
        if (r.category) seen.add(r.category);
    }
    return [...seen].sort((a, b) => a.localeCompare(b));
}
