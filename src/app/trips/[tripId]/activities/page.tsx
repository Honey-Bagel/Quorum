/**
 * Activities — phase 3, ported from mockups/activities.html.
 *
 * The comp's header names four components: `ActivityFilters`, `OverlapStrip`,
 * `ActivityCard` and `ProposeActivityCard`. They live in
 * `src/components/ActivitiesScreen.tsx`, which owns the filter state those
 * four share.
 *
 * Invariant 2: every instant is converted here, server-side, in the trip's
 * destination zone. The client components receive strings they only print,
 * plus epoch numbers for the strip's geometry — which carry no zone at all.
 *
 * Invariant 5: `listActivities` runs `requireMembership` itself rather than
 * trusting the layout.
 */

import { listActivities } from "@/lib/activities";
import { activityIconName } from "@/lib/activity-kinds";
import { getTripContext } from "@/lib/trips";
import { loadActivityPlaces } from "@/lib/places/map-data";
import { inZone, money, zoneAbbrev } from "@/lib/format";
import { minorToInput } from "@/lib/money";
import { activityDirections } from "@/lib/places/maps-links";
import { ActivitiesScreen, type ActivityView } from "@/components/ActivitiesScreen";

export const metadata = { title: "Activities" };

export default async function ActivitiesPage({
    params,
}: {
    params: Promise<{ tripId: string }>;
}) {
    const { tripId } = await params;

    const [result, { membership, trip }, places] = await Promise.all([
        listActivities(tripId),
        getTripContext(tripId),
        loadActivityPlaces(tripId),
    ]);

    const { rows, window, range, zone } = result;

    const views: ActivityView[] = rows.map((a) => ({
        id: a.id,
        title: a.title,
        status: a.status,
        iconName: activityIconName(a.title),
        // Pre-formatted in the destination zone. "Fri 25 Oct, 7:00pm — 9:00pm",
        // or "Fri 25 Oct, 10:00pm — Sat 1:00am" when it runs past midnight —
        // a bare "1:00am" would read as before it started.
        when: a.startsAtUtc
            ? a.endsAtUtc
                ? `${inZone(a.startsAtUtc, zone, "EEE d MMM, h:mmaaa")} — ${inZone(
                      a.endsAtUtc,
                      zone,
                      inZone(a.startsAtUtc, zone, "yyyy-MM-dd") ===
                          inZone(a.endsAtUtc, zone, "yyyy-MM-dd")
                          ? "h:mmaaa"
                          : "EEE h:mmaaa",
                  )}`
                : inZone(a.startsAtUtc, zone, "EEE d MMM, h:mmaaa")
            : null,
        placeName: a.placeName,
        placeId: places.byActivity[a.id]?.placeId ?? null,
        placeLat: places.byActivity[a.id]?.lat ?? null,
        placeLng: places.byActivity[a.id]?.lng ?? null,
        directions: placeDirections(a.placeName, places.byActivity[a.id], places),
        costLabel:
            typeof a.estimatedCostCents === "number"
                ? money(a.estimatedCostCents, { currency: trip.currency })
                : null,
        expenseLabel: expenseLabel(a, trip.currency),
        proposedByName: a.proposedByName,
        proposedByMe: a.proposedById === result.viewerUserId,
        going: a.rsvps
            .filter((r) => r.state === "going")
            .map((r) => ({ displayName: r.displayName, colorIndex: r.colorIndex })),
        goingCount: a.goingCount,
        undecidedCount: a.undecidedCount,
        notGoingCount: a.notGoingCount,
        myRsvp: a.myRsvp,
        windowFit: a.window.fit,
        windowReason: a.window.reason,
        // Epoch ms, for the strip's pin geometry. No zone travels with it.
        startsAtMs: a.startsAtUtc?.getTime() ?? null,
        // Seeds the edit dialog, in the trip's zone so the inputs read right.
        editDate: a.startsAtUtc ? inZone(a.startsAtUtc, zone, "yyyy-MM-dd") : "",
        editStartTime: a.startsAtUtc ? inZone(a.startsAtUtc, zone, "HH:mm") : "",
        editEndTime: a.endsAtUtc ? inZone(a.endsAtUtc, zone, "HH:mm") : "",
        editCost: minorToInput(a.estimatedCostCents, trip.currency),
    }));

    return (
        <ActivitiesScreen
            tripId={tripId}
            activities={views}
            destination={places.destination}
            zone={zone}
            viewerStay={places.viewerStay}
            viewerIsOrganizer={membership.role === "organizer"}
            // "Portland · PST", as the overview timeline labels it — not the
            // raw IANA name. Read inside the trip, so October reads PDT.
            zoneLabel={`${trip.destination} · ${zoneAbbrev(window?.start ?? range?.start ?? 0, zone)}`}
            strip={
                range
                    ? {
                          range,
                          window: window ? { start: window.start, end: window.end } : null,
                          // Day boundaries for the axis, computed from real zone
                          // offsets here rather than a 24-hour modulus on the
                          // client — the same reason the presence timeline does.
                          days: dayTicks(range, zone),
                          windowLabel: window
                              ? `${inZone(window.start, zone, "EEE h:mmaaa")} — ${inZone(
                                    window.end,
                                    zone,
                                    "EEE h:mmaaa",
                                )}`
                              : null,
                          windowHours: window?.hours ?? null,
                      }
                    : null
            }
        />
    );
}

