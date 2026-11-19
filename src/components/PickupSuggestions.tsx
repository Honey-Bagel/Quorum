/**
 * Shared airport pickups: arrivals landing within 90 minutes of each other at
 * the same airport, from `clusterArrivals`.
 *
 * Clusters only ever form within one location, so this never suggests sharing
 * a ride between two airports. Each cluster reads as text first (who lands
 * when, and a Shared ride directions link once two or more share a stay); the
 * map, when a Google key is set, shows the same airport pins and airport to
 * stay lines (invariant 6: the map adds nothing the text does not say).
 * Times arrive formatted in the trip zone (invariant 2).
 */

import { Car, Navigation } from "lucide-react";
import { LazyPlaceMap } from "@/components/places/LazyPlaceMap";
import type { MapLine, MapPoint } from "@/components/places/PlaceMap";
import { mapsEnabled } from "@/lib/places/loader";
import type { PickupPlan } from "@/lib/places/pickup-plan";

const RIDE_COLOR = "#3b8fd9";

export function PickupSuggestions({ plans }: { plans: PickupPlan[] }) {
    if (plans.length === 0) return null;

    const points: MapPoint[] = [];
    const lines: MapLine[] = [];
    const seenStays = new Set<string>();

    for (const p of plans) {
        if (!p.airport) continue;
        points.push({
            id: `airport-${p.key}`,
            kind: "airport",
            label: `${p.airport.iata} · ${p.whoLands}`,
            detail: `${p.airport.city}. Lands: ${p.whoLands}`,
            lat: p.airport.lat,
            lng: p.airport.lng,
        });
        if (p.stay) {
            if (!seenStays.has(p.stay.key)) {
                seenStays.add(p.stay.key);
                points.push({
                    id: `stay-${p.stay.key}`,
                    kind: "lodging",
                    label: p.stay.name?.trim() || "Shared stay",
                    detail: "Where the shared ride goes",
                    lat: p.stay.lat,
                    lng: p.stay.lng,
                });
            }
            lines.push({
                id: `ride-${p.key}`,
                from: { lat: p.airport.lat, lng: p.airport.lng },
                to: { lat: p.stay.lat, lng: p.stay.lng },
                color: RIDE_COLOR,
                geodesic: false,
                dashed: true,
            });
        }
    }

    return (
        <section className="q-card p-5 sm:p-6" aria-labelledby="pickups-heading">
            <div className="flex items-center gap-2.5">
                <Car
                    size={20}
                    strokeWidth={1.75}
                    className="text-[var(--text-muted)]"
                    aria-hidden="true"
                />
                <h2 id="pickups-heading" className="q-card-title">
                    Could share a ride
                </h2>
            </div>

            {mapsEnabled() && points.length > 0 && (
                <div className="mt-4">
                    <LazyPlaceMap
                        points={points}
                        lines={lines}
                        label="Map of airports where arrivals could share a ride, and the stay they would go to"
                    />
                </div>
            )}

            <ul className="mt-4 space-y-3.5">
                {plans.map((p) => (
                    <li key={p.key} className="text-[13px]">
                        <p className="font-medium">
                            {joinNames(p.arrivals.map((a) => a.name))} land
                            {p.location ? ` at ${p.location}` : ""} within{" "}
                            <span className="tabular">{p.spanMinutes} min</span> of each other
                        </p>
                        <p className="q-caption mt-0.5 tabular">{p.whoLands}</p>
                        {p.directionsUrl && p.stay && (
                            <p className="q-caption mt-0.5">
                                <a
                                    href={p.directionsUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="underline inline-flex items-center gap-1"
                                >
                                    <Navigation size={12} strokeWidth={1.75} aria-hidden="true" />
                                    Shared ride: directions
                                    <span className="q-sr-only">
                                        {" "}
                                        from {p.airport?.iata} to {p.stay.name?.trim() || "the stay"}
                                    </span>
                                </a>
                                {p.distance && (
                                    <span className="tabular">
                                        {" · "}
                                        {p.distance} to {p.stay.name?.trim() || "the stay"}
                                    </span>
                                )}
                            </p>
                        )}
                    </li>
                ))}
            </ul>
        </section>
    );
}

function joinNames(names: string[]) {
    if (names.length <= 1) return names[0] ?? "";
    if (names.length === 2) return `${names[0]} and ${names[1]}`;
    return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
