"use client";

/**
 * Where everyone is staying, and what it costs them.
 *
 * This is the other half of "what it actually cost each person to be there":
 * flights are on /journeys, and a member paying for their own hotel while
 * everyone else splits a rental is exactly the disparity the product exists to
 * surface. It feeds `computeBurden` through `lodgingCentsByMember`.
 *
 * Invariant 6: the four kinds are distinguished by label and icon, never by a
 * colour alone, and "not answered yet" carries its own icon and sentence
 * rather than an empty cell the reader has to interpret.
 */

import { useActionState, useEffect, useId, useRef, useState } from "react";
import { useActionSuccess } from "@/components/useActionSuccess";
import {
    Building2,
    CircleAlert,
    House,
    Pencil,
    Trash2,
    Users,
    X,
    type LucideIcon,
} from "lucide-react";
import { Avatar } from "@/components/Avatar";
import {
    deleteLodging,
    saveLodging,
    type DeleteLodgingState,
    type LodgingFormState,
} from "@/app/trips/[tripId]/lodging/actions";
import { LODGING_KINDS, kindTakesCost, type LodgingKind } from "@/lib/lodging-kinds";
import { money } from "@/lib/format";
import { PlacePicker } from "@/components/places/PlacePicker";
import { mapsSearchUrl } from "@/lib/places/maps-links";
import { minorToInput } from "@/lib/money";
import { amountPlaceholder, conversionNote } from "@/lib/currency-entry";
import { CurrencySelect } from "@/components/CurrencySelect";

const EMPTY_SAVE: LodgingFormState = {};
const EMPTY_DELETE: DeleteLodgingState = {};

/** Shape the server page hands down. */
export interface LodgingView {
    membershipId: string;
    displayName: string;
    colorIndex: number;
    isViewer: boolean;
    lodging: {
        id: string;
        kind: LodgingKind;
        /** Trip-currency minor units. */
        costCents: number | null;
        /** Set when entered in another currency: as typed, its code, the rate applied. */
        originalCostMinor: number | null;
        originalCurrency: string | null;
        fxRate: string | null;
        nights: number | null;
        notes: string | null;
        /** Where they are staying, when entered. */
        placeName?: string | null;
        placeId?: string | null;
        placeLat?: number | null;
        placeLng?: number | null;
    } | null;
}

const KIND_ICON: Record<LodgingKind, LucideIcon> = {
    shared: Users,
    hotel: Building2,
    home: House,
    hosted: House,
};

function kindMeta(kind: LodgingKind) {
    return LODGING_KINDS.find((k) => k.value === kind) ?? LODGING_KINDS[0];
}

interface Draft {
    membershipId: string;
    kind: LodgingKind;
    /** As typed, in `currency`; converted to trip-currency minor units once, server-side. */
    cost: string;
    currency: string;
    nights: string;
    notes: string;
}

function draftFor(view: LodgingView, tripCurrency: string): Draft {
    const l = view.lodging;
    // A cost typed in another currency reopens in that currency, so an
    // untouched re-save keeps its original amount and rate.
    const original = l?.originalCurrency && typeof l.originalCostMinor === "number";

    return {
        membershipId: view.membershipId,
        kind: l?.kind ?? "shared",
        cost: original
            ? minorToInput(l.originalCostMinor, l.originalCurrency as string)
            : minorToInput(l?.costCents ?? null, tripCurrency),
        currency: (original ? l?.originalCurrency : null) ?? tripCurrency,
        nights: l && typeof l.nights === "number" ? String(l.nights) : "",
        notes: l?.notes ?? "",
    };
}

