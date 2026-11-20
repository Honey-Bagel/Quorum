"use client";

/**
 * Place field: an accessible combobox over Google Places (New) autocomplete.
 *
 * Contract with the forms around it is plain: a visible text input named
 * `name`, plus hidden `<name>PlaceId`, `<name>Lat`, `<name>Lng` (or the names
 * in `hiddenNames`). The server actions read those fields through
 * `parsePlaceFields` and treat every one as optional. With no Google key, or if
 * Google fails to load, this is only the text input; the form posts the same
 * shape either way and never needs to know which mode ran.
 *
 * Editing the text after picking a suggestion discards the place, so a stored
 * coordinate can never belong to words the user has since changed.
 *
 * Uses `AutocompleteSuggestion` (Places API New), not the deprecated
 * `Autocomplete` widget. The listbox is rendered in flow below the input rather
 * than floated, so a dialog's scroll container never clips it.
 */

import { useId, useRef, useState } from "react";
import { loadGoogleMaps, mapsEnabled } from "@/lib/places/loader";
import { placeFieldNames } from "@/lib/places/parse";
import { placeIdAfterPin } from "@/lib/places/pin";
import { MapPinPicker, type PinResult } from "./MapPinPicker";

export interface PickedPlace {
    name: string;
    address: string;
    placeId: string;
    lat: number;
    lng: number;
}

export interface PlaceDefault {
    name?: string | null;
    placeId?: string | null;
    lat?: number | null;
    lng?: number | null;
}

interface Option {
    prediction: google.maps.places.PlacePrediction;
    main: string;
    secondary: string;
    full: string;
}

