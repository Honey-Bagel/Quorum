/**
 * The overview's "where everyone is" card. A server component: it reads the map
 * data, renders the text list (which is the whole feature when no Google key is
 * set) and mounts the lazy map above it when one is.
 *
 * Invariant 6: the list carries every fact the map shows. Colour only links a
 * line on the map to its row; the row says name, city, distance and clock
 * difference in words.
 */

import { CircleAlert, ExternalLink, MapPin } from "lucide-react";
import { loadTripMapData } from "@/lib/places/map-data";
import { memberLineColor } from "@/lib/places/map-model";
import { mapsSearchUrl } from "@/lib/places/maps-links";
import { mapsEnabled } from "@/lib/places/loader";
import { initialsOf, memberTone } from "@/components/Avatar";
import { LazyPlaceMap } from "@/components/places/LazyPlaceMap";
import { DayPlanPanel } from "@/components/places/DayPlanPanel";
import { buildDayPlans } from "@/lib/places/day-plan";
import type { MapLine, MapPoint } from "@/components/places/PlaceMap";

function stayUrl(s: { placeName: string; placeId: string | null; lat: number; lng: number }) {
    return mapsSearchUrl({ name: s.placeName, placeId: s.placeId, lat: s.lat, lng: s.lng });
}

export async function TripMapSection({ tripId }: { tripId: string }) {
    const data = await loadTripMapData(tripId);
    const { destination, origins, unplacedOrigins, stays, activityPins, viewerStay, planActivities } =
        data;
    const plans = destination ? buildDayPlans(planActivities, destination.zone, viewerStay) : null;

    if (!destination && stays.length === 0 && activityPins.length === 0) return null;

    const points: MapPoint[] = [];
    const lines: MapLine[] = [];

    if (destination) {
        points.push({
            id: "destination",
            kind: "destination",
            label: destination.name,
            lat: destination.lat,
            lng: destination.lng,
            href: destination.href,
        });
    }
    for (const o of origins) {
        points.push({
            id: `origin-${o.name}`,
            kind: "origin",
            label: o.name,
            detail: o.line,
            lat: o.lat,
            lng: o.lng,
            tone: memberTone(o.colorIndex),
            glyph: initialsOf(o.name),
        });
        if (destination) {
            lines.push({
                id: `line-${o.name}`,
                from: { lat: o.lat, lng: o.lng },
                to: { lat: destination.lat, lng: destination.lng },
                color: memberLineColor(o.colorIndex),
            });
        }
    }
    for (const s of stays) {
        points.push({
            id: `stay-${s.key}`,
            kind: "lodging",
            label: s.placeName,
            detail: `Staying: ${s.people.join(", ")}`,
            lat: s.lat,
            lng: s.lng,
        });
    }
    for (const a of activityPins) {
        points.push({
            id: `activity-${a.id}`,
            kind: "activity",
            label: a.title,
            detail: a.placeName,
            lat: a.lat,
            lng: a.lng,
            href: a.href,
        });
    }

    return (
        <section className="q-card p-5 sm:p-6 mt-6" aria-labelledby="trip-map-heading">
            <h2 id="trip-map-heading" className="q-card-title">
                Where everyone is coming from
            </h2>
            <p className="q-caption mt-1.5">
                {destination
                    ? `Distance to ${destination.name}, and how far each person's clock sits from it.`
                    : "Places on this trip."}
            </p>

            {mapsEnabled() && points.length > 0 && (
                <div className="mt-4">
                    <LazyPlaceMap
                        points={points}
                        lines={lines}
                        label="Map of the destination, stays, activities and where each member is coming from"
                    />
                </div>
            )}

            {origins.length > 0 && (
                <ul className="flex flex-col gap-2.5 mt-4">
                    {origins.map((o) => (
                        <li key={o.name} className="flex items-start gap-3 text-[14px]">
                            <span
                                aria-hidden="true"
                                className="mt-2 h-[3px] w-5 shrink-0 rounded-full"
                                style={{ background: memberLineColor(o.colorIndex) }}
                            />
                            <span className="tabular min-w-0">{o.line}</span>
                        </li>
                    ))}
                </ul>
            )}

            {unplacedOrigins.length > 0 && (
                <p className="q-caption mt-3 flex items-start gap-1.5">
                    <CircleAlert
                        size={15}
                        strokeWidth={1.75}
                        className="text-[var(--warning)] shrink-0 mt-0.5"
                        aria-hidden="true"
                    />
                    <span>
                        Not placed: {unplacedOrigins.join(", ")}. Use a city or airport code as the
                        journey origin to include them.
                    </span>
                </p>
            )}

            {plans && (plans.days.length > 0 || plans.undated > 0) && (
                <div className="mt-5 pt-5 border-t border-[var(--border)]">
                    <h3 className="text-[13px] font-semibold mb-3">Day plan</h3>
                    <DayPlanPanel
                        plans={plans}
                        start={viewerStay}
                        mapLabel="Map of one day's activities in time order"
                    />
                </div>
            )}

            {(stays.length > 0 || activityPins.length > 0) && (
                <div className="grid gap-5 sm:grid-cols-2 mt-5 pt-5 border-t border-[var(--border)]">
                    {stays.length > 0 && (
                        <div>
                            <h3 className="text-[13px] font-semibold">Staying</h3>
                            <ul className="flex flex-col gap-2 mt-2">
                                {stays.map((s) => (
                                    <li key={s.key} className="text-[14px]">
                                        <span className="inline-flex items-start gap-1.5">
                                            <MapPin
                                                size={15}
                                                strokeWidth={1.75}
                                                className="mt-0.5 shrink-0"
                                                aria-hidden="true"
                                            />
                                            <span>
                                                {s.placeName}
                                                <span className="q-caption block">
                                                    {s.people.join(", ")}
                                                    {stayUrl(s) && (
                                                        <>
                                                            {" · "}
                                                            <a
                                                                href={stayUrl(s) ?? undefined}
                                                                target="_blank"
                                                                rel="noopener noreferrer"
                                                                className="underline"
                                                            >
                                                                Open in Maps
                                                            </a>
                                                        </>
                                                    )}
                                                </span>
                                            </span>
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                    {activityPins.length > 0 && (
                        <div>
                            <h3 className="text-[13px] font-semibold">Activity places</h3>
                            <ul className="flex flex-col gap-2 mt-2">
                                {activityPins.map((a) => (
                                    <li key={a.id} className="text-[14px]">
                                        {a.title}
                                        <span className="q-caption block">
                                            {a.placeName}
                                            {a.href && (
                                                <>
                                                    {" · "}
                                                    <a
                                                        href={a.href}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="underline inline-flex items-center gap-1"
                                                    >
                                                        Open in Maps
                                                        <ExternalLink
                                                            size={12}
                                                            strokeWidth={1.75}
                                                            aria-hidden="true"
                                                        />
                                                    </a>
                                                </>
                                            )}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                </div>
            )}
        </section>
    );
}