export function LodgingList({
    tripId,
    rows,
    nightsHint,
    bias,
    currency,
}: {
    tripId: string;
    rows: LodgingView[];
    /** Trip destination, to bias place suggestions towards it. */
    bias?: { lat: number; lng: number } | null;
    /** Nights implied by the trip dates, offered as the placeholder. */
    nightsHint: number | null;
    /** The trip's base currency: every stored cost is in its minor units. */
    currency: string;
}) {
    // `key` bumps on every open so the dialog remounts with the new draft as
    // its initial state — syncing props into state in an effect is the pattern
    // the React lint rules reject.
    const [dialog, setDialog] = useState<{
        open: boolean;
        view: LodgingView | null;
        key: number;
    }>({ open: false, view: null, key: 0 });

    const answered = rows.filter((r) => r.lodging);
    const unanswered = rows.filter((r) => !r.lodging);

    function openFor(view: LodgingView) {
        setDialog((d) => ({ open: true, view, key: d.key + 1 }));
    }

    return (
        <div className="flex flex-col gap-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <h1 className="q-page-title">Lodging</h1>
                    <p className="q-caption mt-1.5">
                        Who is staying where, and what it costs them. Separately-paid
                        lodging counts toward that person&apos;s share of the trip.
                    </p>
                </div>
            </div>

            {unanswered.length > 0 && (
                <div className="q-banner-warning" role="status">
                    <CircleAlert
                        size={20}
                        strokeWidth={1.75}
                        className="text-[var(--warning)] shrink-0 mt-0.5"
                        aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                        <p className="text-[14px] font-semibold">
                            {unanswered.length === 1
                                ? "One person has not said where they are staying"
                                : `${unanswered.length} people have not said where they are staying`}
                        </p>
                        <p className="q-caption mt-1">
                            Cost per person stays incomplete until they do.
                        </p>
                    </div>
                </div>
            )}

            <section className="q-card overflow-hidden" aria-labelledby="lodging-heading">
                <h2 id="lodging-heading" className="q-sr-only">
                    Lodging by member
                </h2>

                <ul className="divide-y divide-[var(--border)]">
                    {rows.map((row) => (
                        <LodgingRowView
                            key={row.membershipId}
                            tripId={tripId}
                            row={row}
                            currency={currency}
                            onEdit={() => openFor(row)}
                        />
                    ))}
                </ul>
            </section>

            {answered.length > 0 && (
                <p className="q-caption">
                    Shared bookings are split as an expense, so they are not counted here
                    as a personal cost.
                </p>
            )}

            {dialog.open && dialog.view && (
                <LodgingDialog
                    key={dialog.key}
                    tripId={tripId}
                    view={dialog.view}
                    nightsHint={nightsHint}
                    bias={bias}
                    tripCurrency={currency}
                    onClose={() => setDialog((d) => ({ ...d, open: false }))}
                />
            )}
        </div>
    );
}

/* --- Rows ---------------------------------------------------------------- */

function LodgingRowView({
    tripId,
    row,
    currency,
    onEdit,
}: {
    tripId: string;
    row: LodgingView;
    currency: string;
    onEdit: () => void;
}) {
    const l = row.lodging;
    const meta = l ? kindMeta(l.kind) : null;
    const Icon = l ? KIND_ICON[l.kind] : CircleAlert;

    return (
        <li className="flex flex-wrap items-center gap-x-4 gap-y-3 p-4 sm:px-5">
            <Avatar
                name={row.displayName}
                colorIndex={row.colorIndex}
                size="md"
                decorative
            />

            <div className="min-w-0 flex-1">
                <p className="font-medium truncate">
                    {row.displayName}
                    {row.isViewer && (
                        <span className="text-[var(--text-muted)] font-normal"> (you)</span>
                    )}
                </p>

                {l && meta ? (
                    <p className="q-caption mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="inline-flex items-center gap-1.5">
                            <Icon size={15} strokeWidth={1.75} aria-hidden="true" />
                            {meta.label}
                        </span>
                        {typeof l.nights === "number" && (
                            <span className="tabular">
                                · {l.nights} {l.nights === 1 ? "night" : "nights"}
                            </span>
                        )}
                        {l.notes && <span className="truncate">· {l.notes}</span>}
                        {l.placeName && (
                            <span>
                                · {l.placeName}
                                {mapsSearchUrl({
                                    name: l.placeName,
                                    placeId: l.placeId,
                                    lat: l.placeLat,
                                    lng: l.placeLng,
                                }) && (
                                    <>
                                        {" · "}
                                        <a
                                            href={
                                                mapsSearchUrl({
                                                    name: l.placeName,
                                                    placeId: l.placeId,
                                                    lat: l.placeLat,
                                                    lng: l.placeLng,
                                                }) ?? undefined
                                            }
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="underline"
                                        >
                                            Open in Maps
                                            <span className="q-sr-only"> ({l.placeName})</span>
                                        </a>
                                    </>
                                )}
                            </span>
                        )}
                    </p>
                ) : (
                    <p className="q-caption mt-0.5 flex items-center gap-1.5">
                        <CircleAlert
                            size={15}
                            strokeWidth={1.75}
                            className="text-[var(--warning)]"
                            aria-hidden="true"
                        />
                        Not answered yet
                    </p>
                )}
            </div>

            <div className="flex items-center gap-3 ml-auto">
                <LodgingCost lodging={l} currency={currency} />

                <button
                    type="button"
                    className="q-btn q-btn-secondary !py-2 !px-3"
                    onClick={onEdit}
                >
                    <Pencil size={16} strokeWidth={1.75} aria-hidden="true" />
                    <span className="text-[13px]">{l ? "Edit" : "Add"}</span>
                    <span className="q-sr-only"> lodging for {row.displayName}</span>
                </button>

                {l && (
                    <DeleteLodgingButton
                        tripId={tripId}
                        lodgingId={l.id}
                        name={row.displayName}
                    />
                )}
            </div>
        </li>
    );
}

