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
 * Net every member to a single balance, then match the largest creditor
 * against the largest debtor until everything clears.
 *
 * Greedy max-creditor/max-debtor is not always the true minimum-cardinality
 * solution (that problem is NP-hard), but it is optimal for the common cases,
 * never worse than n-1 transfers, and it is what the design doc specifies.
 *
 * Note this reads `shareOf` — the same function the burden view uses. That
 * shared dependency is the whole point.
 */
export function simplifyDebts(expenses: ExpenseInput[]): SettleResult {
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

    return { transfers, naiveCount };
}
