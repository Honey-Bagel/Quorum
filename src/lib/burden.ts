/**
 * Burden calculation and debt simplification — design doc § 6.
 *
 * THE BINDING CONSTRAINT (design doc § 6, PRODUCT.md "Technical constraints"):
 * the burden view and the settle-up math must both derive from
 * `ExpenseShare.weight`. They live in one module and share `shareOf()` so
 * they cannot drift apart. Do not compute a share anywhere else.
 *
 * All money is integer cents throughout. The only division is inside
 * `splitCents`, which distributes remainder pennies deterministically so
 * shares always sum exactly to the expense total.
 *
 * Pure functions, no I/O. Tested in __tests__/burden.test.ts.
 */

export interface ExpenseInput {
    id: string;
    payerId: string;
    amountCents: number;
    /** One entry per included member. Excluded members are simply absent. */
    shares: { userId: string; weight: number }[];
}

export interface MemberCostInput {
    memberId: string;
    /** Sum of the personal travel segment costs for this member, in cents. */
    travelCents: number;
    /** Separate lodging cost, when this member pays outside the shared booking. */
    lodgingCents: number;
}

export interface BurdenRow {
    memberId: string;
    travelCents: number;
    lodgingCents: number;
    /** Weighted share of all shared expenses. */
    sharedCents: number;
    totalCents: number;
}

export interface BurdenResult {
    /** Sorted high to low, the order the Balance screen renders. */
    rows: BurdenRow[];
    totalCents: number;
    averageCents: number;
    /** highest total minus lowest total — the headline number. */
    spreadCents: number;
    highestMemberId: string | null;
    lowestMemberId: string | null;
}

/**
 * Split `amountCents` across weights, returning integer cents that sum exactly
 * to the input. Remainder pennies go to the largest fractional parts first
 * (largest-remainder method), ties broken by original order for determinism.
 */
export function splitCents(
    amountCents: number,
    weights: { userId: string; weight: number }[],
): Record<string, number> {
    const out: Record<string, number> = {};
    if (weights.length === 0) return out;

    const totalWeight = weights.reduce((s, w) => s + w.weight, 0);

    // Degenerate input: all weights zero. Fall back to an even split rather
    // than dividing by zero or silently dropping the expense.
    if (totalWeight <= 0) {
        const even = weights.map((w) => ({ userId: w.userId, weight: 1 }));
        return splitCents(amountCents, even);
    }

    const exact = weights.map((w, i) => {
        const value = (amountCents * w.weight) / totalWeight;
        const floor = Math.floor(value);
        return { userId: w.userId, floor, frac: value - floor, i };
    });

    let distributed = 0;
    for (const e of exact) {
        out[e.userId] = e.floor;
        distributed += e.floor;
    }

    let remainder = amountCents - distributed;
    const order = [...exact].sort((a, b) => b.frac - a.frac || a.i - b.i);

    // `remainder` is < weights.length by construction, but guard the loop
    // against pathological float input anyway.
    let idx = 0;
    while (remainder > 0 && order.length > 0) {
        out[order[idx % order.length].userId] += 1;
        remainder -= 1;
        idx += 1;
    }

    return out;
}

/** The share in cents for one member of one expense. The single definition. */
export function shareOf(expense: ExpenseInput, userId: string): number {
    return splitCents(expense.amountCents, expense.shares)[userId] ?? 0;
}

/* --- Burden -------------------------------------------------------------- */

export function computeBurden(
    members: MemberCostInput[],
    expenses: ExpenseInput[],
): BurdenResult {
    // Precompute every split once — O(expenses), not O(members * expenses).
    const splits = expenses.map((e) => splitCents(e.amountCents, e.shares));

    const rows: BurdenRow[] = members.map((m) => {
        let sharedCents = 0;
        for (const split of splits) {
            sharedCents += split[m.memberId] ?? 0;
        }
        return {
            memberId: m.memberId,
            travelCents: m.travelCents,
            lodgingCents: m.lodgingCents,
            sharedCents,
            totalCents: m.travelCents + m.lodgingCents + sharedCents,
        };
    });

    rows.sort((a, b) => b.totalCents - a.totalCents || a.memberId.localeCompare(b.memberId));

    const totalCents = rows.reduce((s, r) => s + r.totalCents, 0);
    const averageCents = rows.length > 0 ? Math.round(totalCents / rows.length) : 0;

    return {
        rows,
        totalCents,
        averageCents,
        spreadCents:
            rows.length > 0 ? rows[0].totalCents - rows[rows.length - 1].totalCents : 0,
        highestMemberId: rows.length > 0 ? rows[0].memberId : null,
        lowestMemberId: rows.length > 0 ? rows[rows.length - 1].memberId : null,
    };
}

/* --- Settle up (debt simplification) ------------------------------------- */

export interface Transfer {
    fromMemberId: string;
    toMemberId: string;
    amountCents: number;
}

