"use client";

/**
 * One day's plan: a day selector, the map (when a key is set) and the ordered
 * list that is the whole feature when it is not.
 *
 * Invariant 6: every fact on the map is in the list: order, time, place,
 * distance from the previous stop and a Directions link per leg. Invariant 2:
 * the plans arrive already formatted in the trip zone; nothing here reads a
 * clock or a zone.
 *
 * The plan is built by the pure `buildDayPlans`. The server page or the screen
 * that owns the activity rows calls it, so this component only picks a day.
 */

import { useMemo, useState, type ReactNode } from "react";
import { CircleAlert, Navigation } from "lucide-react";
import { LazyPlaceMap } from "@/components/places/LazyPlaceMap";
import type { MapLine, MapPoint } from "@/components/places/PlaceMap";
import { mapsEnabled } from "@/lib/places/loader";
import { undatedNote, type DayPlans } from "@/lib/places/day-plan";
import { mapsSearchUrl } from "@/lib/places/maps-links";

export interface DayPlanStart {
    name: string;
    placeId?: string | null;
    lat: number;
    lng: number;
}

/** Straight-line legs; a blue that reads on both the light and dark map. */
const LEG_COLOR = "#3b8fd9";

export function DayPlanPanel({
    plans,
    start,
    mapLabel,
    eager = false,
}: {
    plans: DayPlans;
    start: DayPlanStart | null;
    mapLabel: string;
    /** Skip the viewport wait, for a map the user just asked to see. */
    eager?: boolean;
}) {
    const [chosen, setChosen] = useState<string | null>(null);
    const day = plans.days.find((d) => d.key === chosen) ?? plans.days[0] ?? null;

    const { points, lines } = useMemo(() => {
        const pts: MapPoint[] = [];
        const lns: MapLine[] = [];
        if (!day) return { points: pts, lines: lns };

        if (start && day.stops.length > 0) {
            pts.push({
                id: "plan-start",
                kind: "lodging",
                label: start.name,
                detail: "Your stay, where the day starts",
                lat: start.lat,
                lng: start.lng,
                href: mapsSearchUrl({
                    name: start.name,
                    placeId: start.placeId,
                    lat: start.lat,
                    lng: start.lng,
                }),
            });
        }
        let prev: { lat: number; lng: number } | null = start;
        for (const s of day.stops) {
            pts.push({
                id: `plan-${s.id}`,
                kind: "activity",
                label: s.title,
                detail: [s.timeLabel, s.placeName !== s.title ? s.placeName : null, s.legLabel]
                    .filter(Boolean)
                    .join(" · "),
                glyph: String(s.n),
                lat: s.lat,
                lng: s.lng,
                href: s.placeUrl,
            });
            if (prev) {
                lns.push({
                    id: `leg-${s.id}`,
                    from: { lat: prev.lat, lng: prev.lng },
                    to: { lat: s.lat, lng: s.lng },
                    color: LEG_COLOR,
                    geodesic: false,
                });
            }
            prev = { lat: s.lat, lng: s.lng };
        }
        return { points: pts, lines: lns };
    }, [day, start]);

    const note = undatedNote(plans.undated);

    return (
        <div>
            {plans.days.length > 1 && (
                <div
                    className="flex flex-wrap items-center gap-2.5"
                    role="group"
                    aria-label="Choose a day"
                >
                    {plans.days.map((d) => (
                        <button
                            key={d.key}
                            type="button"
                            className="q-pill"
                            aria-pressed={day?.key === d.key}
                            onClick={() => setChosen(d.key)}
                        >
                            {d.label}{" "}
                            <span className="q-pill-count tabular">{d.stops.length}</span>
                        </button>
                    ))}
                </div>
            )}

            {day ? (
                <>
                    {plans.days.length === 1 && (
                        <h3 className="text-[13px] font-semibold">{day.label}</h3>
                    )}

                    {mapsEnabled() && day.stops.length > 0 && (
                        <div className="mt-4">
                            <LazyPlaceMap
                                points={points}
                                lines={lines}
                                label={mapLabel}
                                eager={eager}
                            />
                        </div>
                    )}

                    {day.stops.length > 0 ? (
                        <>
                            {start && (
                                <p className="q-caption mt-4">Starting from {start.name}</p>
                            )}
                            <ol className="flex flex-col gap-2.5 mt-2">
                                {day.stops.map((s) => (
                                    <li key={s.id} className="text-[14px]">
                                        <span className="tabular font-medium">
                                            {s.n} · {s.timeLabel}
                                        </span>{" "}
                                        {s.title}
                                        {s.placeName !== s.title && (
                                            <span className="text-[var(--text-muted)]">
                                                {" "}
                                                ({s.placeName})
                                            </span>
                                        )}
                                        {(s.legLabel || s.directionsUrl) && (
                                            <span className="q-caption block">
                                                {s.legLabel && (
                                                    <span className="tabular">{s.legLabel}</span>
                                                )}
                                                {s.legLabel && s.directionsUrl && " · "}
                                                {s.directionsUrl && (
                                                    <a
                                                        href={s.directionsUrl}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="underline inline-flex items-center gap-1"
                                                    >
                                                        <Navigation
                                                            size={12}
                                                            strokeWidth={1.75}
                                                            aria-hidden="true"
                                                        />
                                                        Directions
                                                        <span className="q-sr-only">
                                                            {" "}
                                                            to {s.placeName}
                                                        </span>
                                                    </a>
                                                )}
                                            </span>
                                        )}
                                    </li>
                                ))}
                            </ol>
                        </>
                    ) : (
                        <p className="q-caption mt-3">No activity with a place on this day.</p>
                    )}

                    {day.noPlaceCount > 0 && (
                        <Note>
                            {day.noPlaceCount}{" "}
                            {day.noPlaceCount === 1 ? "activity has" : "activities have"} no picked
                            place on {day.label}, so {day.noPlaceCount === 1 ? "it is" : "they are"}{" "}
                            not on the plan.
                        </Note>
                    )}
                </>
            ) : (
                <p className="q-caption">No activity has a start time yet, so there is no day to plan.</p>
            )}

            {note && <Note>{note}</Note>}
        </div>
    );
}

function Note({ children }: { children: ReactNode }) {
    return (
        <p className="q-caption mt-3 flex items-start gap-1.5">
            <CircleAlert
                size={15}
                strokeWidth={1.75}
                className="text-[var(--warning)] shrink-0 mt-0.5"
                aria-hidden="true"
            />
            <span>{children}</span>
        </p>
    );
}
