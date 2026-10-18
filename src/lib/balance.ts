/**
 * The Balance screen's view model — week 6 (settle-up) and week 7 (burden +
 * rebalancing), which the user asked to build together.
 *
 * Composition, not new math. `computeBurden` and `simplifyDebts` are written
 * and tested in `burden.ts`, and `previewRebalance` in `rebalance.ts`. Nothing
 * here divides money, nets a balance, or decides a weight. This file turns
 * what those solvers return into rows carrying the names, colours and
 * percentages the comp draws.
 *
 * THE SEAM (invariant 3, and the one thing easy to get wrong here):
 * `simplifyDebts` and `computeBurden` both key on whatever id the
 * `ExpenseInput.shares` carry. The page feeds them `toBurdenExpenses(...)`,
 * so that id is a *membership* id — the same key `buildCostModel` uses on the
 * overview. Passing raw user ids would produce transfers keyed to the wrong
 * thing and a burden list that silently disagreed with the dashboard's. Every
 * function here takes membership-keyed input and says so.
 *
 * Invariant 1: every money value is integer cents, straight from the solvers.
 * Invariant 6: every percentage this file computes is for a bar that also
 * prints its figure as text. The bar is never the only carrier.
 */

import {
    computeBurden,
    simplifyDebts,
    type BurdenResult,
    type BurdenRow,
    type ExpenseInput,
    type MemberCostInput,
} from "./burden";
import type { TripMember } from "./trips";

/* --- People -------------------------------------------------------------- */

/** A roster member as every row on this screen needs them. */
export interface BalancePerson {
    membershipId: string;
    displayName: string;
    /** "Maya Chen" -> "Maya". The chart's name column is narrow. */
    firstName: string;
    colorIndex: number;
    isViewer: boolean;
}

export function firstNameOf(displayName: string): string {
    return displayName.trim().split(/\s+/)[0] || displayName;
}

function peopleByMembership(
    members: TripMember[],
    viewerUserId: string,
): Map<string, BalancePerson> {
    return new Map(
        members.map((m) => [
            m.membershipId,
            {
                membershipId: m.membershipId,
                displayName: m.displayName,
                firstName: firstNameOf(m.displayName),
                colorIndex: m.colorIndex,
                isViewer: m.userId === viewerUserId,
            },
        ]),
    );
}

/**
 * The stand-in for a member who has left the trip but still appears in a
 * solver's output. `toBurdenExpenses` already drops shares belonging to
 * non-members, so this should be unreachable from the page — it exists so a
 * lookup miss renders a readable row instead of throwing or printing
 * "undefined" at someone mid-demo.
 */
function unknownPerson(membershipId: string): BalancePerson {
    return {
        membershipId,
        displayName: "Former member",
        firstName: "Former member",
        colorIndex: 1,
        isViewer: false,
    };
}

/* --- Burden chart -------------------------------------------------------- */

export interface BurdenChartRow {
    person: BalancePerson;
    travelCents: number;
    lodgingCents: number;
    sharedCents: number;
    totalCents: number;
    /** Width of the whole bar as a fraction of the largest total, 0-1. */
    barFraction: number;
    /** Segment widths as fractions of *this row's* total, 0-1. They sum to 1. */
    travelFraction: number;
    lodgingFraction: number;
    sharedFraction: number;
}

export interface BurdenChartModel {
    rows: BurdenChartRow[];
    totalCents: number;
    averageCents: number;
    spreadCents: number;
    /** Where the average sits on the same scale as the bars, 0-1. */
    averageFraction: number;
    highest: BalancePerson | null;
    lowest: BalancePerson | null;
    /** True once anyone has any cost at all — otherwise the chart is empty. */
    hasAnyCost: boolean;
}

/**
 * Segment widths for one row.
 *
 * A row whose total is zero has no meaningful proportions; it gets three zeros
 * rather than a division by zero. The row still renders — a member with no
 * costs entered is a real state the screen should show, not hide.
 */
function segmentFractions(row: BurdenRow) {
    if (row.totalCents <= 0) {
        return { travelFraction: 0, lodgingFraction: 0, sharedFraction: 0 };
    }
    return {
        travelFraction: row.travelCents / row.totalCents,
        lodgingFraction: row.lodgingCents / row.totalCents,
        sharedFraction: row.sharedCents / row.totalCents,
    };
}

/**
 * Turn a `BurdenResult` into the chart's rows.
 *
 * Takes the result rather than computing it, so the "current" and "rebalanced"
 * views can render the same way from two different solver outputs — which is
 * exactly what the comp's segmented toggle does.
 */
export function buildBurdenChart(
    burden: BurdenResult,
    people: Map<string, BalancePerson>,
): BurdenChartModel {
    const maxTotal = Math.max(0, ...burden.rows.map((r) => r.totalCents));
    const person = (id: string) => people.get(id) ?? unknownPerson(id);

    const rows: BurdenChartRow[] = burden.rows.map((r) => ({
        person: person(r.memberId),
        travelCents: r.travelCents,
        lodgingCents: r.lodgingCents,
        sharedCents: r.sharedCents,
        totalCents: r.totalCents,
        barFraction: maxTotal > 0 ? r.totalCents / maxTotal : 0,
        ...segmentFractions(r),
    }));

    return {
        rows,
        totalCents: burden.totalCents,
        averageCents: burden.averageCents,
        spreadCents: burden.spreadCents,
        averageFraction: maxTotal > 0 ? burden.averageCents / maxTotal : 0,
        highest: burden.highestMemberId ? person(burden.highestMemberId) : null,
        lowest: burden.lowestMemberId ? person(burden.lowestMemberId) : null,
        hasAnyCost: maxTotal > 0,
    };
}

