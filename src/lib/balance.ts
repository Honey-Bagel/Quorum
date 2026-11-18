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
    type SettlementInput,
} from "./burden";
import { paypalPayUrl, venmoPayUrl } from "./pay-links";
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
    /** The user id behind the membership — what `settlements` rows store. */
    userId?: string;
    /** True for the stand-in for someone no longer on the roster. */
    isFormer?: boolean;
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
                userId: m.userId,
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
        isFormer: true,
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
    /**
     * Links to the payee's own payment page, only when the viewer is the one
     * paying and the payee has a handle. The app never moves money itself.
     */
    payLinks: { venmo: string | null; paypal: string | null };
}

/** A payment someone recorded, as the settle-up list renders it. */
export interface PaymentRow {
    id: string;
    from: BalancePerson;
    to: BalancePerson;
    amountCents: number;
    note: string | null;
    /** Preformatted server-side in the trip's zone — invariant 2. */
    dateLabel: string;
    recordedByName: string;
}

/** A recorded settlement, membership-keyed, as the page hands it in. */
export interface RecordedSettlement extends SettlementInput {
    id: string;
    note: string | null;
    dateLabel: string;
    recordedByName: string;
}

/** Payment handles by membership id. Raw — `pay-links.ts` validates them. */
export type PayHandles = Map<string, { venmo: string | null; paypal: string | null }>;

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
    /** Recorded payments, in the order the page handed them in (newest first). */
    payments: PaymentRow[];
}

/**
 * Who pays whom, from `simplifyDebts`, after any recorded payments.
 *
 * `expenses` must be membership-keyed — `toBurdenExpenses(rows, roster)`, the
 * same value `buildCostModel` receives. See the seam note at the top. So must
 * `settlements` — `toSettlementInputs(rows, roster)`.
 *
 * Settlements are a separate ledger of money that has already changed hands.
 * They reduce what is still owed and nothing else: the burden above is built
 * from the expenses alone, so a repayment can never change what the trip
 * cost anyone (invariant 3 — shares still come only from the weights).
 */
export function buildSettleModel(
    expenses: ExpenseInput[],
    people: Map<string, BalancePerson>,
    viewerMembershipId: string,
    options: {
        settlements?: RecordedSettlement[];
        payHandles?: PayHandles;
        currency?: string;
        /** The payment note a pay link pre-fills, e.g. the trip name. */
        payNote?: string;
    } = {},
): SettleModel {
    const settlements = options.settlements ?? [];
    const currency = options.currency ?? "USD";
    const { transfers, naiveCount } = simplifyDebts(expenses, settlements);
    const person = (id: string) => people.get(id) ?? unknownPerson(id);

    const rows: TransferRow[] = transfers.map((t) => {
        const viewerPays = t.fromMemberId === viewerMembershipId;
        const handles = viewerPays ? options.payHandles?.get(t.toMemberId) : undefined;

        return {
            from: person(t.fromMemberId),
            to: person(t.toMemberId),
            amountCents: t.amountCents,
            involvesViewer:
                t.fromMemberId === viewerMembershipId || t.toMemberId === viewerMembershipId,
            payLinks: {
                venmo: handles
                    ? venmoPayUrl({
                          handle: handles.venmo,
                          amountMinor: t.amountCents,
                          currency,
                          note: options.payNote ?? "Trip settle-up",
                      })
                    : null,
                paypal: handles
                    ? paypalPayUrl({ handle: handles.paypal, amountMinor: t.amountCents, currency })
                    : null,
            },
        };
    });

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
        // Expenses exist but nothing is owed: everyone paid their own share,
        // the payments already cancel, or every debt has been repaid. That is
        // a real, reportable state and reads very differently from "no
        // expenses yet".
        allSquare: expenses.length > 0 && transfers.length === 0,
        payments: settlements.map((p) => ({
            id: p.id,
            from: person(p.fromMemberId),
            to: person(p.toMemberId),
            amountCents: p.amountCents,
            note: p.note,
            dateLabel: p.dateLabel,
            recordedByName: p.recordedByName,
        })),
    };
}

/**
 * Settlement rows as `simplifyDebts` wants them — the same seam
 * `toBurdenExpenses` crosses. `settlements` store user ids; the solver keys on
 * membership ids. Someone no longer on the roster keeps their raw user id,
 * exactly as `toBurdenExpenses` keeps a former member who paid, so a payment
 * to them still nets against what is owed to them.
 */
export function toSettlementInputs<T extends { fromUserId: string; toUserId: string }>(
    rows: T[],
    roster: { membershipId: string; userId: string }[],
): (Omit<T, "fromUserId" | "toUserId"> & { fromMemberId: string; toMemberId: string })[] {
    const membershipByUser = new Map(roster.map((r) => [r.userId, r.membershipId]));
    return rows.map(({ fromUserId, toUserId, ...rest }) => ({
        ...rest,
        fromMemberId: membershipByUser.get(fromUserId) ?? fromUserId,
        toMemberId: membershipByUser.get(toUserId) ?? toUserId,
    }));
}

/* --- Rebalance drift ----------------------------------------------------- */

export interface RebalanceDrift {
    /** Expenses logged after the last "Apply to expenses". */
    count: number;
    /** "3 Nov" — when the last rebalance was applied, in the trip's zone. */
    sinceLabel: string;
}

/**
 * How many expenses were logged after the last applied rebalance.
 *
 * A new expense starts at weight 1 for everyone on it, so it is split evenly
 * whatever the group chose for the rest. That is not wrong — the app never
 * re-applies a rebalance on its own — but it is worth saying, with its
 * effect, so nobody assumes the adjustment covers it.
 */
export function countSinceRebalance(createdAts: Date[], lastRebalancedAt: Date | null): number {
    if (!lastRebalancedAt) return 0;
    const cutoff = lastRebalancedAt.getTime();
    return createdAts.filter((d) => d.getTime() > cutoff).length;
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
    /** ISO 4217 code every `*Cents` figure here is in. */
    currency: string;
    /** Null when there is no applied rebalance or nothing was added since. */
    drift: RebalanceDrift | null;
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
    currency = "USD",
    tripName = "",
    settlements = [],
    payHandles,
    drift = null,
}: {
    members: TripMember[];
    viewerUserId: string;
    viewerMembershipId: string;
    memberInputs: MemberCostInput[];
    /** Membership-keyed. `toBurdenExpenses(rows, roster)`. */
    expenses: ExpenseInput[];
    incompleteNames: string[];
    currency?: string;
    tripName?: string;
    /** Membership-keyed. `toSettlementInputs(rows, roster)`. */
    settlements?: RecordedSettlement[];
    /** Keyed by membership id. */
    payHandles?: PayHandles;
    drift?: RebalanceDrift | null;
}): BalanceModel {
    const people = peopleByMembership(members, viewerUserId);
    const burden = computeBurden(memberInputs, expenses);

    return {
        people: [...people.values()],
        memberInputs,
        expenses,
        burden,
        chart: buildBurdenChart(burden, people),
        settle: buildSettleModel(expenses, people, viewerMembershipId, {
            settlements,
            payHandles,
            currency,
            payNote: tripName || undefined,
        }),
        totalCents: burden.totalCents,
        spreadCents: burden.spreadCents,
        hasSharedExpenses: expenses.length > 0,
        incompleteNames,
        viewerMembershipId,
        currency,
        drift: drift && drift.count > 0 ? drift : null,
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
