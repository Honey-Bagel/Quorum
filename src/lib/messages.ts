/**
 * Chat reads and system cards — phase 4.
 *
 * This is where phases 1 and 3 pay off. `messages.systemKind` was already in
 * the schema reserving `"overlap_shrink"` and `"quorum_met"`, and both are now
 * real events: quorum closing (phase 1) and the window shrinking (week 4's
 * `segment_changes`) each emit a durable card into the thread. A system card
 * is not a notification that expires — it is the record that the group
 * decided something, which is PRODUCT.md:68's answer to the design doc's
 * premise that decisions live in structured objects and chat references them
 * rather than replacing them.
 *
 * POLLING, NOT REALTIME. "Real-time collaborative editing" is explicitly out
 * of scope (design doc § 5), and invariant 7 forbids browser-side
 * `supabase.from(...)`, which rules out Supabase Realtime for data. The thread
 * refreshes on send and on an interval. That is a deliberate ceiling, not an
 * unfinished feature.
 *
 * Invariant 2: `createdAt` is a UTC instant, formatted at render with the
 * trip's zone. Nothing here formats.
 * Invariant 5: `listMessages` starts with `requireMembership`.
 * Invariant 7: queried server-side through Drizzle.
 */

import { and, desc, eq, gt, inArray, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { activities, activityRsvps, memberships, messages, trips, users } from "@/db/schema";
import { requireMembership } from "./auth";
import { inZone } from "./format";
import { broadcastChatChanged } from "./realtime";

/** The system kinds the app emits. Mirrors the strings in the schema comment. */
export type SystemKind =
    | "quorum_met"
    | "overlap_shrink"
    | "deadline"
    | "dates_set"
    | "settlement";

/** What an inline item card points at. */
export type RefType = "activity" | "expense";

export interface MessageRow {
    id: string;
    body: string;
    createdAt: Date;
    /** Null for a system card. */
    author: {
        userId: string;
        displayName: string;
        colorIndex: number;
    } | null;
    systemKind: SystemKind | null;
    refType: RefType | null;
    refId: string | null;
    /** Resolved inline card for `refType`/`refId`, when the target still exists. */
    ref: ActivityRef | null;
}

/** An activity referenced inline by a message. */
export interface ActivityRef {
    kind: "activity";
    id: string;
    title: string;
    startsAtUtc: Date | null;
    placeName: string | null;
    goingCount: number;
}

export interface MessagesResult {
    rows: MessageRow[];
    /**
     * Today's calendar date at the destination, as "yyyy-MM-dd".
     *
     * Read here rather than in the page's JSX: `react-hooks/purity` rejects
     * `Date.now()` during render and it applies to async Server Components
     * too — the same trap `todayAtDestination` in `expenses.ts` exists for.
     */
    todayKey: string;
    /** Cursor for the next page: the oldest row's createdAt. */
    olderThan: Date | null;
    /** True when more history exists before `olderThan`. */
    hasMore: boolean;
    viewerUserId: string;
    zone: string;
}

const PAGE_SIZE = 50;

/**
 * One page of the thread, newest last.
 *
 * Paginated on `messages_trip_created_idx`, which the schema already has.
 * Reads descending to take the newest N, then reverses — a thread is read
 * bottom-up but rendered top-down, and sorting ascending with an offset would
 * walk the whole table to find the end.
 */
export async function listMessages(
    tripId: string,
    options: { before?: Date; limit?: number } = {},
): Promise<MessagesResult> {
    const { user } = await requireMembership(tripId);
    const limit = Math.min(options.limit ?? PAGE_SIZE, 200);

    const [[trip], roster] = await Promise.all([
        db
            .select({ zone: trips.destinationTimezone })
            .from(trips)
            .where(eq(trips.id, tripId)),
        db
            .select({
                userId: users.id,
                displayName: users.displayName,
                colorIndex: memberships.colorIndex,
            })
            .from(memberships)
            .innerJoin(users, eq(users.id, memberships.userId))
            .where(eq(memberships.tripId, tripId)),
    ]);

    const where = options.before
        ? and(eq(messages.tripId, tripId), lt(messages.createdAt, options.before))
        : eq(messages.tripId, tripId);

    // One extra row tells us whether more history exists without a count(*).
    const rows = await db
        .select({
            id: messages.id,
            body: messages.body,
            createdAt: messages.createdAt,
            authorId: messages.authorId,
            systemKind: messages.systemKind,
            refType: messages.refType,
            refId: messages.refId,
        })
        .from(messages)
        .where(where)
        .orderBy(desc(messages.createdAt))
        .limit(limit + 1);

    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;

    const zone = trip?.zone ?? "UTC";
    const byUser = new Map(roster.map((r) => [r.userId, r]));

    // Resolve inline references in one query rather than per row.
    const activityIds = page
        .filter((r) => r.refType === "activity" && r.refId)
        .map((r) => r.refId as string);

    const refs = await resolveActivityRefs(tripId, activityIds);

    const out: MessageRow[] = page
        .slice()
        .reverse()
        .map((r) => {
            const member = r.authorId ? byUser.get(r.authorId) : null;

            return {
                id: r.id,
                body: r.body,
                createdAt: r.createdAt,
                // A message whose author has left the trip keeps its text but
                // loses its attribution, the same choice `toBurdenExpenses`
                // makes for a share belonging to a removed member. The words
                // were still said; the roster no longer vouches for who.
                author: member
                    ? {
                          userId: member.userId,
                          displayName: member.displayName,
                          colorIndex: member.colorIndex,
                      }
                    : null,
                systemKind: (r.systemKind as SystemKind | null) ?? null,
                refType: (r.refType as RefType | null) ?? null,
                refId: r.refId,
                ref: r.refId ? (refs.get(r.refId) ?? null) : null,
            };
        });

    return {
        rows: out,
        olderThan: page.length > 0 ? page[page.length - 1].createdAt : null,
        hasMore,
        viewerUserId: user.id,
        zone,
        todayKey: inZone(Date.now(), zone, "yyyy-MM-dd"),
    };
}

/**
 * Resolve activity references for inline cards.
 *
 * Scoped by trip, so a refId pointing at another trip's activity renders as
 * no card rather than leaking its title.
 */
async function resolveActivityRefs(
    tripId: string,
    ids: string[],
): Promise<Map<string, ActivityRef>> {
    const out = new Map<string, ActivityRef>();
    if (ids.length === 0) return out;

    // Both conditions matter: `inArray` picks the referenced rows, and the
    // tripId scope means a refId pointing at another trip's activity resolves
    // to nothing rather than leaking its title.
    const rows = await db
        .select({
            id: activities.id,
            title: activities.title,
            startsAtUtc: activities.startsAtUtc,
            placeName: activities.placeName,
        })
        .from(activities)
        .where(and(eq(activities.tripId, tripId), inArray(activities.id, ids)));

    const goingByActivity = await goingCounts(ids);

    for (const a of rows) {
        out.set(a.id, {
            kind: "activity",
            id: a.id,
            title: a.title,
            startsAtUtc: a.startsAtUtc,
            placeName: a.placeName,
            goingCount: goingByActivity.get(a.id) ?? 0,
        });
    }

    return out;
}

/** "N going" per activity, in one query rather than one per inline card. */
async function goingCounts(activityIds: string[]): Promise<Map<string, number>> {
    const out = new Map<string, number>();
    if (activityIds.length === 0) return out;

    const rows = await db
        .select({ activityId: activityRsvps.activityId })
        .from(activityRsvps)
        .where(
            and(
                inArray(activityRsvps.activityId, activityIds),
                eq(activityRsvps.state, "going"),
            ),
        );

    for (const r of rows) {
        out.set(r.activityId, (out.get(r.activityId) ?? 0) + 1);
    }

    return out;
}

/** How many messages exist, for the thread header. */
export async function messageCount(tripId: string): Promise<number> {
    const rows = await db
        .select({ id: messages.id })
        .from(messages)
        .where(eq(messages.tripId, tripId));
    return rows.length;
}

/* --- System cards -------------------------------------------------------- */

/**
 * Write a system card, best-effort.
 *
 * ALWAYS best-effort, in the same shape `segment_changes` uses: the caller's
 * real write — the pledge, the segment edit — has already committed and is the
 * user's actual intent. A failed card must not fail their action, so this
 * function never throws.
 *
 * Returns true only when THIS call wrote the card. Callers send email and
 * Discord only on true: a de-duplicated or failed write means the event was
 * already announced (retried cron, two simultaneous pledges) or nothing was
 * recorded, and a second announcement would be a duplicate notification.
 *
 * `dedupeWithinMs` guards the case that actually happens: two members pledging
 * seconds apart, each transition re-solving and both deciding quorum just
 * closed. The second card would say the same thing about the same event.
 */
export async function writeSystemCard(args: {
    tripId: string;
    kind: SystemKind;
    body: string;
    refType?: RefType;
    refId?: string;
    /** Suppress an identical card emitted within this many ms. Default 1 min. */
    dedupeWithinMs?: number;
}): Promise<boolean> {
    try {
        const window = args.dedupeWithinMs ?? 60_000;
        const since = new Date(Date.now() - window);

        // A window of 0 means "every call is a distinct event" (two payments a
        // second apart are two payments). Skip the lock and the lookup: with
        // them, a concurrent second call waits on the lock, then finds the
        // first call's row — written after `since` was taken — and is wrongly
        // suppressed. Found by a live-database check.
        if (window <= 0) {
            await db.insert(messages).values({
                tripId: args.tripId,
                authorId: null,
                systemKind: args.kind,
                body: args.body,
                refType: args.refType ?? null,
                refId: args.refId ?? null,
            });
            await broadcastChatChanged(args.tripId);
            return true;
        }

        // The check and the insert run under a per-(trip, kind) advisory lock.
        // Without it two simultaneous callers both see "no recent card" and
        // both write one — and both would then announce. The lock makes the
        // second wait, find the first's card, and report false.
        const wrote = await db.transaction(async (tx) => {
            await tx.execute(
                sql`select pg_advisory_xact_lock(hashtext(${`card:${args.tripId}:${args.kind}`}))`,
            );

            const [recent] = await tx
                .select({ id: messages.id })
                .from(messages)
                .where(
                    and(
                        eq(messages.tripId, args.tripId),
                        eq(messages.systemKind, args.kind),
                        gt(messages.createdAt, since),
                    ),
                )
                .limit(1);

            if (recent) return false;

            await tx.insert(messages).values({
                tripId: args.tripId,
                authorId: null,
                systemKind: args.kind,
                body: args.body,
                refType: args.refType ?? null,
                refId: args.refId ?? null,
            });
            return true;
        });

        if (!wrote) return false;

        await broadcastChatChanged(args.tripId);
        return true;
    } catch (err) {
        // Deliberately swallowed. See the note above.
        console.error(`[chat] could not write the ${args.kind} system card`, err);
        return false;
    }
}
