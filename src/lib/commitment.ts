/**
 * Commitment reads — the db half of the quorum mechanic (week 8).
 *
 * `quorum.ts` is the solver and imports nothing. This file is where its input
 * comes from: the roster's `commitmentState` joined against the `pledges`
 * table, which until now had a schema and no application code.
 *
 * THE SEAM. This split is deliberate and it has bitten the project twice
 * already (`lodging-kinds.ts`, `expense-categories.ts`). The pledge dialog is
 * a client component; importing the solver from a db-backed module would pull
 * `postgres` into the browser bundle, which typecheck, lint and the tests all
 * pass happily and only `npm run build` catches. Pure math and types live in
 * `quorum.ts`; anything that queries lives here.
 *
 * WHAT CROSSES TO THE CLIENT. `loadQuorum` returns both the raw model and the
 * redacted view. Only the redacted one may be handed to a component — design
 * doc § 4 forbids exposing who is wavering, and at 4-10 people a single named
 * threshold is enough to reconstruct the rest by elimination. The raw model
 * exists for server-side decisions (did quorum just flip?) and for the
 * reader's own row.
 *
 * Invariant 5: `loadQuorum` starts with `requireMembership`.
 * Invariant 7: queried server-side through Drizzle.
 */

import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { memberships, pledges } from "@/db/schema";
import { requireMembership } from "./auth";
import {
    attributableShortfall,
    buildQuorumModel,
    publicQuorumView,
    type PublicQuorumView,
    type QuorumMember,
    type QuorumModel,
} from "./quorum";

// Re-exported so a server caller has one obvious place to reach for either
// half, the way `lodging.ts` re-exports its kinds.
export { maxThreshold, type CommitmentState, type QuorumRole } from "./quorum";
export type { PublicQuorumView, QuorumModel } from "./quorum";

/** One pledge row, keyed by membership. */
export interface PledgeRow {
    membershipId: string;
    thresholdCount: number;
    createdAt: Date;
}

/**
 * Every pledge on a trip.
 *
 * Selected through a join on memberships so a pledge belonging to another
 * trip can never appear here — `pledges` has no tripId of its own, it hangs
 * off the membership, and that is the only thing scoping this read.
 */
export async function listPledges(tripId: string): Promise<PledgeRow[]> {
    const rows = await db
        .select({
            membershipId: pledges.membershipId,
            thresholdCount: pledges.thresholdCount,
            createdAt: pledges.createdAt,
        })
        .from(pledges)
        .innerJoin(memberships, eq(memberships.id, pledges.membershipId))
        .where(eq(memberships.tripId, tripId));

    return rows;
}

/** The viewer's own pledge, or null. Safe to send to the client. */
export async function myPledge(membershipId: string): Promise<PledgeRow | null> {
    const [row] = await db
        .select({
            membershipId: pledges.membershipId,
            thresholdCount: pledges.thresholdCount,
            createdAt: pledges.createdAt,
        })
        .from(pledges)
        .where(eq(pledges.membershipId, membershipId));

    return row ?? null;
}

/** The solver's input, assembled from a roster and the pledge rows. */
export function toQuorumMembers(
    roster: { membershipId: string; commitmentState: QuorumMember["state"] }[],
    pledgeRows: PledgeRow[],
): QuorumMember[] {
    const byMembership = new Map(pledgeRows.map((p) => [p.membershipId, p.thresholdCount]));

    return roster.map((m) => ({
        memberId: m.membershipId,
        state: m.commitmentState,
        thresholdCount: byMembership.get(m.membershipId) ?? null,
    }));
}

export interface LoadedQuorum {
    /** Full detail, including every threshold. SERVER ONLY. */
    model: QuorumModel;
    /** Thresholds stripped for everyone but the reader. Safe to send down. */
    view: PublicQuorumView;
    /** True when reporting the shortfall would name whose pledge it is. */
    shortfallIsAttributable: boolean;
    /** The reader's membership id, for the controls. */
    viewerMembershipId: string;
}

/**
 * Solve quorum for a trip, for a given reader.
 *
 * Takes the roster rather than re-reading it, because every caller already has
 * it (the overview reads it for four other cards) and a second query would be
 * a second chance for the two to disagree.
 */
export async function loadQuorum(
    tripId: string,
    roster: { membershipId: string; commitmentState: QuorumMember["state"] }[],
): Promise<LoadedQuorum> {
    const { membership } = await requireMembership(tripId);

    const pledgeRows = await listPledges(tripId);
    const model = buildQuorumModel(toQuorumMembers(roster, pledgeRows));

    return {
        model,
        view: publicQuorumView(model, membership.id),
        shortfallIsAttributable: attributableShortfall(model, membership.id),
        viewerMembershipId: membership.id,
    };
}

/**
 * Whether quorum is met for a trip, computed from scratch.
 *
 * This exists for the write path: an action needs to know whether its write
 * *changed* the answer, which means solving before and after. It takes the
 * membership ids it is allowed to look at so a caller inside a transaction
 * can pass the rows it already holds.
 */
export async function quorumIsMet(tripId: string): Promise<boolean> {
    const roster = await db
        .select({
            membershipId: memberships.id,
            commitmentState: memberships.commitmentState,
        })
        .from(memberships)
        .where(eq(memberships.tripId, tripId));

    const pledgeRows = await listPledges(tripId);
    return buildQuorumModel(toQuorumMembers(roster, pledgeRows)).met;
}

/**
 * Drop pledge rows for memberships that are no longer `pledged`.
 *
 * A pledge and a commitment state are two columns that can disagree: marking
 * yourself committed while a "if 3 others do" row survives would leave the
 * solver counting a condition the member has already resolved. The actions
 * call this so the two cannot drift.
 */
export async function clearPledges(membershipIds: string[]): Promise<void> {
    if (membershipIds.length === 0) return;
    await db.delete(pledges).where(inArray(pledges.membershipId, membershipIds));
}

/** A membership, confirmed to belong to this trip. Null when it does not. */
export async function membershipInTrip(tripId: string, membershipId: string) {
    const [row] = await db
        .select({ id: memberships.id, userId: memberships.userId })
        .from(memberships)
        .where(and(eq(memberships.id, membershipId), eq(memberships.tripId, tripId)));

    return row ?? null;
}
