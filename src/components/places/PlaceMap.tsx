"use client";

/**
 * Google map with labelled pins and optional geodesic lines.
 *
 * Only rendered when a key is configured; callers show the text list instead
 * otherwise, and this component also reports `failed` in text if Google does
 * not load, so a bad key or blocked script degrades to the list rather than a
 * grey box. Everything on the map is also in a text list next to it
 * (invariant 6): colour and position never carry meaning alone.
 *
 * Pins are advanced markers built from DOM nodes with `textContent`, never
 * `innerHTML`, because labels are user-entered. Dark mode follows the OS the
 * same way the app does, via the map's `colorScheme`.
 */

import { useEffect, useRef, useState } from "react";
import { loadGoogleMaps, MAP_ID } from "@/lib/places/loader";
import { greatCircleMidpoint } from "@/lib/places/geo";
import { pickLabels } from "@/lib/places/map-model";

export interface MapPoint {
    id: string;
    kind: "destination" | "lodging" | "activity" | "origin" | "airport";
    label: string;
    detail?: string;
    lat: number;
    lng: number;
    href?: string | null;
    /** CSS colour for origin pins, e.g. `var(--member-2)`. */
    tone?: string;
    /** Short text inside origin pins, e.g. initials. */
    glyph?: string;
}

export interface MapLine {
    id: string;
    from: { lat: number; lng: number };
    to: { lat: number; lng: number };
    color: string;
    /** Great-circle arc (flights). Day plans and pickups use straight lines. */
    geodesic?: boolean;
    /** Dashed stroke, for a leg that is a suggestion rather than a booked route. */
    dashed?: boolean;
}

const GLYPH = { destination: "★", lodging: "⌂", activity: "•", origin: "", airport: "✈" } as const;
const KIND_NAME = {
    destination: "Destination",
    lodging: "Lodging",
    activity: "Activity",
    origin: "Coming from",
    airport: "Airport",
} as const;

/** Kinds that carry a name label under the pin, when there is room for it. */
const LABELLED_KINDS = new Set<MapPoint["kind"]>(["destination", "origin", "airport"]);

/** Destination on top, then stays and airports, so a crowd of origins never hides it. */
const Z_INDEX = { destination: 4, lodging: 3, airport: 3, activity: 2, origin: 1 } as const;

function pinElement(p: MapPoint, showLabel: boolean): HTMLElement {
    const wrap = document.createElement("div");
    wrap.style.cssText = "display:flex;flex-direction:column;align-items:center;gap:2px;";

    const dot = document.createElement("div");
    dot.textContent = p.glyph || GLYPH[p.kind];
    const palette =
        p.kind === "destination"
            ? "background:var(--primary,#5b3fd4);color:var(--on-primary,#fff);"
            : p.kind === "origin"
              ? `background:${p.tone ?? "var(--primary,#5b3fd4)"};color:var(--on-member,#fff);`
              : p.kind === "lodging"
                ? "background:var(--surface,#fff);color:var(--primary,#5b3fd4);"
                : "background:var(--primary-tint,#efebfd);color:var(--primary,#5b3fd4);";
    dot.style.cssText =
        "width:26px;height:26px;border-radius:999px;display:grid;place-items:center;" +
        "font:600 12px var(--font-sans,sans-serif);border:2px solid var(--primary,#5b3fd4);" +
        "box-shadow:0 1px 3px rgba(0,0,0,.35);" +
        palette;
    wrap.appendChild(dot);

    if (showLabel) {
        const label = document.createElement("div");
        label.textContent = p.label;
        label.style.cssText =
            "padding:1px 6px;border-radius:4px;white-space:nowrap;max-width:140px;overflow:hidden;" +
            "text-overflow:ellipsis;font:600 12px var(--font-sans,sans-serif);" +
            "background:var(--surface,#fff);color:var(--text,#1f1d24);" +
            "border:1px solid var(--border-strong,#d6d3cc);";
        wrap.appendChild(label);
    }
    return wrap;
}

function infoContent(p: MapPoint): HTMLElement {
    const box = document.createElement("div");
    box.style.cssText = "font:14px var(--font-sans,sans-serif);color:#1f1d24;max-width:220px;";

    const kind = document.createElement("div");
    kind.textContent = KIND_NAME[p.kind];
    kind.style.cssText = "font-size:12px;color:#6b6873;";
    box.appendChild(kind);

    const title = document.createElement("div");
    title.textContent = p.label;
    title.style.cssText = "font-weight:600;";
    box.appendChild(title);

    if (p.detail) {
        const detail = document.createElement("div");
        detail.textContent = p.detail;
        detail.style.cssText = "font-size:13px;color:#6b6873;";
        box.appendChild(detail);
    }
    if (p.href) {
        const link = document.createElement("a");
        link.href = p.href;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = "Open in Maps";
        link.style.cssText = "display:inline-block;margin-top:4px;color:#5b3fd4;font-weight:600;";
        box.appendChild(link);
    }
    return box;
}

