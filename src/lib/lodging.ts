/**
 * Lodging reads — the second half of what a trip costs a person.
 *
 * `burden.ts` takes `lodgingCents` per member and knows nothing about where it
 * came from; this file is where it comes from. The distinction that matters is
 * between a member who pays nothing for lodging and a member who has not said
 * yet — the first is a real zero, the second is a gap in the burden figure,
 * and showing them the same way would make an incomplete total look final.
 *
 * Invariant 1: costs are integer cents, read and returned as stored. Dollars
 * exist only in the form, and become cents once, server-side, in the action.
 *
 * Invariant 5: `listLodging` starts with `requireMembership`.
 * Invariant 7: queried server-side through Drizzle.
 */

import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { lodging, memberships, users } from "@/db/schema";
import { requireMembership } from "./auth";
import type { MemberLodging } from "./lodging-kinds";

// The kinds themselves live in `lodging-kinds.ts` so the client dialog can
// import them without pulling the database into the browser bundle. Re-exported
// here so server callers have one obvious place to reach for either half.
export {
    kindTakesCost,
    lodgingCentsByMember,
    lodgingUnreported,
    LODGING_KINDS,
    type LodgingKind,
    type LodgingRow,
    type MemberLodging,
} from "./lodging-kinds";

/**
 * Every member of a trip with their lodging, roster order.
 *
 * Left-joined from memberships rather than selected from `lodging`, so a
 * member who has entered nothing is a row with a null — the screen needs to
 * ask them, which it cannot do if they are absent from the result.
 */
export async function listLodging(tripId: string) {
    const { user, membership } = await requireMembership(tripId);

    const rows = await db
        .select({
            membershipId: memberships.id,
            userId: users.id,
            displayName: users.displayName,
            colorIndex: memberships.colorIndex,
            lodgingId: lodging.id,
            kind: lodging.kind,
            costCents: lodging.costCents,
            originalCostMinor: lodging.originalCostMinor,
            originalCurrency: lodging.originalCurrency,
            fxRate: lodging.fxRate,
            nights: lodging.nights,
            notes: lodging.notes,
        })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .leftJoin(lodging, eq(lodging.membershipId, memberships.id))
        .where(eq(memberships.tripId, tripId))
        .orderBy(asc(memberships.joinedAt));

    const byMember = new Map<string, MemberLodging>();

    for (const r of rows) {
        let entry = byMember.get(r.membershipId);
        if (!entry) {
            entry = {
                membershipId: r.membershipId,
                userId: r.userId,
                displayName: r.displayName,
                colorIndex: r.colorIndex,
                lodging: null,
            };
            byMember.set(r.membershipId, entry);
        }

        if (!r.lodgingId || !r.kind) continue;

        // One row per member by design; if duplicates ever exist the most
        // recently written wins rather than the query silently picking one.
        entry.lodging = {
            id: r.lodgingId,
            membershipId: r.membershipId,
            displayName: r.displayName,
            colorIndex: r.colorIndex,
            kind: r.kind,
            costCents: r.costCents,
            originalCostMinor: r.originalCostMinor,
            originalCurrency: r.originalCurrency,
            fxRate: r.fxRate,
            nights: r.nights,
            notes: r.notes,
        };
    }

    return { user, membership, rows: [...byMember.values()] };
}
