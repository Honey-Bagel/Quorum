/**
 * The trip list's data: one summary per trip, built from a handful of batched
 * queries rather than the overview's full per-trip load.
 *
 * Seven queries total however many trips there are. Quorum comes from
 * `buildQuorumModel`, the money position from `simplifyDebts` (the settle-up
 * solver) minus recorded settlements, so nothing here is a second formula.
 *
 * Starts with `requireUser` and only ever reads trips the user has a
 * membership in (invariant 5): every other table is filtered by those trip ids.
 */

import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
    expenseShares,
    expenses,
    lodging,
    memberships,
    pledges,
    segments,
    settlements,
    trips,
} from "@/db/schema";
import { requireUser } from "./auth";
import type { ExpenseInput } from "./burden";
import { isExampleCode } from "./example-seed";
import { buildQuorumModel } from "./quorum";
import {
    deadlineText,
    missingSetup,
    moneyPosition,
    quorumText,
    viewerNetCents,
    type DeadlineText,
    type MoneyPosition,
} from "./trip-status";

export interface TripSummary {
    id: string;
    name: string;
    destination: string;
    startDate: string | null;
    endDate: string | null;
    role: "organizer" | "member";
    archived: boolean;
    isExample: boolean;
    quorum: { text: string; met: boolean };
    deadline: DeadlineText | null;
    money: MoneyPosition;
    /** The next thing the viewer has to add, or null when they are set up. */
    setup: string | null;
}

export async function listTripSummaries(): Promise<TripSummary[]> {
    const user = await requireUser();
    // The clock is read here, in a data function, not during render.
    const now = Date.now();

    const mine = await db
        .select({
            id: trips.id,
            name: trips.name,
            destination: trips.destination,
            startDate: trips.startDate,
            endDate: trips.endDate,
            decisionDeadline: trips.decisionDeadline,
            currency: trips.currency,
            archivedAt: trips.archivedAt,
            inviteCode: trips.inviteCode,
            membershipId: memberships.id,
            role: memberships.role,
        })
        .from(memberships)
        .innerJoin(trips, eq(trips.id, memberships.tripId))
        .where(eq(memberships.userId, user.id))
        .orderBy(trips.startDate, trips.createdAt);

    if (mine.length === 0) return [];

    const tripIds = mine.map((t) => t.id);
    const myMembershipIds = mine.map((t) => t.membershipId);

    const [roster, pledgeRows, journeyRows, lodgingRows, expenseRows, shareRows, settlementRows] =
        await Promise.all([
            db
                .select({
                    tripId: memberships.tripId,
                    id: memberships.id,
                    state: memberships.commitmentState,
                })
                .from(memberships)
                .where(inArray(memberships.tripId, tripIds)),
            db
                .select({
                    membershipId: pledges.membershipId,
                    thresholdCount: pledges.thresholdCount,
                })
                .from(pledges)
                .innerJoin(memberships, eq(memberships.id, pledges.membershipId))
                .where(inArray(memberships.tripId, tripIds)),
            db
                .selectDistinct({ membershipId: segments.membershipId })
                .from(segments)
                .where(inArray(segments.membershipId, myMembershipIds)),
            db
                .selectDistinct({ membershipId: lodging.membershipId })
                .from(lodging)
                .where(inArray(lodging.membershipId, myMembershipIds)),
            db
                .select({
                    id: expenses.id,
                    tripId: expenses.tripId,
                    payerId: expenses.payerId,
                    amountCents: expenses.amountCents,
                })
                .from(expenses)
                .where(inArray(expenses.tripId, tripIds)),
            db
                .select({
                    expenseId: expenseShares.expenseId,
                    userId: expenseShares.userId,
                    weight: expenseShares.weight,
                })
                .from(expenseShares)
                .innerJoin(expenses, eq(expenses.id, expenseShares.expenseId))
                .where(inArray(expenses.tripId, tripIds)),
            db
                .select({
                    tripId: settlements.tripId,
                    fromUserId: settlements.fromUserId,
                    toUserId: settlements.toUserId,
                    amountCents: settlements.amountCents,
                })
                .from(settlements)
                .where(inArray(settlements.tripId, tripIds)),
        ]);

    const thresholdByMembership = new Map(pledgeRows.map((p) => [p.membershipId, p.thresholdCount]));
    const hasJourney = new Set(journeyRows.map((r) => r.membershipId));
    const hasLodging = new Set(lodgingRows.map((r) => r.membershipId));

    const rosterByTrip = groupBy(roster, (r) => r.tripId);
    const expensesByTrip = groupBy(expenseRows, (e) => e.tripId);
    const sharesByExpense = groupBy(shareRows, (s) => s.expenseId);
    const settlementsByTrip = groupBy(settlementRows, (s) => s.tripId);

    return mine.map((t) => {
        const members = rosterByTrip.get(t.id) ?? [];
        const model = buildQuorumModel(
            members.map((m) => ({
                memberId: m.id,
                state: m.state,
                thresholdCount: thresholdByMembership.get(m.id) ?? null,
            })),
        );

        const tripExpenses = expensesByTrip.get(t.id) ?? [];
        const inputs: ExpenseInput[] = tripExpenses.map((e) => ({
            id: e.id,
            payerId: e.payerId,
            amountCents: e.amountCents,
            shares: (sharesByExpense.get(e.id) ?? []).map((s) => ({
                userId: s.userId,
                weight: s.weight,
            })),
        }));

        // Same pipeline as the settle-up screen: net from the shares, then
        // recorded repayments applied. Ids are user ids throughout here.
        const net = viewerNetCents(
            inputs,
            user.id,
            (settlementsByTrip.get(t.id) ?? []).map((s) => ({
                fromMemberId: s.fromUserId,
                toMemberId: s.toUserId,
                amountCents: s.amountCents,
            })),
        );

        return {
            id: t.id,
            name: t.name,
            destination: t.destination,
            startDate: t.startDate,
            endDate: t.endDate,
            role: t.role,
            archived: t.archivedAt !== null,
            isExample: isExampleCode(t.inviteCode),
            quorum: { text: quorumText(model.setSize, model.total), met: model.met },
            deadline: deadlineText(t.decisionDeadline, now),
            money: moneyPosition(net, t.currency, tripExpenses.length > 0),
            setup: missingSetup({
                hasJourney: hasJourney.has(t.membershipId),
                hasLodging: hasLodging.has(t.membershipId),
            }),
        };
    });
}

function groupBy<T>(rows: T[], key: (row: T) => string): Map<string, T[]> {
    const out = new Map<string, T[]>();
    for (const row of rows) {
        const k = key(row);
        const list = out.get(k);
        if (list) list.push(row);
        else out.set(k, [row]);
    }
    return out;
}
