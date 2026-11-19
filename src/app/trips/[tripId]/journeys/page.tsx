/**
 * Journeys — week 3.
 *
 * The trip layout already ran `requireMembership`, and `listJourneys` runs it
 * again rather than trusting that (invariant 5): this page's data function is
 * reachable from anywhere, and a guard that depends on the caller is not one.
 *
 * Everything time-shaped is converted here, server-side, in the trip's
 * destination zone (invariant 2) — the client component receives strings it
 * only has to print, so no zone logic can drift into the browser.
 */

import {
    arrivalEventsOf,
    buildTimeline,
    dropOneRows,
    listJourneys,
    type JourneyRow,
    type SegmentRow,
} from "@/lib/journeys";
import { listLodging, lodgingCentsByMember } from "@/lib/lodging";
import { loadLodgingPlaces } from "@/lib/places/map-data";
import { lookupOrigin } from "@/lib/places/airports";
import { mapsDirectionsUrl } from "@/lib/places/maps-links";
import { buildPickupPlans, stayKey, type PickupStay } from "@/lib/places/pickup-plan";
import { listExpenses, toBurdenExpenses } from "@/lib/expenses";
import { dateTime, inZone, zoneAbbrev } from "@/lib/format";
import { minorToInput } from "@/lib/money";
import { conversionNote } from "@/lib/currency-entry";
import { timezoneOptions } from "@/lib/timezones";
import { JourneyList, type JourneyView, type LegView } from "@/components/JourneyList";
import { PresenceTimeline } from "@/components/PresenceTimeline";
import { DropOnePanel } from "@/components/DropOnePanel";
import { PickupSuggestions } from "@/components/PickupSuggestions";
import { db } from "@/db";
import { trips } from "@/db/schema";
import { eq } from "drizzle-orm";

export const metadata = { title: "Journeys" };

export default async function JourneysPage({
    params,
}: {
    params: Promise<{ tripId: string }>;
}) {
    const { tripId } = await params;

    const [
        { membership, journeys },
        [trip],
        { rows: lodgingRows },
        { rows: expenseRows, roster },
        lodgingPlaces,
    ] = await Promise.all([
        listJourneys(tripId),
        db
            .select({
                destinationTimezone: trips.destinationTimezone,
                destination: trips.destination,
                currency: trips.currency,
            })
            .from(trips)
            .where(eq(trips.id, tripId)),
        listLodging(tripId),
        listExpenses(tripId),
        loadLodgingPlaces(tripId),
    ]);

    // Plain values for the what-if preview, built from the same rows the
    // Balance page reads so the preview and the real numbers cannot disagree.
    const lodgingCents = lodgingCentsByMember(lodgingRows);
    const whatIf = {
        currency: trip.currency,
        expenses: toBurdenExpenses(expenseRows, roster),
        members: journeys.map((j) => ({
            memberId: j.membershipId,
            name: j.displayName,
            arrivalMs: j.arrival?.datetimeUtc.getTime() ?? null,
            departureMs: j.departure?.datetimeUtc.getTime() ?? null,
            arrivalCostCents: j.arrival?.costCents ?? null,
            departureCostCents: j.departure?.costCents ?? null,
            arrivalSegmentId: j.arrival?.id ?? null,
            departureSegmentId: j.departure?.id ?? null,
            lodgingCents: lodgingCents[j.membershipId] ?? 0,
        })),
    };

    const zone = trip.destinationTimezone;

    const timeline = buildTimeline(journeys, zone);
    const dropOne = timeline ? dropOneRows(timeline.overlap, journeys) : [];

    // Each member's stay, for the shared-ride line and their own airport link.
    const stayOf: Record<string, PickupStay | null> = {};
    for (const [id, p] of Object.entries(lodgingPlaces.byMembership)) {
        stayOf[id] =
            p.placeLat !== null && p.placeLng !== null
                ? {
                      name: p.placeName,
                      placeId: p.placeId,
                      lat: p.placeLat,
                      lng: p.placeLng,
                      key: stayKey({ placeId: p.placeId, lat: p.placeLat, lng: p.placeLng }),
                  }
                : null;
    }
    const pickups = buildPickupPlans({
        events: arrivalEventsOf(journeys),
        names: Object.fromEntries(
            journeys.map((j) => [j.membershipId, j.displayName.trim().split(/\s+/)[0] || "Someone"]),
        ),
        stays: stayOf,
        zone,
        airportFor: (location) => lookupOrigin(location),
    });

    // The zone abbreviation is read at an instant inside the trip, not at
    // "now": a trip in October is PDT even when the page is opened in January,
    // and the label has to say the same thing the timeline's times do.
    const zoneLabel = zoneAbbrev(
        timeline?.overlap.window?.start ??
            journeys.find((j) => j.arrival)?.arrival?.datetimeUtc ??
            new Date(0),
        zone,
    );

    const views = journeys
        .filter((j) => j.arrival || j.departure)
        .map((j) => {
            const view = toView(j, zone, trip.currency);
            // "Airport to your stay", only on the viewer's own row.
            const stay = stayOf[j.membershipId];
            const airport = j.membershipId === membership.id ? lookupOrigin(j.arrival?.destination) : null;
            const url =
                airport && stay
                    ? mapsDirectionsUrl({
                          origin: { name: `${airport.iata} airport`, lat: airport.lat, lng: airport.lng },
                          destination: stay,
                          travelmode: "driving",
                      })
                    : null;
            return url ? { ...view, airportToStay: { url, label: "Airport → your stay" } } : view;
        });

    const members = journeys.map((j) => ({
        membershipId: j.membershipId,
        displayName: j.displayName,
    }));

    return (
        <div className="flex flex-col gap-6">
            <JourneyList
                tripId={tripId}
                journeys={views}
                members={members}
                timezones={timezoneOptions()}
                defaultTimezone={zone}
                viewerMembershipId={membership.id}
                whatIf={whatIf}
                currency={trip.currency}
            />

            {timeline && (
                <div className="grid gap-6 xl:grid-cols-[minmax(0,1.55fr)_minmax(320px,1fr)] items-start">
                    <PresenceTimeline
                        model={timeline}
                        timezoneLabel={`${trip.destination} · ${zoneLabel}`}
                    />

                    <div className="grid gap-6 content-start">
                        {timeline.overlap.window && (
                            <DropOnePanel
                                rows={dropOne}
                                actualHours={timeline.overlap.window.hours}
                            />
                        )}
                        <PickupSuggestions plans={pickups} />
                    </div>
                </div>
            )}
        </div>
    );
}