export function PlacePicker({
    id,
    name,
    defaultValue,
    placeholder,
    required,
    autoFocus,
    hasError,
    describedBy,
    hiddenNames,
    valueFormat = "name",
    types,
    bias,
    onSelect,
    onClear,
}: {
    id: string;
    name: string;
    defaultValue?: PlaceDefault;
    placeholder?: string;
    required?: boolean;
    autoFocus?: boolean;
    hasError?: boolean;
    describedBy?: string;
    /** Override the hidden field names, e.g. `placeId` / `placeLat` / `placeLng`. */
    hiddenNames?: { placeId: string; lat: string; lng: string };
    /** "name" stores the short name; "full" the whole prediction ("Portland, OR, USA"). */
    valueFormat?: "name" | "full";
    /** Places primary types to restrict suggestions to, e.g. ["locality"]. */
    types?: string[];
    /** Bias suggestions towards this point (the trip destination). */
    bias?: { lat: number; lng: number } | null;
    onSelect?: (place: PickedPlace) => void;
    onClear?: () => void;
}) {
    const names = hiddenNames ?? placeFieldNames(name);
    const listId = useId();

    const [text, setText] = useState(defaultValue?.name ?? "");
    const [picked, setPicked] = useState({
        placeId: defaultValue?.placeId ?? "",
        lat: defaultValue?.lat ?? null,
        lng: defaultValue?.lng ?? null,
    });
    const [options, setOptions] = useState<Option[]>([]);
    const [open, setOpen] = useState(false);
    const [active, setActive] = useState(-1);
    const [unavailable, setUnavailable] = useState(false);

    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const seq = useRef(0);
    const token = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
    const lib = useRef<Promise<google.maps.PlacesLibrary> | null>(null);

    const enabled = mapsEnabled() && !unavailable;

    function ensureLib() {
        lib.current ??= loadGoogleMaps().then(
            () => google.maps.importLibrary("places") as Promise<google.maps.PlacesLibrary>,
        );
        return lib.current;
    }

    function warmUp() {
        if (!enabled) return;
        ensureLib().catch(() => setUnavailable(true));
    }

    async function fetchOptions(query: string) {
        const mine = ++seq.current;
        try {
            const places = await ensureLib();
            token.current ??= new places.AutocompleteSessionToken();

            const request: google.maps.places.AutocompleteRequest = {
                input: query,
                sessionToken: token.current,
            };
            if (types) request.includedPrimaryTypes = types;
            if (bias) request.locationBias = { center: bias, radius: 50000 };

            const { suggestions } =
                await places.AutocompleteSuggestion.fetchAutocompleteSuggestions(request);
            if (mine !== seq.current) return;

            const next: Option[] = [];
            for (const s of suggestions) {
                const p = s.placePrediction;
                if (!p) continue;
                const full = p.text.text;
                next.push({
                    prediction: p,
                    main: p.mainText?.text ?? full,
                    secondary: p.secondaryText?.text ?? "",
                    full,
                });
            }
            setOptions(next.slice(0, 6));
            setActive(-1);
            setOpen(next.length > 0);
        } catch {
            if (mine === seq.current) setUnavailable(true);
        }
    }

    function onInput(value: string) {
        setText(value);
        if (picked.placeId || picked.lat !== null) {
            setPicked({ placeId: "", lat: null, lng: null });
            onClear?.();
        }

        if (timer.current) clearTimeout(timer.current);
        const query = value.trim();
        if (!enabled || query.length < 3) {
            seq.current++;
            setOptions([]);
            setOpen(false);
            return;
        }
        timer.current = setTimeout(() => void fetchOptions(query), 200);
    }

    async function choose(option: Option) {
        seq.current++;
        setOpen(false);
        setOptions([]);
        setText(valueFormat === "full" ? option.full : option.main);

        try {
            const place = option.prediction.toPlace();
            await place.fetchFields({ fields: ["displayName", "formattedAddress", "location"] });
            const location = place.location;
            if (!location) return;

            const lat = location.lat();
            const lng = location.lng();
            const nameOut =
                valueFormat === "full" ? option.full : (place.displayName ?? option.main);

            setText(nameOut);
            setPicked({ placeId: place.id, lat, lng });
            onSelect?.({
                name: nameOut,
                address: place.formattedAddress ?? option.secondary,
                placeId: place.id,
                lat,
                lng,
            });
        } catch {
            // The text stays as the user chose it; only the coordinates are lost.
        } finally {
            // A session ends when a place is fetched; the next search starts fresh.
            token.current = null;
        }
    }

    /** The map dialog confirmed a pin: coordinates change, the place id only if still the same place. */
    function onPin({ lat, lng, label }: PinResult) {
        const here = picked.lat !== null && picked.lng !== null ? { lat: picked.lat, lng: picked.lng } : null;
        const placeId = placeIdAfterPin(picked.placeId, here, { lat, lng });
        seq.current++;
        setOpen(false);
        setOptions([]);
        setText(label);
        setPicked({ placeId, lat, lng });
        onSelect?.({ name: label, address: "", placeId, lat, lng });
    }

    function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
        if (e.key === "ArrowDown") {
            if (options.length === 0) return;
            e.preventDefault();
            setOpen(true);
            setActive((a) => (a + 1) % options.length);
        } else if (e.key === "ArrowUp") {
            if (options.length === 0) return;
            e.preventDefault();
            setOpen(true);
            setActive((a) => (a <= 0 ? options.length - 1 : a - 1));
        } else if (e.key === "Enter") {
            if (open && active >= 0 && options[active]) {
                e.preventDefault();
                void choose(options[active]);
            }
        } else if (e.key === "Escape") {
            if (open) {
                // Closes the list, not the dialog the field may sit in.
                e.preventDefault();
                e.stopPropagation();
                setOpen(false);
            }
        }
    }

    const showList = enabled && open && options.length > 0;

    return (
        <div>
            <input
                id={id}
                name={name}
                value={text}
                onChange={(e) => onInput(e.target.value)}
                onFocus={warmUp}
                onBlur={() => setOpen(false)}
                onKeyDown={onKeyDown}
                placeholder={placeholder}
                required={required}
                autoFocus={autoFocus}
                autoComplete="off"
                maxLength={200}
                className={`q-input mt-1.5 ${hasError ? "q-input-error" : ""}`}
                aria-invalid={hasError ? true : undefined}
                aria-describedby={describedBy}
                {...(enabled
                    ? {
                          role: "combobox",
                          "aria-autocomplete": "list" as const,
                          "aria-expanded": showList,
                          "aria-controls": listId,
                          "aria-activedescendant":
                              showList && active >= 0 ? `${listId}-${active}` : undefined,
                      }
                    : {})}
            />

            <input type="hidden" name={names.placeId} value={picked.placeId} />
            <input type="hidden" name={names.lat} value={picked.lat ?? ""} />
            <input type="hidden" name={names.lng} value={picked.lng ?? ""} />

            {/* Configured but failing (key restricted, Places API off, offline):
                say so once instead of silently dropping to a plain field. */}
            {mapsEnabled() && unavailable && (
                <p className="q-caption mt-1.5" role="status">
                    Place suggestions aren&apos;t available right now. Type the place and it is
                    saved as written.
                </p>
            )}

            {enabled && (
                <>
                    <MapPinPicker
                        label={text}
                        point={
                            picked.lat !== null && picked.lng !== null
                                ? { lat: picked.lat, lng: picked.lng }
                                : null
                        }
                        hasPlaceId={picked.placeId !== ""}
                        bias={bias}
                        onConfirm={onPin}
                    />
                    <p className="q-sr-only" role="status" aria-live="polite">
                        {showList
                            ? `${options.length} ${options.length === 1 ? "suggestion" : "suggestions"} available`
                            : ""}
                    </p>

                    {showList && (
                        <ul
                            id={listId}
                            role="listbox"
                            aria-label="Place suggestions"
                            className="mt-1 max-h-60 overflow-y-auto rounded-md border border-[var(--border-strong)] bg-[var(--surface)] shadow-[var(--shadow-card)]"
                        >
                            {options.map((o, i) => (
                                <li
                                    key={o.prediction.placeId}
                                    id={`${listId}-${i}`}
                                    role="option"
                                    aria-selected={i === active}
                                    // Keeps focus in the input, so blur does not close the
                                    // list before the click lands.
                                    onMouseDown={(e) => e.preventDefault()}
                                    onClick={() => void choose(o)}
                                    onMouseEnter={() => setActive(i)}
                                    className={`px-3 py-2 cursor-pointer text-[14px] ${
                                        i === active ? "bg-[var(--primary-tint)]" : ""
                                    }`}
                                >
                                    <span className="block font-medium text-[var(--text)]">
                                        {o.main}
                                    </span>
                                    {o.secondary && (
                                        <span className="block text-[13px] text-[var(--text-muted)]">
                                            {o.secondary}
                                        </span>
                                    )}
                                </li>
                            ))}
                            <li
                                role="presentation"
                                className="px-3 py-1.5 text-[12px] text-[var(--text-muted)] border-t border-[var(--border)]"
                            >
                                Powered by Google
                            </li>
                        </ul>
                    )}
                </>
            )}
        </div>
    );
}
