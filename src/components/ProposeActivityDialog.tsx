"use client";

/**
 * Propose or edit an activity — phase 3.
 *
 * Same dialog chrome as `SegmentDialog`, `LodgingDialog` and `PledgeDialog`:
 * `q-scrim`/`q-modal`, focus trap, Escape to close, state seeded once because
 * the parent keys the component rather than syncing props in an effect.
 *
 * Place is a `PlacePicker`: Google Places autocomplete when a key is set, a
 * plain text field when not. Either way the action sees the same fields.
 *
 * Invariant 6: the dialog's window warning is an icon and a sentence. It does
 * not block the save — an activity outside the window is a legitimate thing to
 * propose, and the app makes the fact visible rather than imposing a rule
 * (PRODUCT.md principle 2, the same reasoning as the rebalance preview).
 */

import { useActionState, useEffect, useId, useRef, useState } from "react";
import { useActionSuccess } from "@/components/useActionSuccess";
import { Check, CircleAlert, Moon, TriangleAlert, X } from "lucide-react";
import {
    saveActivity,
    type ActivityFormState,
} from "@/app/trips/[tripId]/activities/actions";
import { ACTIVITY_STATUSES } from "@/lib/activity-kinds";
import type { ActivityView } from "@/components/ActivitiesScreen";
import { PlacePicker } from "@/components/places/PlacePicker";

const EMPTY: ActivityFormState = {};

