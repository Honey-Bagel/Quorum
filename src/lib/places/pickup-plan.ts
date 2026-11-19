/**
 * Airport pickups, ready for the map: each shared-ride cluster with its airport
 * pin, who lands when, and (when two or more of them share a stay) the ride
 * from the airport to that stay.
 *
 * Pure: the caller resolves airport codes and stays (both need server data) and
 * passes them in. Clusters come from `clusterArrivals`, so they only ever form
 * within one airport. Invariant 2: times go through `format.ts` in the trip zone.
 */

import { clusterArrivals, type ArrivalEvent } from "@/lib/overlap";
import { timeOnly } from "@/lib/format";
import { formatKm, haversineKm } from "./geo";
import { mapsDirectionsUrl, type PlaceRef } from "./maps-links";

export interface PickupAirport {
    iata: string;
    city: string;
    lat: number;
    lng: number;
}

export interface PickupStay extends PlaceRef {
    lat: number;
    lng: number;
    /** Stable identity for "same place" (place id, else rounded coords). */
    key: string;
}

export interface PickupPlan {
    key: string;
    location: string | null;
    /** "Maya 3:10pm, Sam 3:40pm" */
    whoLands: string;
    arrivals: { memberId: string; name: string; timeLabel: string }[];
    airport: PickupAirport | null;
    stay: PickupStay | null;
    /** "12 km" airport to stay, when both are known. */
    distance: string | null;
    /** Shared-ride directions, airport to stay. */
    directionsUrl: string | null;
    startsAt: number;
    endsAt: number;
    spanMinutes: number;
}

export function stayKey(s: { placeId?: string | null; lat: number; lng: number }): string {
    return s.placeId || `${s.lat.toFixed(4)},${s.lng.toFixed(4)}`;
}

export function buildPickupPlans({
    events,
    names,
    stays,
    zone,
    airportFor,
}: {
    events: ArrivalEvent[];
    /** First names by member id. */
    names: Record<string, string>;
    /** Each member's lodging place, when they have one. */
    stays: Record<string, PickupStay | null | undefined>;
    zone: string;
    airportFor: (location: string | null) => PickupAirport | null;
}): PickupPlan[] {
    const atByMember = new Map(events.map((e) => [e.memberId, e.at]));

    return clusterArrivals(events).map((c) => {
        const arrivals = c.memberIds.map((id) => ({
            memberId: id,
            name: names[id] ?? "Someone",
            timeLabel: timeOnly(atByMember.get(id) ?? c.start, zone),
        }));

        // The stay that most of the cluster shares, needing at least two so a
        // lone member's hotel is not presented as a group destination.
        const tally = new Map<string, { stay: PickupStay; n: number }>();
        for (const id of c.memberIds) {
            const s = stays[id];
            if (!s) continue;
            const hit = tally.get(s.key);
            if (hit) hit.n += 1;
            else tally.set(s.key, { stay: s, n: 1 });
        }
        const best = [...tally.values()].sort((a, b) => b.n - a.n)[0];
        const stay = best && best.n >= 2 ? best.stay : null;

        const airport = airportFor(c.location);

        return {
            key: `${c.location ?? "unknown"}-${c.start}`,
            location: c.location,
            whoLands: arrivals.map((a) => `${a.name} ${a.timeLabel}`).join(", "),
            arrivals,
            airport,
            stay,
            distance: airport && stay ? formatKm(haversineKm(airport, stay)) : null,
            directionsUrl:
                airport && stay
                    ? mapsDirectionsUrl({
                          origin: { name: `${airport.iata} airport`, lat: airport.lat, lng: airport.lng },
                          destination: stay,
                          travelmode: "driving",
                      })
                    : null,
            startsAt: c.start,
            endsAt: c.end,
            spanMinutes: Math.round((c.end - c.start) / 60_000),
        };
    });
}
