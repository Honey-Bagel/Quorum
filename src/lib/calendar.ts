/**
 * The trip calendar — one generator behind both the signed-in `.ics` download
 * and the token-guarded subscription feed.
 *
 * `viewerMembershipId` decides whether the reader's own travel legs are
 * included. The download passes the signed-in member's; the feed passes null,
 * because a feed link can be forwarded and a person's flights should not go
 * with it. Nothing here emits an email address or a member's name.
 *
 * AUTH IS THE CALLER'S. This module reads with no session check. The export
 * route calls `requireMembership` first; the feed route's token is the
 * capability. Invariant 5 is satisfied at those two doors.
 */

import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { activities, trips } from "@/db/schema";
import { buildIcs, icsFilename, type IcsEvent } from "@/lib/ics";
import { buildTimeline, loadJourneysUnchecked } from "@/lib/journeys";
import { checkWindow, type ActivityStatus } from "@/lib/activity-kinds";

export async function buildTripCalendar(
    tripId: string,
    viewerMembershipId: string | null,
): Promise<{ body: string; filename: string } | null> {
    const [[trip], journeys, activityRows] = await Promise.all([
        db.select().from(trips).where(eq(trips.id, tripId)),
        loadJourneysUnchecked(tripId),
        db
            .select()
            .from(activities)
            .where(eq(activities.tripId, tripId))
            .orderBy(asc(activities.startsAtUtc), asc(activities.createdAt)),
    ]);

    if (!trip) return null;

    const timeline = buildTimeline(journeys, trip.destinationTimezone);
    const window = timeline?.overlap.window ?? null;

    const events: IcsEvent[] = [];

    // 1. The overlap window.
    if (window) {
        events.push({
            // Derived from the trip id rather than random, so re-importing
            // updates the event instead of duplicating it.
            uid: `quorum-window-${trip.id}@quorum`,
            start: new Date(window.start),
            end: new Date(window.end),
            summary: `${trip.name}: everyone is here`,
            description:
                `The full-group overlap window — ${window.hours}h when every member ` +
                `is on the ground at ${trip.destination}.`,
            location: trip.destination,
        });
    }

    // 2. The reader's own travel legs, when there is a reader.
    const mine = viewerMembershipId
        ? journeys.find((j) => j.membershipId === viewerMembershipId)
        : undefined;

    for (const segment of [mine?.arrival, mine?.departure]) {
        if (!segment) continue;

        const isArrival = segment.kind === "arrival";
        const route = [segment.origin, segment.destination].filter(Boolean).join(" → ");

        events.push({
            uid: `quorum-segment-${segment.id}@quorum`,
            start: segment.datetimeUtc,
            // The schema stores no flight duration; a guessed length would be
            // a claim the data does not make.
            end: null,
            summary: `${isArrival ? "Arrive" : "Depart"} ${trip.destination}${
                segment.carrier ? ` · ${segment.carrier}` : ""
            }`,
            description: [
                route,
                segment.confirmationCode ? `Confirmation ${segment.confirmationCode}` : null,
            ]
                .filter(Boolean)
                .join("\n"),
            location: isArrival
                ? (segment.destination ?? trip.destination)
                : (segment.origin ?? trip.destination),
        });
    }

    // 3. Activities with a time. Cancelled ones stay in the app, not the calendar.
    for (const activity of activityRows) {
        if (!activity.startsAtUtc || activity.status === "cancelled") continue;

        const fit = checkWindow(
            {
                startsAtUtc: activity.startsAtUtc.getTime(),
                endsAtUtc: activity.endsAtUtc?.getTime() ?? null,
            },
            window,
        );

        events.push({
            uid: `quorum-activity-${activity.id}@quorum`,
            start: activity.startsAtUtc,
            end: activity.endsAtUtc,
            summary: activity.title,
            description: [
                (activity.status as ActivityStatus) === "proposed"
                    ? "Proposed, not confirmed."
                    : null,
                // The warning travels with the export: whoever adds this to a
                // calendar is exactly who needs to know it falls outside.
                fit.reason
                    ? `Note: ${fit.fit === "outside" ? "outside" : "partly outside"} the everyone-here window — ${fit.reason}.`
                    : null,
            ]
                .filter(Boolean)
                .join("\n"),
            location: activity.placeName,
        });
    }

    // 4. The decision deadline.
    if (trip.decisionDeadline) {
        events.push({
            uid: `quorum-deadline-${trip.id}@quorum`,
            start: trip.decisionDeadline,
            end: null,
            summary: `${trip.name}: decide by`,
            description: "The group's decision deadline for this trip.",
            location: null,
        });
    }

    return {
        body: buildIcs({ calendarName: `${trip.name} · Quorum`, events }),
        filename: icsFilename(trip.name),
    };
}