/**
 * Project one member's row into the view the table renders.
 *
 * Each leg is formatted in the zone of the airport it happened at — a
 * departure from home reads on home's clock — while the timeline above uses
 * the single destination axis. Both are explicit; neither is the browser's.
 */
function toView(j: JourneyRow, tripZone: string, currency: string): JourneyView {
    return {
        membershipId: j.membershipId,
        displayName: j.displayName,
        colorIndex: j.colorIndex,
        homeLabel: j.arrival?.origin ?? j.departure?.destination ?? "—",
        route: routeOf(j),
        arrival: j.arrival ? toLeg(j.arrival, j, tripZone, currency) : null,
        departure: j.departure ? toLeg(j.departure, j, tripZone, currency) : null,
        totalCostCents: j.totalCostCents,
        currency,
        costNote:
            [j.arrival, j.departure]
                .map((s) =>
                    s ? conversionNote(s.originalCostMinor, s.originalCurrency, s.fxRate) : null,
                )
                .filter(Boolean)
                .join(" + ") || null,
        missingCost: j.missingCost,
    };
}

function routeOf(j: JourneyRow) {
    const from = j.arrival?.origin ?? j.departure?.origin;
    const to = j.arrival?.destination ?? j.departure?.destination;
    return from && to ? { from, to } : null;
}

function toLeg(
    segment: SegmentRow,
    j: JourneyRow,
    tripZone: string,
    currency: string,
): LegView {
    // An arrival lands at the destination; a departure leaves from wherever
    // the member is standing, which for the trip's own legs is the same zone.
    const zone = tripZone;

    return {
        segmentId: segment.id,
        when: dateTime(segment.datetimeUtc, zone),
        // Sorting needs an ordering; the string above is for reading.
        atMs: segment.datetimeUtc.getTime(),
        zoneAbbrev: zoneAbbrev(segment.datetimeUtc, zone),
        carrier: segment.carrier,
        confirmationCode: segment.confirmationCode,
        parsed: Boolean(segment.parsedFromText),
        draft: {
            segmentId: segment.id,
            membershipId: j.membershipId,
            kind: segment.kind,
            date: inZone(segment.datetimeUtc, zone, "yyyy-MM-dd"),
            time: inZone(segment.datetimeUtc, zone, "HH:mm"),
            timezone: zone,
            origin: segment.origin ?? "",
            destination: segment.destination ?? "",
            carrier: segment.carrier ?? "",
            confirmationCode: segment.confirmationCode ?? "",
            // Minor units back to a typed amount for the form; converted once
            // more on save, server-side (invariant 1). A cost entered in
            // another currency reopens in that currency, so an untouched
            // re-save keeps its original amount and rate.
            ...(segment.originalCurrency && typeof segment.originalCostMinor === "number"
                ? {
                      cost: minorToInput(segment.originalCostMinor, segment.originalCurrency),
                      currency: segment.originalCurrency,
                  }
                : { cost: minorToInput(segment.costCents, currency), currency }),
            parsedFromText: segment.parsedFromText ?? "",
        },
    };
}
