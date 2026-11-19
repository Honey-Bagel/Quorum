"use client";

/**
 * "Pick on map" / "Adjust pin" control for a place field.
 *
 * Opens a modal dialog with a Google map. Click or tap to drop a draggable pin;
 * arrow keys (or the nudge buttons) move it for people who cannot drag, and the
 * coordinates are always shown as text (invariant 6). Confirming hands back a
 * point and a label; reverse geocoding is a paid API and is never called, so
 * the label is the name the user already had, or one they type here.
 *
 * Built on the native <dialog>: showModal() gives the focus trap, inertness
 * outside, and Esc. Esc is stopped from reaching a parent dialog's own
 * document-level listener, so closing this never closes the form behind it.
 * The dialog is portalled to <body> so its buttons can never submit the form.
 *
 * Renders nothing without a Maps key. Markers are DOM nodes with `textContent`.
 */

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, MapPin, X } from "lucide-react";
import { loadGoogleMaps, MAP_ID, mapsEnabled } from "@/lib/places/loader";
import type { LatLng } from "@/lib/places/geo";
import {
    PIN_CLEAR_DISTANCE_M,
    distanceMetres,
    formatCoords,
    nudgePin,
    roundCoord,
    type NudgeDirection,
} from "@/lib/places/pin";

export interface PinResult {
    lat: number;
    lng: number;
    label: string;
}

const STEP_M = 10;
const BIG_STEP_M = 100;

const ARROWS: Record<string, NudgeDirection> = {
    ArrowUp: "north",
    ArrowDown: "south",
    ArrowRight: "east",
    ArrowLeft: "west",
};

export function MapPinPicker({
    label,
    point,
    hasPlaceId,
    bias,
    onConfirm,
}: {
    /** The text currently in the field; used as the pin's name. */
    label: string;
    /** The currently picked location, if any. */
    point: LatLng | null;
    /** Whether `point` came from a Google place (a big move will unlink it). */
    hasPlaceId: boolean;
    bias?: LatLng | null;
    onConfirm: (result: PinResult) => void;
}) {
    const [open, setOpen] = useState(false);

    if (!mapsEnabled()) return null;

    return (
        <>
            <button
                type="button"
                className="q-btn q-btn-quiet mt-1"
                onClick={() => setOpen(true)}
                aria-haspopup="dialog"
            >
                <MapPin size={15} strokeWidth={1.75} aria-hidden="true" />
                {point ? "Adjust pin" : "Pick on map"}
            </button>
            {open &&
                createPortal(
                    <PinDialog
                        label={label}
                        point={point}
                        hasPlaceId={hasPlaceId}
                        bias={bias ?? null}
                        onClose={() => setOpen(false)}
                        onConfirm={(r) => {
                            onConfirm(r);
                            setOpen(false);
                        }}
                    />,
                    document.body,
                )}
        </>
    );
}

function pinElement(): HTMLElement {
    const dot = document.createElement("div");
    dot.textContent = "★";
    dot.style.cssText =
        "width:32px;height:32px;border-radius:999px;display:grid;place-items:center;" +
        "font:600 15px var(--font-sans,sans-serif);border:3px solid var(--surface,#fff);" +
        "background:var(--primary,#3f6034);color:var(--on-primary,#fff);" +
        "box-shadow:0 2px 6px rgba(0,0,0,.45);cursor:grab;";
    return dot;
}

function toLatLng(p: google.maps.LatLng | google.maps.LatLngLiteral): LatLng {
    return typeof p.lat === "function"
        ? { lat: p.lat(), lng: (p as google.maps.LatLng).lng() }
        : { lat: p.lat as number, lng: (p as google.maps.LatLngLiteral).lng };
}