/* --- Settle up ----------------------------------------------------------- */

export interface TransferRow {
    from: BalancePerson;
    to: BalancePerson;
    amountCents: number;
    /** True when the signed-in reader is on either end of this transfer. */
    involvesViewer: boolean;
}

export interface SettleModel {
    transfers: TransferRow[];
    /** Transfers a naive per-expense settlement would have needed. */
    naiveCount: number;
    /** What the viewer owes out, in cents, across all transfers. */
    viewerOwesCents: number;
    /** What the viewer is owed, in cents. */
    viewerOwedCents: number;
    /** True when there are expenses but every balance already nets to zero. */
    allSquare: boolean;
}

/**
 * Who pays whom, from `simplifyDebts`.
 *
 * `expenses` must be membership-keyed — `toBurdenExpenses(rows, roster)`, the
 * same value `buildCostModel` receives. See the seam note at the top.
 *
 * Note this is a *derived* view: there is no `settlements` table and no "mark
 * as paid" control in the comp. It recomputes from the expense rows every
 * time and stores nothing, which means a transfer disappears when the
 * expenses that created it change — correct, since the debt itself changed.
 */
export function buildSettleModel(
    expenses: ExpenseInput[],
    people: Map<string, BalancePerson>,
    viewerMembershipId: string,
): SettleModel {
    const { transfers, naiveCount } = simplifyDebts(expenses);
    const person = (id: string) => people.get(id) ?? unknownPerson(id);

    const rows: TransferRow[] = transfers.map((t) => ({
        from: person(t.fromMemberId),
        to: person(t.toMemberId),
        amountCents: t.amountCents,
        involvesViewer:
            t.fromMemberId === viewerMembershipId || t.toMemberId === viewerMembershipId,
    }));

    let viewerOwesCents = 0;
    let viewerOwedCents = 0;
    for (const t of transfers) {
        if (t.fromMemberId === viewerMembershipId) viewerOwesCents += t.amountCents;
        if (t.toMemberId === viewerMembershipId) viewerOwedCents += t.amountCents;
    }

    return {
        transfers: rows,
        naiveCount,
        viewerOwesCents,
        viewerOwedCents,
        // Expenses exist but nothing is owed: everyone paid their own share, or
        // the payments already cancel. That is a real, reportable state and
        // reads very differently from "no expenses yet".
        allSquare: expenses.length > 0 && transfers.length === 0,
    };
}

/* --- The page ------------------------------------------------------------ */

export interface BalanceModel {
    people: BalancePerson[];
    /** Membership-keyed solver inputs, handed to the client for live preview. */
    memberInputs: MemberCostInput[];
    expenses: ExpenseInput[];
    burden: BurdenResult;
    chart: BurdenChartModel;
    settle: SettleModel;
    /** Trip-wide total: travel + separately-paid lodging + shared expenses. */
    totalCents: number;
    spreadCents: number;
    hasSharedExpenses: boolean;
    /** Members with a journey cost or lodging answer still missing. */
    incompleteNames: string[];
    viewerMembershipId: string;
}

/**
 * Assemble the whole screen.
 *
 * `memberInputs` and `expenses` are carried through to the client because the
 * rebalance slider recomputes `previewRebalance` on every drag frame, and a
 * round trip per frame would make the dial feel broken. Both `burden.ts` and
 * `rebalance.ts` are pure modules with no `@/db` import, so shipping them to
 * the browser is safe — the seam that matters (`toBurdenExpenses`) has already
 * been crossed server-side, and what the client receives is opaque membership
 * ids and integer cents.
 */
export function buildBalanceModel({
    members,
    viewerUserId,
    viewerMembershipId,
    memberInputs,
    expenses,
    incompleteNames,
}: {
    members: TripMember[];
    viewerUserId: string;
    viewerMembershipId: string;
    memberInputs: MemberCostInput[];
    /** Membership-keyed. `toBurdenExpenses(rows, roster)`. */
    expenses: ExpenseInput[];
    incompleteNames: string[];
}): BalanceModel {
    const people = peopleByMembership(members, viewerUserId);
    const burden = computeBurden(memberInputs, expenses);

    return {
        people: [...people.values()],
        memberInputs,
        expenses,
        burden,
        chart: buildBurdenChart(burden, people),
        settle: buildSettleModel(expenses, people, viewerMembershipId),
        totalCents: burden.totalCents,
        spreadCents: burden.spreadCents,
        hasSharedExpenses: expenses.length > 0,
        incompleteNames,
        viewerMembershipId,
    };
}

/* --- Rebalance labels ---------------------------------------------------- */

/**
 * The slider's labelled stops, from mockups/assets/quorum.js `rebalance.steps`.
 *
 * The dial itself is continuous 0..1 in `previewRebalance`; these are the three
 * positions the comp's range input snaps to, with the wording the comp uses.
 * Kept here rather than in the client component so the copy sits beside the
 * model it describes.
 */
export const REBALANCE_STOPS = [
    {
        amount: 0,
        label: "Split evenly",
        note: "Shared costs divide equally, regardless of what anyone spent getting here.",
    },
    {
        amount: 0.5,
        label: "Partly adjusted",
        note: "Shifts shared-expense weights toward people who spent less getting here.",
    },
    {
        amount: 1,
        label: "Equal burden",
        note: "Shared costs shift until the trip has cost everyone the same, as far as the money allows.",
    },
] as const;
