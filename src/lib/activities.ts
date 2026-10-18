/**
 * Activity reads — phase 3.
 *
 * The db half. Pure data and the window check live in `activity-kinds.ts` so
 * the propose dialog can import them without pulling `postgres` into the
 * browser bundle (see the seam note there).
 *
 * WHAT MAKES THIS NOT GENERIC CRUD. Every activity is checked against the
 * full-group overlap window from `lib/overlap.ts`. That is the second payoff
 * of modelling each person's journey separately — the same data that produces
 * the burden spread also knows that a 9am Friday hike happens before two
 * people have landed. A generic activity list cannot know that.
 *
 * Invariant 2: times are stored UTC in `startsAtUtc`/`endsAtUtc` and converted
 * at render through `format.ts` with the trip's zone. Nothing here formats.
 * Invariant 5: `listActivities` starts with `requireMembership`.
 * Invariant 7: queried server-side through Drizzle.
 */

import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { activities, activityRsvps, memberships, trips, users } from "@/db/schema";
import { requireMembership } from "./auth";
import { buildTimeline, listJourneys } from "./journeys";
import { checkWindow, type ActivityStatus, type RsvpState, type WindowCheck } from "./activity-kinds";

// Re-exported so a server caller has one obvious place to reach for either
// half, the way `lodging.ts` re-exports its kinds.
export {
    ACTIVITY_STATUSES,
    RSVP_STATES,
    activityIconName,
    checkWindow,
    pinFraction,
    windowWarning,
    type ActivityStatus,
    type RsvpState,
    type WindowCheck,
    type WindowFit,
} from "./activity-kinds";

/** One person's RSVP, for the avatar stack. */
export interface RsvpRow {
    userId: string;
    displayName: string;
    colorIndex: number;
    state: RsvpState;
}

export interface ActivityRow {
    id: string;
    title: string;
    status: ActivityStatus;
    startsAtUtc: Date | null;
    endsAtUtc: Date | null;
    placeName: string | null;
    estimatedCostCents: number | null;
    proposedById: string;
    proposedByName: string;
    createdAt: Date;
    /** Everyone who answered, in roster order. */
    rsvps: RsvpRow[];
    goingCount: number;
    notGoingCount: number;
    /** Roster members with no row at all, plus anyone explicitly undecided. */
    undecidedCount: number;
    /** The viewer's own answer, or null if they have not said. */
    myRsvp: RsvpState | null;
    /** How this sits against the everyone-here window. */
    window: WindowCheck;
}

export interface ActivitiesResult {
    rows: ActivityRow[];
    /** The full-group window, for the overlap strip. Null when there is none. */
    window: { start: number; end: number; hours: number } | null;
    /** The strip's rendered range: the trip's presence span. */
    range: { start: number; end: number } | null;
    zone: string;
    viewerUserId: string;
    rosterSize: number;
    /** Roster for the propose dialog's RSVP preview and the avatar stacks. */
    roster: { userId: string; displayName: string; colorIndex: number }[];
}

/**
 * Every activity on a trip, each checked against the overlap window.
 *
 * Reads the journeys too, because the window is derived rather than stored —
 * the same `buildTimeline` the overview and the journeys screen use, so the
 * three cannot disagree about when everyone is here.
 */
