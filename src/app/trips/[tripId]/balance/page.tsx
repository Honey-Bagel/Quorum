/**
 * Balance — settle-up (week 6) and the burden view with rebalancing (week 7),
 * which the user asked to build together.
 *
 * Ported from mockups/balance.html. This page is composition: `computeBurden`,
 * `simplifyDebts` and `previewRebalance` are written and tested, and nothing
 * here divides money, nets a balance or picks a weight.
 *
 * THE SEAM, and the one thing on this page that would be wrong in a way no
 * type would catch: `simplifyDebts` and `computeBurden` key on whatever id the
 * shares carry, and they must be membership ids — the same key the dashboard's
 * `buildCostModel` uses. `toBurdenExpenses(rows, roster)` is what converts
 * them. Handing either solver raw user ids would produce a burden list and a
 * transfer list that both looked plausible and silently disagreed with the
 * overview (invariant 3).
 *
 * Invariant 5: the layout already ran `requireMembership`, and every read here
 * runs it again through its own data function rather than trusting the caller.
 *
 * Settlements cross the same seam: `settlements` rows store user ids, and
 * `toSettlementInputs(rows, roster)` maps them to membership ids before they
 * reach `simplifyDebts`. They change settle-up only — the burden is built from
 * the expenses alone.
 *
 * The comp's header comment points `SettleUpList` at `lib/settle.ts`. That file
 * does not exist and should not: `simplifyDebts` lives in `burden.ts` beside
 * `computeBurden` precisely so the two cannot drift, which is what invariant 3
 * is for. The comment predates that decision.
 */

import { getTripContext } from "@/lib/trips";
import { listJourneys } from "@/lib/journeys";
import { listLodging, lodgingCentsByMember, lodgingUnreported } from "@/lib/lodging";
import { listExpenses, toBurdenExpenses } from "@/lib/expenses";
import { buildBalanceModel, countSinceRebalance, toSettlementInputs } from "@/lib/balance";
import { listPayHandles, listSettlements } from "@/lib/settlements";
import { inZone } from "@/lib/format";
import type { MemberCostInput } from "@/lib/burden";
import { BalanceScreen } from "@/components/BalanceScreen";

export const metadata = { title: "Balance" };

export default async function BalancePage({
    params,
}: {
    params: Promise<{ tripId: string }>;
}) {
    const { tripId } = await params;

    const [
        { trip, members, user, membership },
        { journeys },
        { rows: lodgingRows },
        { rows: expenseRows, roster },
        settlementRows,
        payHandles,
    ] = await Promise.all([
        getTripContext(tripId),
        listJourneys(tripId),
        listLodging(tripId),
        listExpenses(tripId),
        listSettlements(tripId),
        listPayHandles(tripId),
    ]);

    const zone = trip.destinationTimezone;
    const driftCount = countSinceRebalance(
        expenseRows.map((e) => e.createdAt),
        trip.lastRebalancedAt,
    );

    const journeyByMember = new Map(journeys.map((j) => [j.membershipId, j]));
    const lodgingCents = lodgingCentsByMember(lodgingRows);
    const unreportedLodging = new Set(
        lodgingUnreported(lodgingRows).map((r) => r.membershipId),
    );

    // The same inputs `buildCostModel` assembles for the overview. Built here
    // rather than imported from it because the balance screen also hands them
    // to the client for the rebalance preview, and `overview.ts` returns the
    // finished card model rather than the inputs behind it.
    const memberInputs: MemberCostInput[] = members.map((m) => ({
        memberId: m.membershipId,
        travelCents: journeyByMember.get(m.membershipId)?.totalCostCents ?? 0,
        lodgingCents: lodgingCents[m.membershipId] ?? 0,
    }));

    const model = buildBalanceModel({
        members,
        viewerUserId: user.id,
        viewerMembershipId: membership.id,
        memberInputs,
        expenses: toBurdenExpenses(expenseRows, roster),
        incompleteNames: members
            .filter(
                (m) =>
                    Boolean(journeyByMember.get(m.membershipId)?.missingCost) ||
                    unreportedLodging.has(m.membershipId),
            )
            .map((m) => m.displayName.trim().split(/\s+/)[0] || m.displayName),
        currency: trip.currency,
        tripName: trip.name,
        // Dates are formatted here, in the trip's zone (invariant 2), so the
        // client only ever prints strings.
        settlements: toSettlementInputs(settlementRows, roster).map((s) => ({
            id: s.id,
            fromMemberId: s.fromMemberId,
            toMemberId: s.toMemberId,
            amountCents: s.amountCents,
            note: s.note,
            recordedByName: s.recordedByName,
            dateLabel: inZone(s.createdAt, zone, "d MMM"),
        })),
        payHandles,
        drift:
            trip.lastRebalancedAt && driftCount > 0
                ? { count: driftCount, sinceLabel: inZone(trip.lastRebalancedAt, zone, "d MMM") }
                : null,
    });

    return <BalanceScreen tripId={trip.id} model={model} />;
}