function PinDialog({
    label,
    point,
    hasPlaceId,
    bias,
    onClose,
    onConfirm,
}: {
    label: string;
    point: LatLng | null;
    hasPlaceId: boolean;
    bias: LatLng | null;
    onClose: () => void;
    onConfirm: (r: PinResult) => void;
}) {
    const titleId = useId();
    const hintId = useId();
    const dialogRef = useRef<HTMLDialogElement>(null);
    const mapDiv = useRef<HTMLDivElement>(null);
    const mapRef = useRef<google.maps.Map | null>(null);
    const markerRef = useRef<google.maps.marker.AdvancedMarkerElement | null>(null);
    const onCloseRef = useRef(onClose);
    const start = useRef({ point, bias });

    const [pin, setPin] = useState<LatLng | null>(point);
    const [typed, setTyped] = useState("");
    const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");

    useEffect(() => {
        onCloseRef.current = onClose;
    });

    // Native modal behaviour: focus trap, inert background, Esc.
    useEffect(() => {
        const dialog = dialogRef.current;
        if (!dialog) return;
        const returnTo = document.activeElement as HTMLElement | null;
        const overflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        if (!dialog.open) dialog.showModal();

        const onCancel = (e: Event) => {
            e.preventDefault();
            onCloseRef.current();
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") e.stopPropagation();
        };
        dialog.addEventListener("cancel", onCancel);
        dialog.addEventListener("keydown", onKey);

        return () => {
            dialog.removeEventListener("cancel", onCancel);
            dialog.removeEventListener("keydown", onKey);
            if (dialog.open) dialog.close();
            document.body.style.overflow = overflow;
            returnTo?.focus();
        };
    }, []);

    useEffect(() => {
        let cancelled = false;
        const container = mapDiv.current;

        (async () => {
            try {
                await loadGoogleMaps();
                const [{ Map }, { AdvancedMarkerElement }] = await Promise.all([
                    google.maps.importLibrary("maps") as Promise<google.maps.MapsLibrary>,
                    google.maps.importLibrary("marker") as Promise<google.maps.MarkerLibrary>,
                ]);
                if (cancelled || !container) return;

                const { point: p0, bias: b0 } = start.current;
                const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
                const map = new Map(container, {
                    mapId: MAP_ID,
                    colorScheme: (dark ? "DARK" : "LIGHT") as google.maps.ColorScheme,
                    center: p0 ?? b0 ?? { lat: 20, lng: 0 },
                    zoom: p0 ? 16 : b0 ? 11 : 2,
                    gestureHandling: "greedy",
                    clickableIcons: false,
                    mapTypeControl: false,
                    streetViewControl: false,
                    fullscreenControl: false,
                });
                const marker = new AdvancedMarkerElement({
                    map,
                    position: p0,
                    content: pinElement(),
                    gmpDraggable: true,
                    title: "Pin location. Drag to move.",
                });

                marker.addListener("dragend", () => {
                    const at = marker.position;
                    if (!at) return;
                    const { lat, lng } = toLatLng(at);
                    setPin({ lat: roundCoord(lat), lng: roundCoord(lng) });
                });
                map.addListener("click", (e: google.maps.MapMouseEvent) => {
                    if (!e.latLng) return;
                    setPin({ lat: roundCoord(e.latLng.lat()), lng: roundCoord(e.latLng.lng()) });
                });

                mapRef.current = map;
                markerRef.current = marker;
                setStatus("ready");
            } catch {
                if (!cancelled) setStatus("failed");
            }
        })();

        return () => {
            cancelled = true;
            if (mapRef.current) google.maps.event.clearInstanceListeners(mapRef.current);
            if (markerRef.current) {
                google.maps.event.clearInstanceListeners(markerRef.current);
                markerRef.current.map = null;
            }
            mapRef.current = null;
            markerRef.current = null;
        };
    }, []);

    // The pin state is the source of truth; the marker follows it.
    useEffect(() => {
        const marker = markerRef.current;
        const map = mapRef.current;
        if (status !== "ready" || !marker || !map) return;
        marker.position = pin;
        if (pin && !map.getBounds()?.contains(pin)) map.panTo(pin);
    }, [pin, status]);

    function nudge(direction: NudgeDirection, big: boolean) {
        setPin((p) => (p ? nudgePin(p, direction, big ? BIG_STEP_M : STEP_M) : p));
    }

    function onNudgeKey(e: React.KeyboardEvent) {
        const direction = ARROWS[e.key];
        if (!direction) return;
        e.preventDefault();
        nudge(direction, e.shiftKey);
    }

    function dropAtCentre() {
        const c = mapRef.current?.getCenter();
        if (c) setPin({ lat: roundCoord(c.lat()), lng: roundCoord(c.lng()) });
    }

    const needsLabel = label.trim() === "";
    const finalLabel = needsLabel ? typed.trim() : label.trim();
    const canConfirm = pin !== null && finalLabel !== "";
    const unlinks =
        hasPlaceId && point && pin ? distanceMetres(point, pin) > PIN_CLEAR_DISTANCE_M : false;

    return (
        <dialog
            ref={dialogRef}
            aria-labelledby={titleId}
            aria-describedby={hintId}
            onClick={(e) => {
                e.stopPropagation();
                if (e.target === e.currentTarget) onClose();
            }}
            onKeyDown={(e) => {
                if (e.key !== "Escape") e.stopPropagation();
            }}
            className="fixed inset-0 m-0 h-dvh max-h-none w-dvw max-w-none flex-col overflow-hidden border-0 bg-[var(--surface)] p-0 text-[var(--text)] open:flex sm:inset-auto sm:m-auto sm:h-[min(720px,92dvh)] sm:w-[min(920px,94vw)] sm:rounded-xl sm:shadow-[var(--shadow-modal)] backdrop:bg-black/50"
        >
            <header className="flex flex-none items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-3">
                <h2 id={titleId} className="text-[17px] font-semibold">
                    {point ? "Adjust pin" : "Pick on map"}
                </h2>
                <button
                    type="button"
                    className="q-btn q-btn-quiet"
                    onClick={onClose}
                    aria-label="Close map without saving"
                >
                    <X size={18} strokeWidth={1.75} aria-hidden="true" />
                </button>
            </header>

            <div className="relative min-h-[200px] flex-1 bg-[var(--surface-sunken,var(--primary-tint))]">
                <div ref={mapDiv} className="absolute inset-0" />
                {status !== "ready" && (
                    <p
                        role="status"
                        className="absolute inset-0 grid place-items-center p-6 text-center text-[14px] text-[var(--text-muted)]"
                    >
                        {status === "loading"
                            ? "Loading map..."
                            : "The map could not load. Close this and type the place instead."}
                    </p>
                )}
            </div>

            <div className="flex-none space-y-2 border-t border-[var(--border)] px-4 py-3">
                <p id={hintId} className="text-[13px] text-[var(--text-muted)]">
                    Click or tap the map to drop a pin, then drag it to fine-tune. Or focus the
                    position box below and use the arrow keys ({STEP_M} m a step, hold Shift for{" "}
                    {BIG_STEP_M} m).
                </p>

                <div
                    role="group"
                    tabIndex={0}
                    aria-label="Pin position. Arrow keys nudge the pin."
                    onKeyDown={onNudgeKey}
                    className="flex flex-wrap items-center gap-2 rounded-md border border-[var(--border-strong)] px-3 py-2"
                >
                    <span role="status" className="tabular text-[14px] font-medium">
                        {pin ? `Pin at ${formatCoords(pin)}` : "No pin yet"}
                    </span>
                    {pin ? (
                        <span className="ml-auto flex gap-1">
                            {(
                                [
                                    ["north", ArrowUp, "Nudge north"],
                                    ["south", ArrowDown, "Nudge south"],
                                    ["west", ArrowLeft, "Nudge west"],
                                    ["east", ArrowRight, "Nudge east"],
                                ] as const
                            ).map(([dir, Icon, text]) => (
                                <button
                                    key={dir}
                                    type="button"
                                    className="q-btn q-btn-secondary"
                                    aria-label={`${text} ${STEP_M} metres`}
                                    onClick={(e) => nudge(dir, e.shiftKey)}
                                >
                                    <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
                                </button>
                            ))}
                        </span>
                    ) : (
                        <button
                            type="button"
                            className="q-btn q-btn-secondary ml-auto"
                            onClick={dropAtCentre}
                            disabled={status !== "ready"}
                        >
                            Drop pin at map centre
                        </button>
                    )}
                </div>

                {needsLabel && (
                    <div>
                        <label htmlFor={`${titleId}-label`} className="text-[14px] font-medium">
                            Short label for this spot
                        </label>
                        <input
                            id={`${titleId}-label`}
                            value={typed}
                            onChange={(e) => setTyped(e.target.value)}
                            maxLength={200}
                            autoComplete="off"
                            placeholder="Meet at the north entrance"
                            className="q-input mt-1.5"
                        />
                    </div>
                )}

                {unlinks && (
                    <p role="status" className="text-[13px] text-[var(--text-muted)]">
                        This pin is more than {PIN_CLEAR_DISTANCE_M} m from the place you picked,
                        so it is saved as a custom pin without the Google place link.
                    </p>
                )}
            </div>

            <footer className="flex flex-none justify-end gap-2 border-t border-[var(--border)] bg-[var(--surface)] px-4 py-3 pb-[max(12px,env(safe-area-inset-bottom))]">
                <button type="button" className="q-btn q-btn-secondary" onClick={onClose}>
                    Cancel
                </button>
                <button
                    type="button"
                    className="q-btn q-btn-primary"
                    disabled={!canConfirm}
                    onClick={() => pin && onConfirm({ lat: pin.lat, lng: pin.lng, label: finalLabel })}
                >
                    Use this pin
                </button>
            </footer>
        </dialog>
    );
}