/**
 * The money column.
 *
 * Three states, and they are genuinely different: an amount, a real zero for a
 * kind that costs nothing, and a gap where someone owes a figure. The third
 * gets the icon and the words (invariant 6) — an empty cell would read as free.
 */
function LodgingCost({
    lodging,
    currency,
}: {
    lodging: LodgingView["lodging"];
    currency: string;
}) {
    if (!lodging) return null;

    if (!kindTakesCost(lodging.kind)) {
        return <span className="q-caption">No personal cost</span>;
    }

    if (lodging.costCents === null) {
        return (
            <span className="q-caption inline-flex items-center gap-1.5">
                <CircleAlert
                    size={15}
                    strokeWidth={1.75}
                    className="text-[var(--warning)]"
                    aria-hidden="true"
                />
                Missing cost
            </span>
        );
    }

    const note = conversionNote(lodging.originalCostMinor, lodging.originalCurrency, lodging.fxRate);

    return (
        <span className="text-right">
            <span className="block text-[15px] font-semibold tabular">
                {money(lodging.costCents, { currency })}
            </span>
            {note && (
                <span className="block text-[12px] text-[var(--text-muted)] tabular">{note}</span>
            )}
        </span>
    );
}

function DeleteLodgingButton({
    tripId,
    lodgingId,
    name,
}: {
    tripId: string;
    lodgingId: string;
    name: string;
}) {
    const action = deleteLodging.bind(null, tripId);
    const [state, formAction, pending] = useActionState(action, EMPTY_DELETE);
    const [confirming, setConfirming] = useState(false);

    if (!confirming) {
        return (
            <button
                type="button"
                className="q-btn q-btn-quiet !py-2 !px-2"
                onClick={() => setConfirming(true)}
            >
                <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />
                <span className="q-sr-only">Remove lodging for {name}</span>
            </button>
        );
    }

    return (
        <form action={formAction} className="flex items-center gap-2">
            <input type="hidden" name="lodgingId" value={lodgingId} />
            <span className="q-caption">Remove?</span>
            <button
                type="submit"
                className="q-btn q-btn-secondary !py-1.5 !px-3 text-[13px]"
                disabled={pending}
            >
                {pending ? "Removing…" : "Yes"}
            </button>
            <button
                type="button"
                className="q-btn q-btn-quiet !py-1.5 !px-2 text-[13px]"
                onClick={() => setConfirming(false)}
            >
                No
            </button>
            {state.error && <span className="q-form-error">{state.error}</span>}
        </form>
    );
}

/* --- Dialog -------------------------------------------------------------- */