export async function listActivities(tripId: string): Promise<ActivitiesResult> {
    const { user } = await requireMembership(tripId);

    const [[trip], roster, rows, rsvpRows, { journeys }] = await Promise.all([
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
            .where(eq(memberships.tripId, tripId))
            .orderBy(asc(memberships.joinedAt)),
        db
            .select({
                id: activities.id,
                title: activities.title,
                status: activities.status,
                startsAtUtc: activities.startsAtUtc,
                endsAtUtc: activities.endsAtUtc,
                placeName: activities.placeName,
                estimatedCostCents: activities.estimatedCostCents,
                proposedById: activities.proposedBy,
                proposedByName: users.displayName,
                createdAt: activities.createdAt,
            })
            .from(activities)
            .innerJoin(users, eq(users.id, activities.proposedBy))
            .where(eq(activities.tripId, tripId))
            .orderBy(asc(activities.startsAtUtc), asc(activities.createdAt)),
        db
            .select({
                activityId: activityRsvps.activityId,
                userId: activityRsvps.userId,
                state: activityRsvps.state,
            })
            .from(activityRsvps)
            .innerJoin(activities, eq(activities.id, activityRsvps.activityId))
            .where(eq(activities.tripId, tripId)),
        listJourneys(tripId),
    ]);

    const zone = trip?.zone ?? "UTC";

    // The window comes from the same builder the overview uses. Deriving it a
    // second way here is exactly how two screens end up disagreeing about when
    // everyone is present.
    const timeline = buildTimeline(journeys, zone);
    const window = timeline?.overlap.window ?? null;

    // The strip's rendered range: the whole presence span, so an activity
    // outside the overlap window is still visible on the axis beside it.
    const range = presenceRange(journeys);

    const byUser = new Map(roster.map((r) => [r.userId, r]));
    const rsvpsByActivity = new Map<string, RsvpRow[]>();

    for (const r of rsvpRows) {
        const member = byUser.get(r.userId);
        // An RSVP from someone no longer on the roster is dropped rather than
        // rendered as a blank avatar — the same choice `toBurdenExpenses`
        // makes for a share belonging to a removed member.
        if (!member) continue;

        const list = rsvpsByActivity.get(r.activityId) ?? [];
        list.push({
            userId: r.userId,
            displayName: member.displayName,
            colorIndex: member.colorIndex,
            state: r.state,
        });
        rsvpsByActivity.set(r.activityId, list);
    }

    const out: ActivityRow[] = rows.map((a) => {
        const rsvps = rsvpsByActivity.get(a.id) ?? [];
        const going = rsvps.filter((r) => r.state === "going");
        const notGoing = rsvps.filter((r) => r.state === "not_going");

        return {
            ...a,
            status: a.status as ActivityStatus,
            rsvps,
            goingCount: going.length,
            notGoingCount: notGoing.length,
            // Anyone who has not answered counts as undecided, not as absent:
            // "3 going, 2 undecided" tells the proposer whether to chase.
            undecidedCount: roster.length - going.length - notGoing.length,
            myRsvp: rsvps.find((r) => r.userId === user.id)?.state ?? null,
            window: checkWindow(
                {
                    startsAtUtc: a.startsAtUtc?.getTime() ?? null,
                    endsAtUtc: a.endsAtUtc?.getTime() ?? null,
                },
                window,
            ),
        };
    });

    return {
        rows: out,
        window,
        range,
        zone,
        viewerUserId: user.id,
        rosterSize: roster.length,
        roster,
    };
}

/**
 * The span the overlap strip is drawn across: first arrival to last departure.
 *
 * Wider than the overlap window on purpose — an activity scheduled outside the
 * window has to be visible *beside* it for the warning to mean anything, which
 * is what the comp's leftmost "Hike" pin is doing.
 */
function presenceRange(
    journeys: { arrival: { datetimeUtc: Date } | null; departure: { datetimeUtc: Date } | null }[],
): { start: number; end: number } | null {
    const starts: number[] = [];
    const ends: number[] = [];

    for (const j of journeys) {
        if (j.arrival) starts.push(j.arrival.datetimeUtc.getTime());
        if (j.departure) ends.push(j.departure.datetimeUtc.getTime());
    }

    if (starts.length === 0 || ends.length === 0) return null;

    const start = Math.min(...starts);
    const end = Math.max(...ends);
    if (end <= start) return null;

    return { start, end };
}

/**
 * One activity, confirmed to belong to this trip. Null when it does not.
 *
 * The `tripId` in the WHERE clause is the point: a valid activity uuid from
 * another trip must not be readable or writable through this trip's actions
 * (invariant 5). Every action that takes an activityId goes through here.
 */
export async function activityInTrip(tripId: string, activityId: string) {
    const [row] = await db
        .select({
            id: activities.id,
            title: activities.title,
            status: activities.status,
            proposedBy: activities.proposedBy,
        })
        .from(activities)
        .where(and(eq(activities.id, activityId), eq(activities.tripId, tripId)));

    return row ?? null;
}
