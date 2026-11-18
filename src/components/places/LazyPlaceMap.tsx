"use client";

/**
 * Loads the map code and the Google script only once the slot is near the
 * viewport, so a map below the fold costs nothing on first paint. The
 * placeholder holds the map's height, so nothing shifts when it arrives.
 */

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import type { MapLine, MapPoint } from "@/components/places/PlaceMap";

const PlaceMap = dynamic(() => import("@/components/places/PlaceMap").then((m) => m.PlaceMap), {
    ssr: false,
    loading: () => <MapSlot />,
});

function MapSlot() {
    return (
        <div
            className="h-[320px] sm:h-[420px] w-full rounded-lg border border-[var(--border)] bg-[var(--track)]"
            aria-hidden="true"
        />
    );
}

export function LazyPlaceMap({
    points,
    lines,
    label,
    eager = false,
}: {
    points: MapPoint[];
    lines?: MapLine[];
    label: string;
    /** Skip the viewport wait, for a map the user just asked to see. */
    eager?: boolean;
}) {
    const slot = useRef<HTMLDivElement>(null);
    const [near, setNear] = useState(false);

    useEffect(() => {
        const el = slot.current;
        if (!el || typeof IntersectionObserver === "undefined") return;
        const io = new IntersectionObserver(
            (entries) => {
                if (entries.some((e) => e.isIntersecting)) {
                    setNear(true);
                    io.disconnect();
                }
            },
            { rootMargin: "300px" },
        );
        io.observe(el);
        return () => io.disconnect();
    }, []);

    // Without IntersectionObserver (very old browsers) the slot stays a
    // placeholder and the text list beside it carries the information.
    return (
        <div ref={slot}>
            {eager || near ? <PlaceMap points={points} lines={lines} label={label} /> : <MapSlot />}
        </div>
    );
}