function LodgingDialog({
    tripId,
    view,
    nightsHint,
    bias,
    tripCurrency,
    onClose,
}: {
    tripId: string;
    view: LodgingView;
    nightsHint: number | null;
    bias?: { lat: number; lng: number } | null;
    tripCurrency: string;
    onClose: () => void;
}) {
    const action = saveLodging.bind(null, tripId);
    const [state, formAction, pending] = useActionState(action, EMPTY_SAVE);

    // Seeded once from the row this dialog was opened for; the parent keys the
    // component so a different row remounts rather than syncing through props.
    const [values, setValues] = useState<Draft>(() => draftFor(view, tripCurrency));

    const dialogRef = useRef<HTMLDivElement>(null);
    const lastFocused = useRef<HTMLElement | null>(null);
    const titleId = useId();

    // Close once the write succeeds; the page revalidates behind the dialog.
    useActionSuccess(state, () => onClose());

    // Focus management: remember what opened the dialog and restore it after.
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
    }, [onClose]);

    const errors = state.fieldErrors ?? {};
    const takesCost = kindTakesCost(values.kind);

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
                            {view.lodging ? "Edit lodging" : "Add lodging"}
                        </h2>
                        <p className="q-caption mt-1">
                            Where {view.isViewer ? "you are" : `${view.displayName} is`} staying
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
                        <input type="hidden" name="membershipId" value={values.membershipId} />

                        <fieldset>
                            <legend className="q-label mb-2">Arrangement</legend>
                            <div className="flex flex-col gap-2">
                                {LODGING_KINDS.map((k) => (
                                    <label
                                        key={k.value}
                                        className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                                            values.kind === k.value
                                                ? "border-[var(--primary)] bg-[var(--primary-tint)]"
                                                : "border-[var(--border-strong)] hover:bg-[var(--sidebar)]"
                                        }`}
                                    >
                                        <input
                                            type="radio"
                                            name="kind"
                                            value={k.value}
                                            checked={values.kind === k.value}
                                            onChange={() =>
                                                setValues((v) => ({ ...v, kind: k.value }))
                                            }
                                            className="mt-0.5"
                                        />
                                        <span className="min-w-0">
                                            <span className="block text-[14px] font-medium">
                                                {k.label}
                                            </span>
                                            <span className="q-hint !mt-0.5">{k.hint}</span>
                                        </span>
                                    </label>
                                ))}
                            </div>
                        </fieldset>

                        {/* The cost field appears only for the one kind that carries a
                            personal cost — asking for an amount that will be discarded
                            is worse than not asking for it. */}
                        {takesCost && (
                            <div>
                                <label htmlFor="lodging-cost" className="q-label">
                                    Cost
                                </label>
                                <div className="flex gap-2 mt-1.5">
                                    <input
                                        id="lodging-cost"
                                        name="cost"
                                        inputMode="decimal"
                                        placeholder={amountPlaceholder(values.currency, 240)}
                                        value={values.cost}
                                        onChange={(e) =>
                                            setValues((v) => ({ ...v, cost: e.target.value }))
                                        }
                                        className={`q-input tabular flex-1 min-w-0 ${
                                            errors.cost ? "q-input-error" : ""
                                        }`}
                                        aria-describedby={
                                            errors.cost ? "lodging-cost-error" : undefined
                                        }
                                    />
                                    <CurrencySelect
                                        id="lodging-currency"
                                        value={values.currency}
                                        onChange={(code) =>
                                            setValues((v) => ({ ...v, currency: code }))
                                        }
                                        tripCurrency={tripCurrency}
                                        label="Currency of this cost"
                                        hideLabel
                                        compact
                                        className="w-[96px] shrink-0"
                                    />
                                </div>
                                {errors.cost ? (
                                    <p id="lodging-cost-error" className="q-form-error mt-1.5">
                                        <CircleAlert
                                            size={15}
                                            strokeWidth={1.75}
                                            className="shrink-0 mt-px"
                                            aria-hidden="true"
                                        />
                                        {errors.cost}
                                    </p>
                                ) : (
                                    <span className="q-hint">
                                        {values.currency === tripCurrency
                                            ? "Total for the stay, not per night."
                                            : `Total for the stay, in ${values.currency}. Converted to ${tripCurrency} at today's rate when you save.`}
                                    </span>
                                )}
                            </div>
                        )}

                        <div>
                            <label htmlFor="lodging-place" className="q-label">
                                Where {view.isViewer ? "you're" : "they're"} staying{" "}
                                <span className="font-normal text-[var(--text-muted)]">
                                    (optional)
                                </span>
                            </label>
                            <PlacePicker
                                id="lodging-place"
                                name="placeName"
                                hiddenNames={{
                                    placeId: "placeId",
                                    lat: "placeLat",
                                    lng: "placeLng",
                                }}
                                defaultValue={{
                                    name: view.lodging?.placeName,
                                    placeId: view.lodging?.placeId,
                                    lat: view.lodging?.placeLat,
                                    lng: view.lodging?.placeLng,
                                }}
                                bias={bias}
                                placeholder="Hyatt Regency, Portland"
                            />
                        </div>

                        <div>
                            <label htmlFor="lodging-nights" className="q-label">
                                Nights{" "}
                                <span className="font-normal text-[var(--text-muted)]">
                                    (optional)
                                </span>
                            </label>
                            <input
                                id="lodging-nights"
                                name="nights"
                                inputMode="numeric"
                                placeholder={nightsHint ? String(nightsHint) : "3"}
                                value={values.nights}
                                onChange={(e) =>
                                    setValues((v) => ({ ...v, nights: e.target.value }))
                                }
                                className={`q-input tabular mt-1.5 ${
                                    errors.nights ? "q-input-error" : ""
                                }`}
                            />
                            {errors.nights && (
                                <p className="q-form-error mt-1.5">
                                    <CircleAlert
                                        size={15}
                                        strokeWidth={1.75}
                                        className="shrink-0 mt-px"
                                        aria-hidden="true"
                                    />
                                    {errors.nights}
                                </p>
                            )}
                        </div>

                        <div>
                            <label htmlFor="lodging-notes" className="q-label">
                                Notes{" "}
                                <span className="font-normal text-[var(--text-muted)]">
                                    (optional)
                                </span>
                            </label>
                            <input
                                id="lodging-notes"
                                name="notes"
                                placeholder="Hyatt downtown, checking in late"
                                value={values.notes}
                                onChange={(e) =>
                                    setValues((v) => ({ ...v, notes: e.target.value }))
                                }
                                className="q-input mt-1.5"
                            />
                        </div>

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
                            {pending ? "Saving…" : "Save lodging"}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
