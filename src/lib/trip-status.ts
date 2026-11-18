/**
 * The trip list's per-trip summary, as words. Pure: `now` is passed in.
 *
 * Every state is text (invariant 6); the card pairs it with an icon. Money
 * comes from the settle-up solver's net positions, never a second formula.
 */

import { deadlineStatus, money } from "./format";
import { simplifyDebts, type ExpenseInput } from "./burden";

export interface MoneyPosition {
    /** Positive: owed to the viewer. Negative: the viewer owes. */
    netCents: number;
    text: string;
    kind: "owe" | "owed" | "square" | "none";
}

/**
 * The viewer's net position across a trip's expenses.
 *
 * Reads `simplifyDebts`, the same solver the settle-up screen uses, and sums
 * the transfers involving the viewer. `viewerId` must be whatever id the
 * expenses key people by (user ids on the trip list).
 *
 * Recorded settlements are not subtracted here: pass the result through
 * `netAfterSettlements`.
 */
export function viewerNetCents(expenses: ExpenseInput[], viewerId: string): number {
    const { transfers } = simplifyDebts(expenses);
    let net = 0;
    for (const t of transfers) {
        if (t.toMemberId === viewerId) net += t.amountCents;
        if (t.fromMemberId === viewerId) net -= t.amountCents;
    }
    return net;
}

/** Adjust a net position for repayments already recorded. */
export function netAfterSettlements(
    netCents: number,
    viewerId: string,
    settlements: { fromUserId: string; toUserId: string; amountCents: number }[],
): number {
    let net = netCents;
    for (const s of settlements) {
        // The viewer paid someone: they owe that much less.
        if (s.fromUserId === viewerId) net += s.amountCents;
        // Someone paid the viewer: they are owed that much less.
        if (s.toUserId === viewerId) net -= s.amountCents;
    }
    return net;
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
