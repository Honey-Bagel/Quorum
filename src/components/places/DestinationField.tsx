"use client";

/**
 * The trip destination field, shared by trip creation and trip settings.
 *
 * Picking a place asks the server for the IANA zone at those coordinates
 * (`timezoneForPlace`, an offline lookup that never ships to the browser) and
 * hands it to `onZone` so the parent can pre-select its timezone control. The
 * zone select stays authoritative and required (invariant 2): this only
 * suggests, and says so in text.
 */

import { useState } from "react";
import { CircleAlert } from "lucide-react";
import { PlacePicker, type PlaceDefault } from "@/components/places/PlacePicker";
import { timezoneForPlace } from "@/lib/places/actions";

export function DestinationField({
    error,
    defaultValue,
    timezones,
    onZone,
}: {
    error?: string;
    defaultValue?: PlaceDefault;
    timezones: { value: string; label: string }[];
    /** Called with the suggested IANA zone after a place is picked. */
    onZone: (zone: string) => void;
}) {
    const [suggested, setSuggested] = useState<string | null>(null);

    return (
        <div>
            <label htmlFor="destination" className="q-label">
                Destination
            </label>
            <PlacePicker
                id="destination"
                name="destination"
                defaultValue={defaultValue}
                placeholder="Portland, Oregon"
                required
                hasError={Boolean(error)}
                describedBy={error ? "destination-error" : undefined}
                valueFormat="full"
                types={["locality", "administrative_area_level_1", "administrative_area_level_2", "country"]}
                onSelect={(place) => {
                    timezoneForPlace(place.lat, place.lng)
                        .then((zone) => {
                            if (zone && timezones.some((t) => t.value === zone)) {
                                onZone(zone);
                                setSuggested(zone);
                            }
                        })
                        .catch(() => {});
                }}
                onClear={() => setSuggested(null)}
            />
            {suggested && (
                <span className="q-hint" role="status">
                    Timezone set to {suggested.replace(/_/g, " ")} from the destination. Change it
                    below if the trip runs on another clock.
                </span>
            )}
            {error && (
                <p id="destination-error" role="alert" className="q-form-error mt-1.5">
                    <CircleAlert
                        size={15}
                        strokeWidth={1.75}
                        className="shrink-0 mt-px"
                        aria-hidden="true"
                    />
                    <span>{error}</span>
                </p>
            )}
        </div>
    );
}
