/**
 * The overview dashboard's view model.
 *
 * Composition, not new math: `solveOverlap` via `buildTimeline`, `computeBurden`
 * and the roster all already exist and are tested. This file assembles them
 * into the four stat cards and the cost list the comp draws, and is careful
 * about one thing throughout — saying when a figure is incomplete rather than
 * printing a confident number built from half the data.
 *
 * Invariant 1: every money value here is integer cents, straight from the
 * solvers. Nothing divides outside `splitCents`.
 */

import { computeBurden, type BurdenResult, type ExpenseInput, type MemberCostInput } from "./burden";
import type { JourneyRow } from "./timeline";
import type { MemberLodging } from "./lodging-kinds";
import { lodgingCentsByMember, lodgingUnreported } from "./lodging-kinds";
import type { TripMember } from "./trips";

/* --- Cost ---------------------------------------------------------------- */

export interface CostRow {
    membershipId: string;
    displayName: string;
    colorIndex: number;
    travelCents: number;
    lodgingCents: number;
    /** Weighted share of the trip's shared expenses, from `splitCents`. */
    sharedCents: number;
    totalCents: number;
    /** Fraction of the largest total, for the bar width. 0-1. */
    barFraction: number;
    /** True when this member has costs nobody has entered yet. */
    incomplete: boolean;
}

export interface CostModel {
    rows: CostRow[];
    burden: BurdenResult;
    spreadCents: number;
    highestName: string | null;
    lowestName: string | null;
    /** Members with a journey but no cost, or no lodging answer. */
    incompleteNames: string[];
    /** True once at least one member has reported any cost at all. */
    hasAnyCost: boolean;
    /** True once the trip has at least one shared expense counting here. */
    hasSharedExpenses: boolean;
}

/**
 * Cost per person: travel, separately-paid lodging, and shared expenses.
 *
 * As promised in week 4, the shape did not change when expenses arrived — only
 * the input did. `expenses` was `[]` until week 5 and is now the trip's real
 * list, mapped to membership ids by `toBurdenExpenses`.
 *
 * Every shared figure here comes from `computeBurden`, which reads
 * `ExpenseShare.weight` through `splitCents`. The settle-up screen calls
 * `simplifyDebts` in the same module against the same weights, which is what
 * keeps the two from disagreeing (invariant 3).
 */
export function buildCostModel(
    members: TripMember[],
    journeys: JourneyRow[],
    lodgingRows: MemberLodging[],
    expenses: ExpenseInput[] = [],
): CostModel {
    const journeyByMember = new Map(journeys.map((j) => [j.membershipId, j]));
    const lodgingCents = lodgingCentsByMember(lodgingRows);
    const unreportedLodging = new Set(
        lodgingUnreported(lodgingRows).map((r) => r.membershipId),
    );

    const inputs: MemberCostInput[] = members.map((m) => ({
        memberId: m.membershipId,
        travelCents: journeyByMember.get(m.membershipId)?.totalCostCents ?? 0,
        lodgingCents: lodgingCents[m.membershipId] ?? 0,
    }));

    const burden = computeBurden(inputs, expenses);

    const byMember = new Map(members.map((m) => [m.membershipId, m]));
    const maxTotal = Math.max(0, ...burden.rows.map((r) => r.totalCents));

    const rows: CostRow[] = burden.rows.map((r) => {
        const member = byMember.get(r.memberId);
        const journey = journeyByMember.get(r.memberId);

        return {
            membershipId: r.memberId,
            displayName: member?.displayName ?? "Member",
            colorIndex: member?.colorIndex ?? 1,
            travelCents: r.travelCents,
            lodgingCents: r.lodgingCents,
            sharedCents: r.sharedCents,
            totalCents: r.totalCents,
            barFraction: maxTotal > 0 ? r.totalCents / maxTotal : 0,
            incomplete: Boolean(journey?.missingCost) || unreportedLodging.has(r.memberId),
        };
    });

    const nameOf = (id: string | null) =>
        id ? (byMember.get(id)?.displayName ?? null) : null;

    return {
        rows,
        burden,
        spreadCents: burden.spreadCents,
        highestName: nameOf(burden.highestMemberId),
        lowestName: nameOf(burden.lowestMemberId),
        incompleteNames: rows.filter((r) => r.incomplete).map((r) => r.displayName),
        hasAnyCost: rows.some((r) => r.totalCents > 0),
        hasSharedExpenses: expenses.length > 0,
    };
}

/* --- Commitment ---------------------------------------------------------- */

/**
 * WEEK 8: `buildCommitmentModel` was retired, not extended.
 *
 * The note that stood here said the card counted commitment states because
 * `pledges` was empty, and that week 8 would "add the threshold rather than
 * replace the card". The card was indeed not replaced — it is still the Quorum
 * card in the same grid cell, still showing the same counts underneath. But
 * the *model* behind it was replaced, because the counts it computed turned
 * out to be a strict subset of what the quorum solver already returns.
 *
 * Keeping both would have meant two places the same figures are derived, from
 * the same roster, by different code — which is exactly the failure mode
 * invariant 3 exists to prevent for money. `publicQuorumView` in
 * `src/lib/quorum.ts` is now the one source: it carries `committedCount`,
 * `pledgeCount`, `interestedCount`, `outCount` and `total` alongside the
 * threshold, already redacted for the client.
 *
 * `buildCostModel` above is untouched. See `src/lib/commitment.ts` for the
 * read layer and `src/components/QuorumCard.tsx` for the card.
 */
