/**
 * Calendar subscription feed.
 *
 * Unauthenticated by design: a calendar app polls this URL with no session, so
 * the token in the path is the capability. An unknown, malformed or reset
 * token is a plain 404 — the same answer in every case, so the route does not
 * reveal which tokens ever existed.
 *
 * The feed carries the trip's shared dates (window, activities, deadline) and
 * nothing personal: no travel legs, no names, no email addresses.
 */

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { trips } from "@/db/schema";
import { buildTripCalendar } from "@/lib/calendar";
import { isWellFormedToken, tokensMatch } from "@/lib/calendar-token";

export async function GET(
    _request: Request,
    { params }: { params: Promise<{ token: string }> },
) {
    const { token } = await params;
    const notFound = () => new Response("Not found.", { status: 404 });

    if (!isWellFormedToken(token)) return notFound();

    const [trip] = await db
        .select({ id: trips.id, calendarToken: trips.calendarToken })
        .from(trips)
        .where(eq(trips.calendarToken, token));

    if (!trip || !tokensMatch(token, trip.calendarToken)) return notFound();

    const calendar = await buildTripCalendar(trip.id, null);
    if (!calendar) return notFound();

    return new Response(calendar.body, {
        status: 200,
        headers: {
            "Content-Type": "text/calendar; charset=utf-8",
            "Content-Disposition": `inline; filename="${calendar.filename}"`,
            // Calendar apps poll on their own schedule (Google every ~12-24h).
            // Let shared caches hold it briefly so a burst of polls is cheap,
            // but not so long that an edit is invisible; private so a CDN
            // never serves one token's feed to another URL.
            "Cache-Control": "private, max-age=300",
        },
    });
}