export interface SettleResult {
    transfers: Transfer[];
    /**
     * How many transfers a naive per-expense settlement would have needed.
     * The UI reports "3 transfers, simplified from 9".
     */
    naiveCount: number;
}

/**
 * A recorded repayment: `fromMemberId` paid `toMemberId` outside the app.
 *
 * NOT a share. Settlements are a separate ledger of money that has already
 * moved between members; they change who still owes whom and nothing else.
 * The burden view never reads them — a repayment does not change what the
 * trip cost anyone — so invariant 3 still holds: both views derive their
 * shares from `ExpenseShare.weight` through the same `splitCents`.
 */
export interface SettlementInput {
    fromMemberId: string;
    toMemberId: string;
    amountCents: number;
}

/**
 * Every member's net position from the expenses alone: positive is owed to
 * them, negative is what they owe. Sums to zero by construction, because each
 * expense adds its whole amount to the payer and `splitCents` takes exactly
 * that amount back out across the shares.
 */
export function netBalances(expenses: ExpenseInput[]): {
    balance: Record<string, number>;
    naiveCount: number;
} {
    const balance: Record<string, number> = {};
    let naiveCount = 0;

    const touch = (id: string) => {
        if (!(id in balance)) balance[id] = 0;
    };

    for (const e of expenses) {
        const split = splitCents(e.amountCents, e.shares);
        touch(e.payerId);
        // The payer fronted the whole amount.
        balance[e.payerId] += e.amountCents;
        for (const s of e.shares) {
            touch(s.userId);
            balance[s.userId] -= split[s.userId] ?? 0;
            if (s.userId !== e.payerId) naiveCount += 1;
        }
    }

    return { balance, naiveCount };
}

/**
 * Fold recorded payments into net balances. Returns a new object.
 *
 * A payment from A to B moves A toward being owed and B toward owing, by the
 * same amount, so the balances still sum to zero whatever was recorded:
 *   - a partial payment shrinks the debt it pays toward;
 *   - an over-payment flips it, and B now owes A the excess;
 *   - a payment between two people with no debt creates one in reverse.
 * Each of these is what actually happened to the money, so none of them is
 * clamped or refused here. Non-positive or non-integer amounts are ignored —
 * the server action never writes one, and a bad row must not unbalance the
 * ledger.
 */
export function applySettlements(
    balance: Record<string, number>,
    settlements: SettlementInput[],
): Record<string, number> {
    const out: Record<string, number> = { ...balance };

    for (const s of settlements) {
        if (!Number.isSafeInteger(s.amountCents) || s.amountCents <= 0) continue;
        if (s.fromMemberId === s.toMemberId) continue;
        out[s.fromMemberId] = (out[s.fromMemberId] ?? 0) + s.amountCents;
        out[s.toMemberId] = (out[s.toMemberId] ?? 0) - s.amountCents;
    }

    return out;
}

/**
 * Match the largest creditor against the largest debtor until everything
 * clears.
 *
 * Greedy max-creditor/max-debtor is not always the true minimum-cardinality
 * solution (that problem is NP-hard), but it is optimal for the common cases,
 * never worse than n-1 transfers, and it is what the design doc specifies.
 */
export function simplifyBalances(balance: Record<string, number>): Transfer[] {
    const creditors = Object.entries(balance)
        .filter(([, v]) => v > 0)
        .map(([id, v]) => ({ id, amount: v }));
    const debtors = Object.entries(balance)
        .filter(([, v]) => v < 0)
        .map(([id, v]) => ({ id, amount: -v }));

    const transfers: Transfer[] = [];

    while (creditors.length > 0 && debtors.length > 0) {
        // Re-sort each pass: amounts change as we settle.
        creditors.sort((a, b) => b.amount - a.amount || a.id.localeCompare(b.id));
        debtors.sort((a, b) => b.amount - a.amount || a.id.localeCompare(b.id));

        const c = creditors[0];
        const d = debtors[0];
        const amount = Math.min(c.amount, d.amount);

        if (amount > 0) {
            transfers.push({
                fromMemberId: d.id,
                toMemberId: c.id,
                amountCents: amount,
            });
        }

        c.amount -= amount;
        d.amount -= amount;

        if (c.amount === 0) creditors.shift();
        if (d.amount === 0) debtors.shift();
    }

    return transfers;
}

/**
 * Net every member to a single balance, subtract what has already been repaid,
 * then simplify what is left into as few transfers as possible.
 *
 * Note this reads `splitCents` through `netBalances` — the same function the
 * burden view uses. That shared dependency is the whole point. Settlements
 * enter only after the shares have been netted, so they can never change a
 * share.
 */
export function simplifyDebts(
    expenses: ExpenseInput[],
    settlements: SettlementInput[] = [],
): SettleResult {
    const { balance, naiveCount } = netBalances(expenses);
    const transfers = simplifyBalances(applySettlements(balance, settlements));
    return { transfers, naiveCount };
}
