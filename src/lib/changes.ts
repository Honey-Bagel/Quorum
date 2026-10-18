/**
 * Recent-change reads behind the overview's standing shrink banner.
 *
 * The per-save banner on /journeys has the before/after pair in hand at the
 * moment of the write. The overview does not: it renders long afterwards, and
 * `segments` keeps only the current state. `segment_changes` is written at the
 * moment of each write precisely so this read is possible — see the table's
 * comment in schema.ts.
 *
 * Invariant 5: `recentShrink` runs `requireMembership` before reading.
 * Invariant 7: queried server-side through Drizzle.
 */

import { and, desc, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { memberships, segmentChanges, users } from "@/db/schema";
import { requireMembership } from "./auth";

/**
 * How long a shrink stays newsworthy.
 *
 * A standing banner about a change from last month is noise, and worse, it
 * describes a window that several later edits have already replaced. Two days
 * is long enough that someone who was away for a weekend still sees it.
 */
export const SHRINK_WINDOW_HOURS = 48;

export interface RecentShrink {
    id: string;
    /** Whose journey moved. Null when that membership is gone. */
    membershipId: string | null;
    /** The traveller's name, or null alongside a null membershipId. */
    travellerName: string | null;
    /** Who made the edit — not always the traveller. */
    changedByName: string;
    action: string;
    beforeHours: number;
    afterHours: number;
    changedAt: Date;
}

/**
 * The most recent change that shortened the full-group window, if it is still
 * recent and still true.
 *
 * "Still true" is the subtle half: a shrink followed by a fix should not keep
 * warning. The latest change row carries the window as it stood after the last
 * write, so comparing that against `currentHours` tells us whether the
 * shortfall survives. When someone has since restored the window, this returns
 * null and the banner disappears on its own.
 */
export async function recentShrink(
    tripId: string,
    currentHours: number,
): Promise<RecentShrink | null> {
    await requireMembership(tripId);

    const since = new Date(Date.now() - SHRINK_WINDOW_HOURS * 3_600_000);

    const rows = await db
        .select({
            id: segmentChanges.id,
            membershipId: segmentChanges.membershipId,
            changedByName: users.displayName,
            action: segmentChanges.action,
            beforeHours: segmentChanges.beforeHours,
            afterHours: segmentChanges.afterHours,
            createdAt: segmentChanges.createdAt,
        })
        .from(segmentChanges)
        .innerJoin(users, eq(users.id, segmentChanges.changedBy))
        .where(and(eq(segmentChanges.tripId, tripId), gt(segmentChanges.createdAt, since)))
        .orderBy(desc(segmentChanges.createdAt))
        .limit(1);

    const row = rows[0];
    if (!row) return null;

    // Only a change that actually shortened the window is worth a banner.
    if (row.afterHours >= row.beforeHours) return null;

    // And only while it still holds: a later fix restores the window, and the
    // warning should retire itself rather than describe a solved problem.
    // Compared with a small tolerance because both sides are rounded floats.
    if (currentHours > row.afterHours + 0.05) return null;

    const travellerName = row.membershipId
        ? await travellerNameOf(row.membershipId)
        : null;

    return {
        id: row.id,
        membershipId: row.membershipId,
        travellerName,
        changedByName: row.changedByName,
        action: row.action,
        beforeHours: row.beforeHours,
        afterHours: row.afterHours,
        changedAt: row.createdAt,
    };
}

async function travellerNameOf(membershipId: string): Promise<string | null> {
    const [row] = await db
        .select({ displayName: users.displayName })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .where(eq(memberships.id, membershipId));

    return row?.displayName ?? null;
}

/**
 * "2 hours ago", "just now", "yesterday".
 *
 * Deliberately coarse. The banner's job is to say whether this is news, not to
 * timestamp it — and a relative phrase needs no timezone, so invariant 2 has
 * nothing to bite on here. The absolute instant goes in a `title` at the call
 * site for anyone who wants it.
 */
export function relativeTime(instant: Date | number, now: Date | number = Date.now()): string {
    const ms = new Date(now).getTime() - new Date(instant).getTime();
    const minutes = Math.floor(ms / 60_000);

    if (minutes < 1) return "just now";
    if (minutes === 1) return "1 minute ago";
    if (minutes < 60) return `${minutes} minutes ago`;

    const hours = Math.floor(minutes / 60);
    if (hours === 1) return "1 hour ago";
    if (hours < 24) return `${hours} hours ago`;

    const days = Math.floor(hours / 24);
    if (days === 1) return "yesterday";
    return `${days} days ago`;
}