export function ProposeActivityDialog({
    tripId,
    activity,
    viewerIsOrganizer,
    zoneLabel,
    bias,
    onClose,
}: {
    tripId: string;
    /** Null when proposing something new. */
    activity: ActivityView | null;
    viewerIsOrganizer: boolean;
    zoneLabel: string;
    /** Trip destination, to bias place suggestions towards it. */
    bias?: { lat: number; lng: number } | null;
    onClose: () => void;
}) {
    const action = saveActivity.bind(null, tripId);
    const [state, formAction, pending] = useActionState(action, EMPTY);

    const titleId = useId();
    const dialogRef = useRef<HTMLDivElement>(null);
    const lastFocused = useRef<HTMLElement | null>(null);

    // Seeded once from the activity this was opened for.
    const [values, setValues] = useState(() => ({
        title: activity?.title ?? "",
        status: activity?.status ?? "proposed",
        date: activity?.editDate ?? "",
        startTime: activity?.editStartTime ?? "",
        endTime: activity?.editEndTime ?? "",
        placeName: activity?.placeName ?? "",
        cost: activity?.editCost ?? "",
    }));

    useActionSuccess(state, () => onClose());

    useEffect(() => {
        lastFocused.current = document.activeElement as HTMLElement | null;
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";

        return () => {
            document.body.style.overflow = previousOverflow;
            lastFocused.current?.focus();
        };
    }, []);

    useEffect(() => {
        function onKeyDown(e: KeyboardEvent) {
            if (e.key === "Escape") {
                onClose();
                return;
            }

            if (e.key !== "Tab" || !dialogRef.current) return;

            const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
                'a[href], button:not([disabled]), textarea, input:not([disabled]), select, [tabindex]:not([tabindex="-1"])',
            );
            if (focusable.length === 0) return;

            const first = focusable[0];
            const last = focusable[focusable.length - 1];

            if (e.shiftKey && document.activeElement === first) {
                e.preventDefault();
                last.focus();
            } else if (!e.shiftKey && document.activeElement === last) {
                e.preventDefault();
                first.focus();
            }
        }

        document.addEventListener("keydown", onKeyDown);
        return () => document.removeEventListener("keydown", onKeyDown);
    }, [onClose]);

    const errors = state.fieldErrors ?? {};

    // "HH:mm" compares correctly as a string. The server applies the same
    // rule: an end before the start runs past midnight.
    const endsNextDay =
        Boolean(values.startTime && values.endTime) && values.endTime < values.startTime;

    // Confirmed is the organizer's to give and take away. Anyone else editing
    // a confirmed activity sees the status, not a choice that would undo it.
    const statusLocked = !viewerIsOrganizer && activity?.status === "confirmed";

    // The editing case already knows its window fit from the server. For a new
    // activity the check runs after saving — the client has no roster or
    // journey data, and shipping the window to the browser to re-check it
    // would be a second implementation of `checkWindow` to keep in step.
    const existingWarning =
        activity && (activity.windowFit === "outside" || activity.windowFit === "partial")
            ? `${activity.windowFit === "outside" ? "Outside" : "Partly outside"} everyone-here window — ${activity.windowReason}`
            : null;

    return (
        <div className="q-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
            <div
                className="q-modal !max-w-[560px]"
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                ref={dialogRef}
            >
                <div className="flex items-start justify-between gap-4 p-6 pb-4">
                    <div>
                        <h2 id={titleId} className="text-[20px] font-semibold">
                            {activity ? "Edit activity" : "Propose an activity"}
                        </h2>
                        <p className="q-caption mt-1">
                            Times are wall clock in {zoneLabel}.
                        </p>
                    </div>
                    <button
                        type="button"
                        className="q-btn q-btn-quiet !p-2 -mt-1 -mr-1"
                        onClick={onClose}
                    >
                        <X size={20} strokeWidth={1.75} aria-hidden="true" />
                        <span className="q-sr-only">Close dialog</span>
                    </button>
                </div>

                <form action={formAction} className="flex flex-col min-h-0">
                    <div className="px-6 pb-2 overflow-y-auto flex flex-col gap-5">
                        {activity && <input type="hidden" name="activityId" value={activity.id} />}

                        {existingWarning && (
                            <p className="q-banner-warning !mt-0" role="status">
                                <TriangleAlert
                                    size={18}
                                    strokeWidth={1.75}
                                    className="text-[var(--warning)] shrink-0 mt-0.5"
                                    aria-hidden="true"
                                />
                                <span className="text-[14px]">{existingWarning}</span>
                            </p>
                        )}

                        <div>
                            <label htmlFor="activity-title" className="q-label">
                                What is it
                            </label>
                            <input
                                id="activity-title"
                                name="title"
                                value={values.title}
                                onChange={(e) =>
                                    setValues((v) => ({ ...v, title: e.target.value }))
                                }
                                placeholder="Dinner at Nodoguro"
                                className={`q-input mt-1.5 ${errors.title ? "q-input-error" : ""}`}
                                required
                                autoFocus
                            />
                            {errors.title && <FieldError>{errors.title}</FieldError>}
                        </div>

                        <div>
                            <label htmlFor="activity-date" className="q-label">
                                Date{" "}
                                <span className="font-normal text-[var(--text-muted)]">
                                    (optional)
                                </span>
                            </label>
                            <input
                                id="activity-date"
                                name="date"
                                type="date"
                                value={values.date}
                                onChange={(e) =>
                                    setValues((v) => ({ ...v, date: e.target.value }))
                                }
                                className={`q-input tabular mt-1.5 ${
                                    errors.date ? "q-input-error" : ""
                                }`}
                            />
                            {errors.date ? (
                                <FieldError>{errors.date}</FieldError>
                            ) : (
                                <span className="q-hint">
                                    Without a date it stays an idea, and is not checked against
                                    the window.
                                </span>
                            )}
                        </div>

                        <div className="grid gap-4 sm:grid-cols-2">
                            <div>
                                <label htmlFor="activity-start" className="q-label">
                                    Start time
                                </label>
                                <input
                                    id="activity-start"
                                    name="startTime"
                                    type="time"
                                    value={values.startTime}
                                    onChange={(e) =>
                                        setValues((v) => ({ ...v, startTime: e.target.value }))
                                    }
                                    className={`q-input tabular mt-1.5 ${
                                        errors.startTime ? "q-input-error" : ""
                                    }`}
                                />
                                {errors.startTime && <FieldError>{errors.startTime}</FieldError>}
                            </div>

                            <div>
                                <label htmlFor="activity-end" className="q-label">
                                    End time
                                </label>
                                <input
                                    id="activity-end"
                                    name="endTime"
                                    type="time"
                                    value={values.endTime}
                                    onChange={(e) =>
                                        setValues((v) => ({ ...v, endTime: e.target.value }))
                                    }
                                    className={`q-input tabular mt-1.5 ${
                                        errors.endTime ? "q-input-error" : ""
                                    }`}
                                />
                                {errors.endTime ? (
                                    <FieldError>{errors.endTime}</FieldError>
                                ) : (
                                    endsNextDay && (
                                        <span className="q-hint flex items-center gap-1.5">
                                            <Moon size={14} strokeWidth={1.75} aria-hidden="true" />
                                            Ends the next day
                                        </span>
                                    )
                                )}
                            </div>
                        </div>

                        <div>
                            <label htmlFor="activity-place" className="q-label">
                                Where{" "}
                                <span className="font-normal text-[var(--text-muted)]">
                                    (optional)
                                </span>
                            </label>
                            <PlacePicker
                                id="activity-place"
                                name="placeName"
                                hiddenNames={{
                                    placeId: "placeId",
                                    lat: "placeLat",
                                    lng: "placeLng",
                                }}
                                defaultValue={{
                                    name: values.placeName,
                                    placeId: activity?.placeId,
                                    lat: activity?.placeLat,
                                    lng: activity?.placeLng,
                                }}
                                bias={bias}
                                placeholder="2832 SE Belmont St"
                            />
                        </div>

                        <div>
                            <label htmlFor="activity-cost" className="q-label">
                                Estimated cost each{" "}
                                <span className="font-normal text-[var(--text-muted)]">
                                    (optional)
                                </span>
                            </label>
                            <input
                                id="activity-cost"
                                name="cost"
                                inputMode="decimal"
                                value={values.cost}
                                onChange={(e) =>
                                    setValues((v) => ({ ...v, cost: e.target.value }))
                                }
                                placeholder="40.00"
                                className={`q-input tabular mt-1.5 ${
                                    errors.cost ? "q-input-error" : ""
                                }`}
                            />
                            {errors.cost ? (
                                <FieldError>{errors.cost}</FieldError>
                            ) : (
                                <span className="q-hint">
                                    Once confirmed, this becomes an expense for everyone who is
                                    in, and follows the RSVPs.
                                </span>
                            )}
                        </div>

                        {statusLocked ? (
                            <div>
                                <input type="hidden" name="status" value="confirmed" />
                                <p className="q-label">Status</p>
                                <p className="q-hint flex items-center gap-1.5 !mt-1.5">
                                    <Check size={14} strokeWidth={2} aria-hidden="true" />
                                    Confirmed by the organizer. Only they can change that.
                                </p>
                            </div>
                        ) : (
                            <fieldset>
                                <legend className="q-label mb-2">Status</legend>
                                <div className="flex flex-col gap-2">
                                    {ACTIVITY_STATUSES.filter(
                                        // Only the organizer can declare the group has agreed, so
                                        // the option is not offered to anyone else. The server
                                        // enforces it too.
                                        (s) => s.value !== "confirmed" || viewerIsOrganizer,
                                    ).map((s) => (
                                        <label
                                            key={s.value}
                                            className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                                                values.status === s.value
                                                    ? "border-[var(--primary)] bg-[var(--primary-tint)]"
                                                    : "border-[var(--border-strong)] hover:bg-[var(--sidebar)]"
                                            }`}
                                        >
                                            <input
                                                type="radio"
                                                name="status"
                                                value={s.value}
                                                checked={values.status === s.value}
                                                onChange={() =>
                                                    setValues((v) => ({ ...v, status: s.value }))
                                                }
                                                className="mt-0.5"
                                            />
                                            <span className="min-w-0">
                                                <span className="block text-[14px] font-medium">
                                                    {s.label}
                                                </span>
                                                <span className="q-hint !mt-0.5">{s.hint}</span>
                                            </span>
                                        </label>
                                    ))}
                                </div>
                            </fieldset>
                        )}

                        {state.error && (
                            <p className="q-form-error">
                                <CircleAlert
                                    size={15}
                                    strokeWidth={1.75}
                                    className="shrink-0 mt-px"
                                    aria-hidden="true"
                                />
                                {state.error}
                            </p>
                        )}
                    </div>

                    <div className="flex items-center justify-end gap-3 p-6 pt-5">
                        <button type="button" className="q-btn q-btn-secondary" onClick={onClose}>
                            Cancel
                        </button>
                        <button type="submit" className="q-btn q-btn-primary" disabled={pending}>
                            {pending
                                ? "Saving…"
                                : activity
                                  ? "Save changes"
                                  : "Propose it"}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}

function FieldError({ children }: { children: React.ReactNode }) {
    return (
        <p className="q-form-error mt-1.5">
            <CircleAlert
                size={15}
                strokeWidth={1.75}
                className="shrink-0 mt-px"
                aria-hidden="true"
            />
            {children}
        </p>
    );
}
