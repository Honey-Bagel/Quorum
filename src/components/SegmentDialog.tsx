"use client";

/**
 * Add or edit one journey leg, and the paste-to-parse flow that pre-fills it.
 *
 * Invariant 4 lives here. Extraction never writes: `parseConfirmation` returns
 * a candidate, those values land in these inputs, and nothing reaches the
 * database until a human submits this form. Fields the model flagged in
 * `uncertainFields` are rendered with an amber border, a warning icon and a
 * sentence — the confirmation step is a real review, not a formality.
 *
 * Invariant 6: every uncertain field carries the icon and the sentence, so the
 * amber border is never the only thing saying "check this".
 */

import { useActionState, useEffect, useId, useRef, useState } from "react";
import { useActionSuccess } from "@/components/useActionSuccess";
import { CircleAlert, Pencil, Sparkles, X } from "lucide-react";
import {
    parseConfirmation,
    saveSegment,
    type ParseState,
    type SegmentFormState,
} from "@/app/trips/[tripId]/journeys/actions";
import type { ExtractedSegment } from "@/lib/extract";
import { WhatIfPreview, type WhatIfData } from "@/components/WhatIfPreview";
import { CurrencySelect } from "@/components/CurrencySelect";
import { amountPlaceholder, currencySymbol, isSupportedCurrency } from "@/lib/currency-entry";
import { minorToInput } from "@/lib/money";

const EMPTY_SAVE: SegmentFormState = {};
const EMPTY_PARSE: ParseState = {};

export interface MemberOption {
    membershipId: string;
    displayName: string;
}

export interface SegmentDraft {
    segmentId?: string;
    membershipId: string;
    kind: "arrival" | "departure";
    date: string;
    time: string;
    timezone: string;
    origin: string;
    destination: string;
    carrier: string;
    confirmationCode: string;
    /** As typed, in `currency`; converted to trip-currency minor units once, server-side. */
    cost: string;
    /** ISO 4217 code `cost` is in. Absent means the trip's currency. */
    currency?: string;
    parsedFromText?: string;
    /** Field names the model was unsure about, from `uncertainFields`. */
    uncertain?: string[];
}

export function emptyDraft(membershipId: string, timezone: string): SegmentDraft {
    return {
        membershipId,
        kind: "arrival",
        date: "",
        time: "",
        timezone,
        origin: "",
        destination: "",
        carrier: "",
        confirmationCode: "",
        cost: "",
    };
}

