"use client";

/**
 * Create-trip form.
 *
 * The destination timezone is a required field rather than a guess: it is the
 * axis every arrival, departure and deadline is rendered on (invariant 2), so
 * silently defaulting it would quietly corrupt the overlap window.
 */

import { useActionState, useState } from "react";
import Link from "next/link";
import { CircleAlert } from "lucide-react";
import { createTrip, type TripFormState } from "../actions";
import { DestinationField } from "@/components/places/DestinationField";
import { CurrencySelect } from "@/components/CurrencySelect";
import { DEFAULT_CURRENCY } from "@/lib/currency-entry";

const EMPTY: TripFormState = {};

export function NewTripForm({
    timezones,
    defaultTimezone,
}: {
    timezones: { value: string; label: string }[];
    defaultTimezone: string;
}) {
    const [state, formAction, pending] = useActionState(createTrip, EMPTY);
    const v = state.values ?? {};
    const errors = state.fieldErrors ?? {};

    // Kept in state so the deadline hint can name the zone as the user changes it.
    const [zone, setZone] = useState(v.destinationTimezone || defaultTimezone);

    return (
        <form action={formAction} className="flex flex-col gap-5">
            {state.error && (
                <p role="alert" className="q-form-error">
                    <CircleAlert size={16} strokeWidth={1.75} aria-hidden="true" />
                    <span>{state.error}</span>
                </p>
            )}

            <Field
                label="Trip name"
                name="name"
                error={errors.name}
                defaultValue={v.name}
                placeholder="Kumoricon · Portland"
                required
                autoFocus
            />

            <DestinationField
                error={errors.destination}
                defaultValue={{
                    name: v.destination,
                    placeId: v.destinationPlaceId,
                    lat: v.destinationLat ? Number(v.destinationLat) : null,
                    lng: v.destinationLng ? Number(v.destinationLng) : null,
                }}
                timezones={timezones}
                onZone={setZone}
            />

            <div>
                <label htmlFor="destinationTimezone" className="q-label">
                    Destination timezone
                </label>
                <select
                    id="destinationTimezone"
                    name="destinationTimezone"
                    className={`q-input mt-1.5 ${errors.destinationTimezone ? "q-input-error" : ""}`}
                    value={zone}
                    onChange={(e) => setZone(e.target.value)}
                    aria-describedby="tz-hint"
                    required
                >
                    {timezones.map((tz) => (
                        <option key={tz.value} value={tz.value}>
                            {tz.label}
                        </option>
                    ))}
                </select>
                <span id="tz-hint" className="q-hint">
                    Every arrival time and deadline is shown in this zone.
                </span>
                {errors.destinationTimezone && <FieldError message={errors.destinationTimezone} />}
            </div>

            <div>
                <CurrencySelect
                    id="currency"
                    defaultValue={v.currency || DEFAULT_CURRENCY}
                    label="Currency"
                    describedBy="currency-hint"
                />
                <span id="currency-hint" className="q-hint">
                    Every cost on the trip is shown in this. People can still enter costs in
                    other currencies; they are converted when saved.
                </span>
                {errors.currency && <FieldError message={errors.currency} />}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field
                    label="Start date"
                    name="startDate"
                    type="date"
                    error={errors.startDate}
                    defaultValue={v.startDate}
                    optional
                />
                <Field
                    label="End date"
                    name="endDate"
                    type="date"
                    error={errors.endDate}
                    defaultValue={v.endDate}
                    optional
                />
            </div>

            <fieldset className="border-0 p-0 m-0">
                <legend className="q-label mb-1.5">
                    Decide by <span className="font-normal text-[var(--text-muted)]">(optional)</span>
                </legend>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                        <label htmlFor="deadlineDate" className="q-sr-only">
                            Decision deadline date
                        </label>
                        <input
                            id="deadlineDate"
                            name="deadlineDate"
                            type="date"
                            className={`q-input tabular ${errors.deadlineDate ? "q-input-error" : ""}`}
                            defaultValue={v.deadlineDate}
                        />
                    </div>
                    <div>
                        <label htmlFor="deadlineTime" className="q-sr-only">
                            Decision deadline time
                        </label>
                        <input
                            id="deadlineTime"
                            name="deadlineTime"
                            type="time"
                            className="q-input tabular"
                            defaultValue={v.deadlineTime}
                        />
                    </div>
                </div>
                <span className="q-hint">
                    When people need to have booked by, in {zone.replace(/_/g, " ")} time. Leave the
                    time blank for end of day.
                </span>
                {errors.deadlineDate && <FieldError message={errors.deadlineDate} />}
            </fieldset>

            <div className="flex items-center gap-3 pt-1">
                <button type="submit" className="q-btn q-btn-primary" disabled={pending}>
                    {pending ? "Creating…" : "Create trip"}
                </button>
                <Link href="/trips" className="q-btn q-btn-quiet">
                    Cancel
                </Link>
            </div>
        </form>
    );
}

function Field({
    label,
    name,
    error,
    defaultValue,
    type = "text",
    placeholder,
    required,
    optional,
    autoFocus,
}: {
    label: string;
    name: string;
    error?: string;
    defaultValue?: string;
    type?: string;
    placeholder?: string;
    required?: boolean;
    optional?: boolean;
    autoFocus?: boolean;
}) {
    const errorId = error ? `${name}-error` : undefined;
    return (
        <div>
            <label htmlFor={name} className="q-label">
                {label}
                {optional && (
                    <span className="font-normal text-[var(--text-muted)]"> (optional)</span>
                )}
            </label>
            <input
                id={name}
                name={name}
                type={type}
                required={required}
                placeholder={placeholder}
                defaultValue={defaultValue}
                autoFocus={autoFocus}
                aria-describedby={errorId}
                aria-invalid={error ? true : undefined}
                className={`q-input mt-1.5 ${type === "date" ? "tabular" : ""} ${error ? "q-input-error" : ""}`}
            />
            {error && <FieldError message={error} id={errorId} />}
        </div>
    );
}

function FieldError({ message, id }: { message: string; id?: string }) {
    return (
        <p id={id} role="alert" className="q-form-error mt-1.5">
            <CircleAlert size={15} strokeWidth={1.75} className="shrink-0 mt-px" aria-hidden="true" />
            <span>{message}</span>
        </p>
    );
}