/** "Directions from your stay" for an activity with a picked place. */
function placeDirections(
    placeName: string | null,
    spot: { placeId: string | null; lat: number | null; lng: number | null } | undefined,
    places: Awaited<ReturnType<typeof loadActivityPlaces>>,
) {
    if (!spot || spot.lat === null || spot.lng === null) return null;
    return activityDirections(
        { name: placeName, placeId: spot.placeId, lat: spot.lat, lng: spot.lng },
        places.viewerStay,
        places.destination,
    );
}

/**
 * What the card says about the activity's expense, or null when it has none
 * and is not going to — a proposal, or an activity with no cost.
 */
function expenseLabel(
    a: Awaited<ReturnType<typeof listActivities>>["rows"][number],
    currency: string,
) {
    if (a.linkedExpense) {
        const n = a.linkedExpense.shareCount;
        return `${money(a.linkedExpense.amountCents, { currency })} in expenses, split ${n} ${
            n === 1 ? "way" : "ways"
        }`;
    }
    // With people going but no link, the expense was taken over by hand (or
    // predates the link) — saying "once someone is in" would be wrong.
    if (a.status === "confirmed" && (a.estimatedCostCents ?? 0) > 0 && a.goingCount === 0) {
        return "Added to expenses once someone is in";
    }
    return null;
}

/**
 * The strip's day headers, as labelled fractions of the rendered range.
 *
 * Built from real zone offsets by stepping calendar days in the destination
 * zone, not by dividing the span into 24-hour blocks. A trip spanning a DST
 * transition has a 23- or 25-hour day in it, and the modulus approach puts
 * every tick after it in the wrong place — the same bug a week-3 test covers
 * for the presence timeline.
 */
function dayTicks(
    range: { start: number; end: number },
    zone: string,
): { label: string; fraction: number }[] {
    const span = range.end - range.start;
    if (span <= 0) return [];

    const ticks: { label: string; fraction: number }[] = [];
    const seen = new Set<string>();

    // Step in hours and record each new calendar date as it appears in the
    // destination zone. Cheap, and immune to however long the local day is.
    for (let t = range.start; t <= range.end; t += 3_600_000) {
        const key = inZone(t, zone, "yyyy-MM-dd");
        if (seen.has(key)) continue;
        seen.add(key);

        ticks.push({
            label: inZone(t, zone, "EEE d"),
            fraction: Math.min(1, Math.max(0, (t - range.start) / span)),
        });
    }

    return ticks;
}
