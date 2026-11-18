/**
 * The trip list's per-trip summary, as words. Pure: `now` is passed in.
 *
 * Every state is text (invariant 6); the card pairs it with an icon. Money
 * comes from the settle-up solver's net positions, never a second formula.
 */

import { deadlineStatus, money } from "./format";
import {
    applySettlements,
    netBalances,
    type ExpenseInput,
    type SettlementInput,
} from "./burden";

export interface MoneyPosition {
    /** Positive: owed to the viewer. Negative: the viewer owes. */
    netCents: number;
    text: string;
    kind: "owe" | "owed" | "square" | "none";
}

/**
 * The viewer's net position across a trip's expenses.
 *
 * Runs the same two steps the settle-up screen does before simplifying —
 * `netBalances` from the shares, then `applySettlements` for recorded
 * repayments — and reads the viewer's entry. Simplification preserves every
 * net position, so this equals the sum of the viewer's settle-up transfers
 * without a second formula. `viewerId` and the settlement ids must be
 * whatever id the expenses key people by (user ids on the trip list).
 */
export function viewerNetCents(
    expenses: ExpenseInput[],
    viewerId: string,
    settlements: SettlementInput[] = [],
): number {
    const { balance } = netBalances(expenses);
    return applySettlements(balance, settlements)[viewerId] ?? 0;
}

export function moneyPosition(
    netCents: number,
    currency: string,
    hasExpenses: boolean,
): MoneyPosition {
    if (!hasExpenses) return { netCents: 0, text: "No expenses yet", kind: "none" };
    if (netCents < 0) {
        return { netCents, text: `You owe ${money(-netCents, { currency })}`, kind: "owe" };
    }
    if (netCents > 0) {
        return { netCents, text: `You're owed ${money(netCents, { currency })}`, kind: "owed" };
    }
    return { netCents: 0, text: "All square", kind: "square" };
}

export function quorumText(inCount: number, memberCount: number): string {
    return `${inCount} of ${memberCount} in`;
}

export interface DeadlineText {
    text: string;
    state: "upcoming" | "today" | "passed";
}

export function deadlineText(deadline: Date | null, now: Date | number): DeadlineText | null {
    if (!deadline) return null;
    const s = deadlineStatus(deadline, now);
    if (s.state === "passed") return { text: "Deadline passed", state: "passed" };
    if (s.state === "today") return { text: "Decide today", state: "today" };
    return {
        text: `Decide in ${s.days} ${s.days === 1 ? "day" : "days"}`,
        state: "upcoming",
    };
}

/** What the viewer still has to add, most important first. Null when set up. */
export function missingSetup(p: { hasJourney: boolean; hasLodging: boolean }): string | null {
    if (!p.hasJourney) return "Add your journey";
    if (!p.hasLodging) return "Set your lodging";
    return null;
}
