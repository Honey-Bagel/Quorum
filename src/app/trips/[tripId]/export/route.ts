/**
 * `.ics` export — phase 5.
 *
 * Replaces the balance screen's disabled Export button and its week-9
 * screen-reader note. No Google OAuth: this generates a file the browser
 * downloads and any calendar app imports, so the blank `GOOGLE_CLIENT_ID`
 * does not block it (PLAN.md decision 2).
 *
 * WHAT IT EXPORTS, per PLAN.md: the overlap window and the member's own
 * segments. Plus the trip's activities and the decision deadline, because
 * those are the other dated objects the trip has and a calendar with the
 * window but not the dinner reservation would be a strange thing to ship.
 *
 * It exports the reader's OWN segments, not everyone's. A calendar full of
 * five other people's flights is noise, and their journeys are visible on the
 * timeline where they have context.
 *
 * Invariant 5: a route handler is reachable by anyone who can construct the
 * URL, so it calls `requireMembership(tripId)` before reading anything.
 *
 * Invariant 2: every timestamp goes out as UTC with a `Z`, which is the one
 * form RFC 5545 defines unambiguously. The calendar app converts for its
 * reader — correct here, because unlike every screen in the app an `.ics`
 * file is read outside the trip's context.
 */

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { trips } from "@/db/schema";
import { NotAMemberError, NotAuthenticatedError, requireMembership } from "@/lib/auth";
import { buildIcs, icsFilename, type IcsEvent } from "@/lib/ics";
import { buildTimeline, listJourneys } from "@/lib/journeys";
import { listActivities } from "@/lib/activities";

export async function GET(
    _request: Request,
    { params }: { params: Promise<{ tripId: string }> },
) {
    const { tripId } = await params;

    let membership;
    try {
        ({ membership } = await requireMembership(tripId));
    } catch (error) {
        // "Not signed in" and "not a member" are answered differently, but
        // neither distinguishes a trip that does not exist from one the reader
        // is not in — that difference leaks which trips exist.
        if (error instanceof NotAuthenticatedError) {
            return new Response("Sign in to export this trip.", { status: 401 });
        }
        if (error instanceof NotAMemberError) {
            return new Response("Trip not found.", { status: 404 });
        }
        throw error;
    }

    const [[trip], { journeys }, activityResult] = await Promise.all([
        db.select().from(trips).where(eq(trips.id, tripId)),
        listJourneys(tripId),
        listActivities(tripId),
    ]);

    if (!trip) return new Response("Trip not found.", { status: 404 });

    const zone = trip.destinationTimezone;
    const timeline = buildTimeline(journeys, zone);
    const window = timeline?.overlap.window ?? null;

    const events: IcsEvent[] = [];

    // 1. The overlap window — the trip's actual usable duration, and the one
    //    object no other tool can produce.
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

    // 2. The reader's own travel legs.
    const mine = journeys.find((j) => j.membershipId === membership.id);

    for (const segment of [mine?.arrival, mine?.departure]) {
        if (!segment) continue;

        const isArrival = segment.kind === "arrival";
        const route = [segment.origin, segment.destination].filter(Boolean).join(" → ");

        events.push({
            uid: `quorum-segment-${segment.id}@quorum`,
            start: segment.datetimeUtc,
            // A flight has a duration the schema does not store — only the
            // instant the traveller is on the ground, or leaves it. Emitting a
            // guessed length would be a claim the data does not make.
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

    // 3. Activities with a time. A cancelled one is left out — it is kept in
    //    the app for the record, but it is not something to put on a calendar.
    for (const activity of activityResult.rows) {
        if (!activity.startsAtUtc || activity.status === "cancelled") continue;

        events.push({
            uid: `quorum-activity-${activity.id}@quorum`,
            start: activity.startsAtUtc,
            end: activity.endsAtUtc,
            summary: activity.title,
            description: [
                activity.status === "proposed" ? "Proposed, not confirmed." : null,
                // The warning travels with the export. Someone adding this to
                // their calendar is exactly who needs to know it falls outside
                // the window.
                activity.window.reason
                    ? `Note: ${activity.window.fit === "outside" ? "outside" : "partly outside"} the everyone-here window — ${activity.window.reason}.`
                    : null,
            ]
                .filter(Boolean)
                .join("\n"),
            location: activity.placeName,
        });
    }

    // 4. The decision deadline, as a point event.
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

    const body = buildIcs({
        calendarName: `${trip.name} · Quorum`,
        events,
    });

    return new Response(body, {
        status: 200,
        headers: {
            "Content-Type": "text/calendar; charset=utf-8",
            // `icsFilename` strips the quote and semicolon that would let a
            // trip name break this header.
            "Content-Disposition": `attachment; filename="${icsFilename(trip.name)}"`,
            // A calendar built from live rows should not be served from a cache.
            "Cache-Control": "no-store",
        },
    });
}
