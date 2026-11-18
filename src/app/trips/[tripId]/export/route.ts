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

import { NotAMemberError, NotAuthenticatedError, requireMembership } from "@/lib/auth";
import { buildTripCalendar } from "@/lib/calendar";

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

    // The generation lives in `lib/calendar.ts`, shared with the subscription
    // feed; this route adds the signed-in reader's own travel legs.
    const calendar = await buildTripCalendar(tripId, membership.id);
    if (!calendar) return new Response("Trip not found.", { status: 404 });

    return new Response(calendar.body, {
        status: 200,
        headers: {
            "Content-Type": "text/calendar; charset=utf-8",
            // `icsFilename` strips the quote and semicolon that would let a
            // trip name break this header.
            "Content-Disposition": `attachment; filename="${calendar.filename}"`,
            // A calendar built from live rows should not be served from a cache.
            "Cache-Control": "no-store",
        },
    });
}
