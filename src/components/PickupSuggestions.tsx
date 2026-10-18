/**
 * Shared airport pickups — arrivals landing within 90 minutes of each other at
 * the same airport, from `clusterArrivals`.
 *
 * Another solver output that nothing rendered until now. Clusters only ever
 * form within one location, so this never suggests sharing a ride between two
 * airports.
 */

import { Car } from "lucide-react";
import { timeOnly } from "@/lib/format";
import type { PickupSuggestion } from "@/lib/journeys";

export function PickupSuggestions({
    suggestions,
    timezone,
}: {
    suggestions: PickupSuggestion[];
    timezone: string;
}) {
    if (suggestions.length === 0) return null;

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

            <ul className="mt-4 space-y-3.5">
                {suggestions.map((s) => (
                    <li key={`${s.location ?? "unknown"}-${s.startsAt}`} className="text-[13px]">
                        <p className="font-medium">
                            {joinNames(s.memberNames)} land
                            {s.location ? ` at ${s.location}` : ""} within{" "}
                            <span className="tabular">{s.spanMinutes} min</span> of each other
                        </p>
                        <p className="q-caption mt-0.5 tabular">
                            {timeOnly(s.startsAt, timezone)} – {timeOnly(s.endsAt, timezone)}
                        </p>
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
