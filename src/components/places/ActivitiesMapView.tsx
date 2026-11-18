"use client";

/**
 * The Activities screen's map view: pins for every visible activity that has a
 * picked place, with a text list beneath carrying the same facts (invariant 6).
 * Only mounted when the toggle is on, which is only offered with a Google key.
 */

import { useMemo } from "react";
import { CircleAlert } from "lucide-react";
import { LazyPlaceMap } from "@/components/places/LazyPlaceMap";
import type { MapPoint } from "@/components/places/PlaceMap";
import { mapsSearchUrl } from "@/lib/places/maps-links";

interface Placed {
    id: string;
    title: string;
    placeName: string | null;
    placeId?: string | null;
    placeLat?: number | null;
    placeLng?: number | null;
    when: string | null;
}

export function ActivitiesMapView({ activities }: { activities: Placed[] }) {
    const placed = useMemo(
        () =>
            activities.filter(
                (a): a is Placed & { placeLat: number; placeLng: number } =>
                    typeof a.placeLat === "number" && typeof a.placeLng === "number",
            ),
        [activities],
    );

    const points = useMemo<MapPoint[]>(
        () =>
            placed.map((a) => ({
                id: a.id,
                kind: "activity",
                label: a.title,
                detail: [a.placeName, a.when].filter(Boolean).join(" · "),
                lat: a.placeLat,
                lng: a.placeLng,
                href: mapsSearchUrl({
                    name: a.placeName ?? a.title,
                    placeId: a.placeId,
                    lat: a.placeLat,
                    lng: a.placeLng,
                }),
            })),
        [placed],
    );

    const unpinned = activities.length - placed.length;

    return (
        <section className="q-card p-5 sm:p-6" aria-labelledby="activities-map-heading">
            <h2 id="activities-map-heading" className="q-card-title">
                Activities on the map
            </h2>

            {points.length > 0 ? (
                <div className="mt-4">
                    <LazyPlaceMap points={points} label="Map of activity places" eager />
                </div>
            ) : (
                <p className="q-caption mt-2">No activity here has a place picked yet.</p>
            )}

            {placed.length > 0 && (
                <ul className="flex flex-col gap-2 mt-4">
                    {placed.map((a) => (
                        <li key={a.id} className="text-[14px]">
                            <span className="font-medium">{a.title}</span>
                            <span className="q-caption">
                                {a.placeName ? ` · ${a.placeName}` : ""}
                                {a.when ? ` · ${a.when}` : ""}
                            </span>
                        </li>
                    ))}
                </ul>
            )}

            {unpinned > 0 && (
                <p className="q-caption mt-3 flex items-start gap-1.5">
                    <CircleAlert
                        size={15}
                        strokeWidth={1.75}
                        className="text-[var(--warning)] shrink-0 mt-0.5"
                        aria-hidden="true"
                    />
                    <span>
                        {unpinned} {unpinned === 1 ? "activity has" : "activities have"} no picked
                        place, so {unpinned === 1 ? "it is" : "they are"} not on the map.
                    </span>
                </p>
            )}
        </section>
    );
}
