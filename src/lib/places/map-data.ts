/**
 * Server-side read for the trip map: destination, lodging stays, activity
 * places and where each member is coming from.
 *
 * Starts with `requireMembership` (invariant 5) and queries through Drizzle
 * (invariant 7). Kept apart from the shared list reads so those stay untouched;
 * the cost is one extra read on the overview, over a handful of rows.
 *
 * Origins come from the arrival segment's stored coordinates, falling back to
 * the offline airport table for segments saved before coordinates were derived.
 */

import { and, asc, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { activities, lodging, memberships, segments, trips, users } from "@/db/schema";
import { requireMembership } from "@/lib/auth";
import { lookupOrigin } from "./airports";
import { timezoneForCoords } from "./timezone";
import { mapsSearchUrl } from "./maps-links";
import {
    buildOriginRows,
    groupStays,
    referenceInstantMs,
    type OriginInput,
    type OriginRow,
    type StayPin,
} from "./map-model";

export interface ActivityPin {
    id: string;
    title: string;
    placeName: string;
    lat: number;
    lng: number;
    href: string | null;
}

export interface TripMapData {
    destination: { name: string; lat: number; lng: number; zone: string; href: string | null } | null;
    origins: OriginRow[];
    unplacedOrigins: string[];
    stays: StayPin[];
    activityPins: ActivityPin[];
}

export async function loadTripMapData(tripId: string): Promise<TripMapData> {
    await requireMembership(tripId);

    const [[trip], memberRows, stayRows, activityRows] = await Promise.all([
        db.select().from(trips).where(eq(trips.id, tripId)),
        db
            .select({
                membershipId: memberships.id,
                name: users.displayName,
                colorIndex: memberships.colorIndex,
                segmentKind: segments.kind,
                datetimeUtc: segments.datetimeUtc,
                origin: segments.origin,
                originLat: segments.originLat,
                originLng: segments.originLng,
            })
            .from(memberships)
            .innerJoin(users, eq(users.id, memberships.userId))
            .leftJoin(segments, eq(segments.membershipId, memberships.id))
            .where(eq(memberships.tripId, tripId))
            .orderBy(asc(memberships.joinedAt), asc(segments.datetimeUtc)),
        db
            .select({
                name: users.displayName,
                placeName: lodging.placeName,
                placeId: lodging.placeId,
                lat: lodging.placeLat,
                lng: lodging.placeLng,
            })
            .from(lodging)
            .innerJoin(memberships, eq(memberships.id, lodging.membershipId))
            .innerJoin(users, eq(users.id, memberships.userId))
            .where(eq(memberships.tripId, tripId))
            .orderBy(asc(memberships.joinedAt)),
        db
            .select({
                id: activities.id,
                title: activities.title,
                placeName: activities.placeName,
                placeId: activities.placeId,
                lat: activities.placeLat,
                lng: activities.placeLng,
            })
            .from(activities)
            .where(and(eq(activities.tripId, tripId), ne(activities.status, "cancelled")))
            .orderBy(asc(activities.startsAtUtc), asc(activities.createdAt)),
    ]);

    const hasDestination =
        trip && trip.destinationLat !== null && trip.destinationLng !== null;

    // One input per member: the latest arrival's origin wins, as in the journeys list.
    const byMember = new Map<string, OriginInput>();
    const arrivalsMs: number[] = [];

    for (const r of memberRows) {
        let input = byMember.get(r.membershipId);
        if (!input) {
            input = {
                name: r.name,
                colorIndex: r.colorIndex,
                originText: null,
                airportCity: null,
                lat: null,
                lng: null,
                zone: null,
            };
            byMember.set(r.membershipId, input);
        }
        if (r.segmentKind !== "arrival" || !r.datetimeUtc) continue;

        arrivalsMs.push(r.datetimeUtc.getTime());

        const hit = lookupOrigin(r.origin);
        let lat = r.originLat ?? hit?.lat ?? null;
        let lng = r.originLng ?? hit?.lng ?? null;
        if (lat === null || lng === null) {
            lat = null;
            lng = null;
        }

        input.originText = r.origin;
        input.airportCity = hit?.city ?? null;
        input.lat = lat;
        input.lng = lng;
        input.zone = lat !== null && lng !== null ? timezoneForCoords(lat, lng) : null;
    }

    // Members with no arrival yet have nothing to place and are not "unplaced":
    // the journeys screen already asks them for a flight.
    const inputs = [...byMember.values()].filter((m) => m.originText !== null);

    const destination = hasDestination
        ? {
              name: trip.destination,
              lat: trip.destinationLat as number,
              lng: trip.destinationLng as number,
              zone: trip.destinationTimezone,
              href: mapsSearchUrl({
                  name: trip.destination,
                  placeId: trip.destinationPlaceId,
                  lat: trip.destinationLat,
                  lng: trip.destinationLng,
              }),
          }
        : null;

    const { rows, unplaced } = destination
        ? buildOriginRows(inputs, destination, referenceInstantMs(trip.startDate, arrivalsMs))
        : { rows: [], unplaced: [] as string[] };

    return {
        destination,
        origins: rows,
        unplacedOrigins: unplaced,
        stays: groupStays(
            stayRows.map((s) => ({
                memberName: s.name,
                placeName: s.placeName,
                placeId: s.placeId,
                lat: s.lat,
                lng: s.lng,
            })),
        ),
        activityPins: activityRows.flatMap((a) =>
            a.lat !== null && a.lng !== null
                ? [
                      {
                          id: a.id,
                          title: a.title,
                          placeName: a.placeName ?? a.title,
                          lat: a.lat,
                          lng: a.lng,
                          href: mapsSearchUrl({
                              name: a.placeName ?? a.title,
                              placeId: a.placeId,
                              lat: a.lat,
                              lng: a.lng,
                          }),
                      },
                  ]
                : [],
        ),
    };
}

export interface ActivityPlaces {
    byActivity: Record<string, { placeId: string | null; lat: number | null; lng: number | null }>;
    destination: { lat: number; lng: number } | null;
}

/** Coordinates for the Activities screen: the place columns the shared list read omits. */
export async function loadActivityPlaces(tripId: string): Promise<ActivityPlaces> {
    await requireMembership(tripId);

    const [[trip], rows] = await Promise.all([
        db
            .select({ lat: trips.destinationLat, lng: trips.destinationLng })
            .from(trips)
            .where(eq(trips.id, tripId)),
        db
            .select({
                id: activities.id,
                placeId: activities.placeId,
                lat: activities.placeLat,
                lng: activities.placeLng,
            })
            .from(activities)
            .where(eq(activities.tripId, tripId)),
    ]);

    return {
        byActivity: Object.fromEntries(
            rows.map((r) => [r.id, { placeId: r.placeId, lat: r.lat, lng: r.lng }]),
        ),
        destination:
            trip && trip.lat !== null && trip.lng !== null ? { lat: trip.lat, lng: trip.lng } : null,
    };
}

export interface LodgingPlaces {
    byMembership: Record<
        string,
        {
            placeName: string | null;
            placeId: string | null;
            placeLat: number | null;
            placeLng: number | null;
        }
    >;
    destination: { lat: number; lng: number } | null;
}

/** Place columns for the Lodging screen, keyed by membership id. */
export async function loadLodgingPlaces(tripId: string): Promise<LodgingPlaces> {
    await requireMembership(tripId);

    const [[trip], rows] = await Promise.all([
        db
            .select({ lat: trips.destinationLat, lng: trips.destinationLng })
            .from(trips)
            .where(eq(trips.id, tripId)),
        db
            .select({
                membershipId: lodging.membershipId,
                placeName: lodging.placeName,
                placeId: lodging.placeId,
                placeLat: lodging.placeLat,
                placeLng: lodging.placeLng,
            })
            .from(lodging)
            .innerJoin(memberships, eq(memberships.id, lodging.membershipId))
            .where(eq(memberships.tripId, tripId)),
    ]);

    return {
        byMembership: Object.fromEntries(
            rows.map((r) => [
                r.membershipId,
                {
                    placeName: r.placeName,
                    placeId: r.placeId,
                    placeLat: r.placeLat,
                    placeLng: r.placeLng,
                },
            ]),
        ),
        destination:
            trip && trip.lat !== null && trip.lng !== null ? { lat: trip.lat, lng: trip.lng } : null,
    };
}