export function PlaceMap({
    points,
    lines = [],
    label,
}: {
    points: MapPoint[];
    lines?: MapLine[];
    /** Accessible name for the map region. */
    label: string;
}) {
    const container = useRef<HTMLDivElement>(null);
    const map = useRef<google.maps.Map | null>(null);
    const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");

    useEffect(() => {
        let cancelled = false;
        const cleanups: Array<() => void> = [];

        (async () => {
            try {
                await loadGoogleMaps();
                const [{ Map, InfoWindow, Polyline }, { LatLngBounds }, { AdvancedMarkerElement }] =
                    await Promise.all([
                        google.maps.importLibrary("maps") as Promise<google.maps.MapsLibrary>,
                        google.maps.importLibrary("core") as Promise<google.maps.CoreLibrary>,
                        google.maps.importLibrary("marker") as Promise<google.maps.MarkerLibrary>,
                    ]);
                if (cancelled || !container.current) return;

                const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
                map.current ??= new Map(container.current, {
                    mapId: MAP_ID,
                    colorScheme: (dark ? "DARK" : "LIGHT") as google.maps.ColorScheme,
                    center: { lat: 20, lng: 0 },
                    zoom: 2,
                    gestureHandling: "cooperative",
                    mapTypeControl: false,
                    streetViewControl: false,
                    fullscreenControl: true,
                });
                const instance = map.current;
                const info = new InfoWindow();
                cleanups.push(() => info.close());

                const bounds = new LatLngBounds();
                const labelled = pickLabels(points.filter((p) => LABELLED_KINDS.has(p.kind)));

                for (const p of points) {
                    const showLabel = labelled.has(p.id);
                    const marker = new AdvancedMarkerElement({
                        map: instance,
                        position: { lat: p.lat, lng: p.lng },
                        content: pinElement(p, showLabel),
                        title: `${KIND_NAME[p.kind]}: ${p.label}`,
                        gmpClickable: true,
                        // A label sits above unlabelled pins of the same kind.
                        zIndex: Z_INDEX[p.kind] * 2 + (showLabel ? 1 : 0),
                    });
                    marker.addEventListener("gmp-click", () => {
                        info.setContent(infoContent(p));
                        info.open({ map: instance, anchor: marker });
                    });
                    cleanups.push(() => {
                        marker.map = null;
                    });
                    bounds.extend({ lat: p.lat, lng: p.lng });
                }

                for (const l of lines) {
                    const line = new Polyline({
                        map: instance,
                        path: [l.from, l.to],
                        geodesic: l.geodesic ?? true,
                        strokeColor: l.color,
                        strokeOpacity: l.dashed ? 0 : 0.85,
                        strokeWeight: 3,
                        icons: l.dashed
                            ? [
                                  {
                                      icon: {
                                          path: "M 0,-1 0,1",
                                          strokeOpacity: 0.85,
                                          strokeColor: l.color,
                                          scale: 3,
                                      },
                                      offset: "0",
                                      repeat: "12px",
                                  },
                              ]
                            : undefined,
                    });
                    cleanups.push(() => line.setMap(null));
                    bounds.extend(l.from);
                    bounds.extend(l.to);
                    // A long geodesic bulges past its endpoints; fit its middle too.
                    if (l.geodesic ?? true) bounds.extend(greatCircleMidpoint(l.from, l.to));
                }

                if (points.length === 1 && lines.length === 0) {
                    instance.setCenter({ lat: points[0].lat, lng: points[0].lng });
                    instance.setZoom(12);
                } else if (!bounds.isEmpty()) {
                    instance.fitBounds(bounds, 56);
                    // Two close pins would otherwise zoom to street level.
                    const once = instance.addListener("idle", () => {
                        once.remove();
                        if ((instance.getZoom() ?? 0) > 14) instance.setZoom(14);
                    });
                }

                setStatus("ready");
            } catch {
                if (!cancelled) setStatus("failed");
            }
        })();

        return () => {
            cancelled = true;
            for (const c of cleanups) c();
        };
    }, [points, lines]);

    return (
        <div>
            <div
                ref={container}
                role="region"
                aria-label={label}
                className="h-[320px] sm:h-[420px] w-full rounded-lg border border-[var(--border)] bg-[var(--track)]"
            />
            {status === "failed" && (
                <p role="status" className="q-caption mt-2">
                    The map could not load. The list has the same places.
                </p>
            )}
        </div>
    );
}