export function SegmentDialog({
    tripId,
    open,
    mode,
    draft,
    members,
    timezones,
    onClose,
    onSaved,
    whatIf,
    viewerMembershipId,
    previewOnly = false,
    tripCurrency = "USD",
    pasteText,
}: {
    /** Text pasted into the command palette, pre-filled in the paste pane. */
    pasteText?: string;
    /** Inputs for the live "what does this do to the group" panel. */
    whatIf?: WhatIfData;
    viewerMembershipId?: string;
    /** "Try a flight": compute and show the effect, never save. */
    previewOnly?: boolean;
    tripId: string;
    open: boolean;
    mode: "manual" | "paste";
    draft: SegmentDraft;
    members: MemberOption[];
    timezones: { value: string; label: string }[];
    onClose: () => void;
    /**
     * Called with the shrink warning when the save shortened the full-group
     * window, so the page can surface the banner after the dialog closes.
     */
    onSaved: (shrink: SegmentFormState["shrink"]) => void;
    /** The trip's base currency, which the cost select defaults to. */
    tripCurrency?: string;
}) {
    const save = saveSegment.bind(null, tripId);
    const [state, formAction, pending] = useActionState(save, EMPTY_SAVE);

    // Seeded from the draft this dialog was opened with. The caller keys this
    // component on that draft, so opening a different journey remounts with
    // fresh state rather than syncing props into state through an effect.
    const [values, setValues] = useState<SegmentDraft>(draft);
    const [showPaste, setShowPaste] = useState(mode === "paste");

    const dialogRef = useRef<HTMLDivElement>(null);
    const lastFocused = useRef<HTMLElement | null>(null);

    // Close once the write succeeds; the page revalidates behind the dialog.
    // The shrink warning travels up with it — the banner belongs on the page,
    // not in a dialog that is about to disappear.
    useActionSuccess(state, (result) => {
        onSaved(result.shrink);
        onClose();
    });

    // Focus management: remember what opened the dialog and restore it after.
    useEffect(() => {
        if (!open) return;

        lastFocused.current = document.activeElement as HTMLElement | null;
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";

        return () => {
            document.body.style.overflow = previousOverflow;
            lastFocused.current?.focus();
        };
    }, [open]);

    useEffect(() => {
        if (!open) return;

        function onKeyDown(e: KeyboardEvent) {
            if (e.key === "Escape") {
                onClose();
                return;
            }

            if (e.key !== "Tab" || !dialogRef.current) return;

            const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
                'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])',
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
    }, [open, onClose]);

    if (!open) return null;

    const errors = state.fieldErrors ?? {};
    const uncertain = new Set(values.uncertain ?? []);
    const isEdit = Boolean(values.segmentId);
    const costCurrency = values.currency || tripCurrency;
    const costSymbol = currencySymbol(costCurrency);

    return (
        <div className="q-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
            <div
                className="q-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="segment-dialog-title"
                ref={dialogRef}
            >
                <div className="flex items-start justify-between gap-4 p-6 pb-5">
                    <div>
                        <h2 id="segment-dialog-title" className="text-[20px] font-semibold">
                            {previewOnly ? "Try a flight" : isEdit ? "Edit journey" : "Add journey"}
                        </h2>
                        <p className="q-caption mt-1">
                            {previewOnly
                                ? "See what a flight would do to the group. Nothing is saved."
                                : showPaste
                                ? "Paste a flight, train or hotel confirmation email"
                                : "One arrival or departure, in the local time of that airport"}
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

                <div className="grid gap-6 lg:grid-cols-2 px-6 pb-2 overflow-y-auto">
                    {showPaste && (
                        <PastePane
                            tripId={tripId}
                            initialText={pasteText}
                            onCandidate={(segment, source, uncertainFields) => {
                                setValues((current) =>
                                    applyCandidate(current, segment, source, uncertainFields, tripCurrency),
                                );
                            }}
                        />
                    )}

                    <div className={showPaste ? "" : "lg:col-span-2"}>
                        {/* "Parsed" only once a candidate has actually filled the
                            form; before that, nothing here came from the paste. */}
                        {showPaste && values.parsedFromText ? (
                            <>
                                <span className="q-tag q-tag-parsed !text-[13px] !px-3 !py-1.5">
                                    Parsed{" "}
                                    <Sparkles size={15} strokeWidth={1.75} aria-hidden="true" />
                                </span>
                                <p className="q-caption mt-2.5 mb-4">Check these before saving</p>
                            </>
                        ) : showPaste ? (
                            <p className="q-caption mb-4">
                                The fields fill in once the confirmation is read. You check every one
                                before saving.
                            </p>
                        ) : null}

                        <form
                            id="segment-form"
                            action={previewOnly ? undefined : formAction}
                            onSubmit={previewOnly ? (e) => e.preventDefault() : undefined}
                            className="space-y-3.5"
                        >
                            <input type="hidden" name="segmentId" value={values.segmentId ?? ""} />
                            <input
                                type="hidden"
                                name="parsedFromText"
                                value={values.parsedFromText ?? ""}
                            />

                            {state.error && (
                                <p role="alert" className="q-form-error">
                                    <CircleAlert size={16} strokeWidth={1.75} aria-hidden="true" />
                                    <span>{state.error}</span>
                                </p>
                            )}

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                                <SelectField
                                    label="Traveller"
                                    name="membershipId"
                                    value={values.membershipId}
                                    error={errors.membershipId}
                                    onChange={(v) =>
                                        setValues((c) => ({ ...c, membershipId: v }))
                                    }
                                    options={members.map((m) => ({
                                        value: m.membershipId,
                                        label: m.displayName,
                                    }))}
                                />

                                <SelectField
                                    label="Leg"
                                    name="kind"
                                    value={values.kind}
                                    error={errors.kind}
                                    onChange={(v) =>
                                        setValues((c) => ({
                                            ...c,
                                            kind: v as "arrival" | "departure",
                                        }))
                                    }
                                    options={[
                                        { value: "arrival", label: "Arrival" },
                                        { value: "departure", label: "Departure" },
                                    ]}
                                />
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                                <TextField
                                    label="Date"
                                    name="date"
                                    type="date"
                                    value={values.date}
                                    error={errors.date}
                                    warn={uncertain.has("localDateTime")}
                                    onChange={(v) => setValues((c) => ({ ...c, date: v }))}
                                    required
                                />
                                <TextField
                                    label="Time"
                                    name="time"
                                    type="time"
                                    value={values.time}
                                    error={errors.time}
                                    warn={uncertain.has("localDateTime")}
                                    onChange={(v) => setValues((c) => ({ ...c, time: v }))}
                                    required
                                />
                            </div>

                            <SelectField
                                label="Timezone of that airport"
                                name="timezone"
                                value={values.timezone}
                                error={errors.timezone}
                                warn={uncertain.has("ianaTimezone")}
                                hint="The wall-clock time as printed on the ticket, plus the zone it is printed in."
                                onChange={(v) => setValues((c) => ({ ...c, timezone: v }))}
                                options={timezones.map((t) => ({ value: t.value, label: t.label }))}
                            />

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                                <TextField
                                    label="From"
                                    name="origin"
                                    value={values.origin}
                                    error={errors.origin}
                                    warn={uncertain.has("origin")}
                                    placeholder="Airport or city"
                                    onChange={(v) => setValues((c) => ({ ...c, origin: v }))}
                                />
                                <TextField
                                    label="To"
                                    name="destination"
                                    value={values.destination}
                                    error={errors.destination}
                                    warn={uncertain.has("destination")}
                                    placeholder="Airport or city"
                                    onChange={(v) => setValues((c) => ({ ...c, destination: v }))}
                                />
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                                <TextField
                                    label="Carrier"
                                    name="carrier"
                                    value={values.carrier}
                                    error={errors.carrier}
                                    warn={uncertain.has("carrier")}
                                    placeholder="Airline, train or bus"
                                    onChange={(v) => setValues((c) => ({ ...c, carrier: v }))}
                                />
                                <TextField
                                    label="Confirmation code"
                                    name="confirmationCode"
                                    value={values.confirmationCode}
                                    error={errors.confirmationCode}
                                    warn={uncertain.has("confirmationCode")}
                                    placeholder="Booking code"
                                    onChange={(v) =>
                                        setValues((c) => ({ ...c, confirmationCode: v }))
                                    }
                                />
                            </div>

                            <div className="grid grid-cols-[minmax(0,1fr)_96px] gap-3 items-start">
                                <TextField
                                    label="What it cost you"
                                    name="cost"
                                    value={values.cost}
                                    error={errors.cost ?? errors.currency}
                                    warn={uncertain.has("costCents") || uncertain.has("currency")}
                                    placeholder={amountPlaceholder(costCurrency, 0)}
                                    inputMode="decimal"
                                    prefix={costSymbol.length === 1 ? costSymbol : undefined}
                                    hint={
                                        costCurrency === tripCurrency
                                            ? "Your own travel cost for this leg. Leave blank if you do not know it yet."
                                            : `Your own travel cost for this leg, in ${costCurrency}. Converted to ${tripCurrency} at that day's rate when you save.`
                                    }
                                    onChange={(v) => setValues((c) => ({ ...c, cost: v }))}
                                />
                                <CurrencySelect
                                    id="segment-currency"
                                    value={costCurrency}
                                    onChange={(code) =>
                                        setValues((c) => ({ ...c, currency: code }))
                                    }
                                    tripCurrency={tripCurrency}
                                    label="Currency"
                                    labelClassName="q-th block mb-1.5"
                                    compact
                                />
                            </div>
                        </form>

                        {whatIf && (
                            <WhatIfPreview
                                data={whatIf}
                                values={values}
                                viewerMembershipId={viewerMembershipId ?? ""}
                            />
                        )}
                    </div>
                </div>

                <div
                    className="flex flex-wrap items-center justify-between gap-3 p-6 pt-5 mt-2
                               border-t border-[var(--border)]"
                >
                    <p className="q-caption">
                        {showPaste
                            ? "You can edit anything before saving"
                            : "Times are stored in UTC and shown in each trip's timezone"}
                    </p>
                    <div className="flex items-center gap-3">
                        {!previewOnly && !showPaste && !isEdit && (
                            <button
                                type="button"
                                className="q-btn q-btn-secondary"
                                onClick={() => setShowPaste(true)}
                            >
                                Paste confirmation
                            </button>
                        )}
                        <button type="button" className="q-btn q-btn-secondary" onClick={onClose}>
                            {previewOnly ? "Close" : "Cancel"}
                        </button>
                        {!previewOnly && (
                            <button
                                type="submit"
                                form="segment-form"
                                className="q-btn q-btn-primary"
                                disabled={pending}
                            >
                                {pending ? "Saving…" : "Save journey"}
                            </button>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}

/* --- Paste pane ---------------------------------------------------------- */

function PastePane({
    tripId,
    initialText = "",
    onCandidate,
}: {
    tripId: string;
    initialText?: string;
    onCandidate: (
        segment: ExtractedSegment,
        sourceText: string,
        uncertainFields: string[],
    ) => void;
}) {
    const parse = parseConfirmation.bind(null, tripId);
    const [state, formAction, pending] = useActionState(parse, EMPTY_PARSE);
    const [text, setText] = useState(initialText);
    const formRef = useRef<HTMLFormElement>(null);

    // Text handed over from the command palette is read straight away: the
    // reader already chose "read it as a travel confirmation" there. The
    // result is still only a candidate they confirm field by field
    // (invariant 4); nothing is saved by this.
    useEffect(() => {
        if (initialText.trim().length >= 20) formRef.current?.requestSubmit();
        // Once, on mount, for the text this pane opened with.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const segments = state.result?.segments ?? [];

    // PHASE 5: a confirmation with both legs on it used to fill the form with
    // the first and invite a second paste. One paste now offers every leg it
    // found, and the reader picks which to review. A round-trip confirmation
    // is the common case, not the edge case.
    //
    // A single result still auto-fills, because picking from a list of one is
    // a click that buys nothing. A parse result is a candidate for review
    // either way, never a write (invariant 4).
    useEffect(() => {
        if (segments.length !== 1) return;
        onCandidate(segments[0], state.sourceText ?? "", state.result?.uncertainFields ?? []);
        // `onCandidate` is recreated each render; the result identity is what
        // should drive this, so it is the only dependency that matters.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [state.result]);

    return (
        <div className="flex flex-col min-h-0">
            <form ref={formRef} action={formAction} className="flex flex-col min-h-0">
                <label className="q-sr-only" htmlFor="paste-source">
                    Pasted confirmation text
                </label>
                <textarea
                    id="paste-source"
                    name="sourceText"
                    spellCheck={false}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder="Paste the whole confirmation email here…"
                    className="flex-1 min-h-[220px] lg:min-h-[380px] p-4 rounded-lg resize-none
                               bg-[var(--sidebar)] border border-[var(--border)]
                               font-mono text-[12.5px] leading-relaxed text-[var(--text)]"
                />

                <div className="flex items-center justify-between gap-3 mt-3">
                    <p className="q-caption tabular">
                        {text.length > 0 ? `Pasted ${text.length.toLocaleString()} characters` : " "}
                    </p>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            className="q-btn q-btn-secondary !py-2 !px-3.5 !text-[13px]"
                            onClick={() => setText("")}
                        >
                            Clear
                        </button>
                        <button
                            type="submit"
                            className="q-btn q-btn-primary !py-2 !px-3.5 !text-[13px]"
                            disabled={pending || text.trim().length < 20}
                        >
                            {pending ? "Reading…" : "Read it"}
                        </button>
                    </div>
                </div>
            </form>

            {state.error && (
                <p role="alert" className="q-form-error mt-3">
                    <CircleAlert size={16} strokeWidth={1.75} aria-hidden="true" />
                    <span>{state.error}</span>
                </p>
            )}

            {state.result && (
                <div className="q-banner-info mt-3 !py-3">
                    <Sparkles size={18} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
                    <p className="text-[13px]">
                        {segments.length > 1
                            ? `Found ${segments.length} legs on this ${state.result.documentType} confirmation. Pick one to review — the other stays on this list.`
                            : `Filled in from the ${state.result.documentType} confirmation. Check every field before saving.`}
                        {state.result.notes && (
                            <span className="block mt-1 text-[var(--text-muted)]">
                                {state.result.notes}
                            </span>
                        )}
                    </p>
                </div>
            )}

            {/* The multi-leg picker. Each row is a candidate, and choosing one
                loads it into the form for review — it is still never a write
                (invariant 4). The list stays up, so the second leg is one
                click away after the first is saved. */}
            {segments.length > 1 && (
                <ul className="flex flex-col gap-2 mt-3">
                    {segments.map((seg, i) => {
                        const [date, time] = (seg.localDateTime ?? "").split("T");

                        return (
                            <li key={`${seg.kind}-${seg.localDateTime}-${i}`}>
                                <button
                                    type="button"
                                    className="w-full text-left p-3 rounded-lg border border-[var(--border-strong)]
                                               hover:bg-[var(--sidebar)] transition-colors flex items-start gap-3"
                                    onClick={() =>
                                        onCandidate(
                                            seg,
                                            state.sourceText ?? "",
                                            state.result?.uncertainFields ?? [],
                                        )
                                    }
                                >
                                    <span className="q-tag q-tag-parsed !text-[11px] shrink-0 mt-px">
                                        {seg.kind === "arrival" ? "Arrival" : "Departure"}
                                    </span>
                                    <span className="min-w-0 flex-1">
                                        <span className="block text-[13px] font-medium tabular">
                                            {date || "No date found"}
                                            {time ? ` · ${time.slice(0, 5)}` : ""}
                                        </span>
                                        <span className="q-caption !mt-0.5 block truncate">
                                            {[seg.carrier, seg.origin, seg.destination]
                                                .filter(Boolean)
                                                .join(" · ") || "No route found"}
                                        </span>
                                    </span>
                                    <span className="text-[13px] font-medium text-[var(--primary)] shrink-0">
                                        Review
                                    </span>
                                </button>
                            </li>
                        );
                    })}
                </ul>
            )}
        </div>
    );
}

/**
 * Fold an extraction candidate into the form values.
 *
 * `localDateTime` is wall-clock with no zone and `ianaTimezone` is separate,
 * exactly as `extract.ts` returns them — they are kept apart right up to the
 * point where the server converts, so a wrong zone guess never silently
 * becomes a wrong instant.
 */
function applyCandidate(
    current: SegmentDraft,
    segment: ExtractedSegment,
    sourceText: string,
    uncertainFields: string[],
    tripCurrency: string,
): SegmentDraft {
    const [date, time] = (segment.localDateTime ?? "").split("T");

    return {
        ...current,
        kind: segment.kind ?? current.kind,
        date: date || current.date,
        time: (time ?? "").slice(0, 5) || current.time,
        timezone: segment.ianaTimezone || current.timezone,
        origin: segment.origin ?? current.origin,
        destination: segment.destination ?? current.destination,
        carrier: segment.carrier ?? current.carrier,
        confirmationCode: segment.confirmationCode ?? current.confirmationCode,
        // Minor units back to a typed amount, in the currency the confirmation
        // was priced in when the model could tell; the server converts once
        // on save. An unrecognised code keeps the form's currency.
        ...(typeof segment.costCents === "number"
            ? (() => {
                  const code =
                      segment.currency && isSupportedCurrency(segment.currency)
                          ? segment.currency
                          : (current.currency ?? tripCurrency);
                  return {
                      cost: minorToInput(segment.costCents, code),
                      currency: code,
                  };
              })()
            : {}),
        parsedFromText: sourceText,
        uncertain: uncertainFields,
    };
}

/* --- Fields -------------------------------------------------------------- */

function TextField({
    label,
    name,
    value,
    onChange,
    error,
    warn,
    hint,
    type = "text",
    placeholder,
    inputMode,
    prefix,
    required,
}: {
    label: string;
    name: string;
    value: string;
    onChange: (value: string) => void;
    error?: string;
    warn?: boolean;
    hint?: string;
    type?: string;
    placeholder?: string;
    inputMode?: "decimal" | "text";
    prefix?: string;
    required?: boolean;
}) {
    const id = useId();
    const noteId = `${id}-note`;
    const describedBy = [warn ? noteId : null, hint ? `${id}-hint` : null]
        .filter(Boolean)
        .join(" ");

    return (
        <div>
            <label htmlFor={id} className="q-th block mb-1.5">
                {label}
            </label>
            <div className="relative">
                {prefix && (
                    <span
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] text-[14px]"
                        aria-hidden="true"
                    >
                        {prefix}
                    </span>
                )}
                <input
                    id={id}
                    name={name}
                    type={type}
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    placeholder={placeholder}
                    inputMode={inputMode}
                    required={required}
                    aria-describedby={describedBy || undefined}
                    aria-invalid={error ? true : undefined}
                    className={`q-input tabular ${prefix ? "!pl-7" : ""} ${
                        error ? "q-input-error" : warn ? "q-input-warning pr-10" : ""
                    }`}
                />
                {warn && !error && (
                    <span
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--warning)]"
                        aria-hidden="true"
                    >
                        <CircleAlert size={18} strokeWidth={1.75} />
                    </span>
                )}
            </div>

            {hint && (
                <span id={`${id}-hint`} className="q-hint">
                    {hint}
                </span>
            )}

            {/* Low confidence carries an icon and a sentence, never color alone. */}
            {warn && !error && (
                <p
                    id={noteId}
                    className="flex items-center gap-1.5 mt-1.5 text-[13px] font-medium text-[var(--warning)]"
                >
                    <CircleAlert size={15} strokeWidth={1.75} aria-hidden="true" />
                    Low confidence — please confirm
                </p>
            )}

            {error && <FieldError message={error} />}
        </div>
    );
}

function SelectField({
    label,
    name,
    value,
    onChange,
    options,
    error,
    warn,
    hint,
}: {
    label: string;
    name: string;
    value: string;
    onChange: (value: string) => void;
    options: { value: string; label: string }[];
    error?: string;
    warn?: boolean;
    hint?: string;
}) {
    const id = useId();
    const noteId = `${id}-note`;
    const describedBy = [warn ? noteId : null, hint ? `${id}-hint` : null]
        .filter(Boolean)
        .join(" ");

    return (
        <div>
            <label htmlFor={id} className="q-th block mb-1.5">
                {label}
            </label>
            <select
                id={id}
                name={name}
                value={value}
                onChange={(e) => onChange(e.target.value)}
                aria-describedby={describedBy || undefined}
                aria-invalid={error ? true : undefined}
                className={`q-input ${error ? "q-input-error" : warn ? "q-input-warning" : ""}`}
            >
                {options.map((o) => (
                    <option key={o.value} value={o.value}>
                        {o.label}
                    </option>
                ))}
            </select>

            {hint && (
                <span id={`${id}-hint`} className="q-hint">
                    {hint}
                </span>
            )}

            {warn && !error && (
                <p
                    id={noteId}
                    className="flex items-center gap-1.5 mt-1.5 text-[13px] font-medium text-[var(--warning)]"
                >
                    <CircleAlert size={15} strokeWidth={1.75} aria-hidden="true" />
                    Low confidence — please confirm
                </p>
            )}

            {error && <FieldError message={error} />}
        </div>
    );
}

function FieldError({ message }: { message: string }) {
    return (
        <p role="alert" className="q-form-error mt-1.5">
            <CircleAlert size={15} strokeWidth={1.75} aria-hidden="true" />
            <span>{message}</span>
        </p>
    );
}

/** Re-exported so the table's edit button can build a draft from a row. */
export { Pencil as EditIcon };
