"use client";

/**
 * The journeys table, its phone card equivalent, and the dialogs they open.
 *
 * Ported from mockups/journeys.html: the same columns, the same hover row
 * actions, the same stacked cards below the table's breakpoint.
 *
 * Invariant 6: "missing cost" is never just an amber cell — it carries an icon,
 * the words "Missing cost", and an explicit "Add cost" action.
 *
 * All times render in the trip's destination zone, passed in explicitly
 * (invariant 2), so the table and the timeline above it agree.
 */

import { useActionState, useEffect, useMemo, useState } from "react";
import {
    CircleAlert,
    Clipboard,
    Navigation,
    Pencil,
    Plane,
    Trash2,
    TriangleAlert,
} from "lucide-react";
import { Avatar } from "@/components/Avatar";
import {
    SegmentDialog,
    emptyDraft,
    type MemberOption,
    type SegmentDraft,
} from "@/components/SegmentDialog";
import { deleteSegment, type DeleteSegmentState } from "@/app/trips/[tripId]/journeys/actions";
import type { WhatIfData } from "@/components/WhatIfPreview";
import { money } from "@/lib/format";
import type { DirectionsLink } from "@/lib/places/maps-links";
import { clearIntent, onIntent, peekIntent } from "@/lib/intent";

/** Shape the server page hands down; times pre-formatted in the trip zone. */
export interface JourneyView {
    membershipId: string;
    displayName: string;
    colorIndex: number;
    homeLabel: string;
    route: { from: string; to: string } | null;
    arrival: LegView | null;
    departure: LegView | null;
    totalCostCents: number | null;
    /** The trip's currency, which `totalCostCents` is in. */
    currency: string;
    /** "¥12,000 · converted at 0.0067" when a leg was entered in another currency. */
    costNote: string | null;
    missingCost: boolean;
    /** "Airport to your stay" link; only set on the viewer's own row. */
    airportToStay?: DirectionsLink | null;
}

export interface LegView {
    segmentId: string;
    /** "Sat 24 Oct, 11:40pm" */
    when: string;
    /**
     * The instant as epoch milliseconds, for sorting only.
     *
     * Not a zone violation: an epoch number carries no zone at all, and the
     * client never formats it — `when` above is the rendered string, converted
     * server-side in the destination zone (invariant 2). Sorting needs an
     * ordering, and ordering formatted strings would sort "Sat" before "Sun"
     * alphabetically rather than chronologically.
     */
    atMs: number;
    /** "PDT" */
    zoneAbbrev: string;
    /** Form values, so editing opens pre-filled without a second query. */
    draft: SegmentDraft;
    carrier: string | null;
    confirmationCode: string | null;
    parsed: boolean;
}

type Filter = "all" | "arriving" | "departing" | "missing";

/** The comp's four sort orders (mockups/journeys.html, #sort-select). */
type Sort = "arrival" | "departure" | "cost" | "member";

interface ShrinkInfo {
    beforeHours: number;
    afterHours: number;
    deltaHours: number;
}

export function JourneyList({
    tripId,
    journeys,
    members,
    timezones,
    defaultTimezone,
    viewerMembershipId,
    whatIf,
    currency = "USD",
}: {
    whatIf?: WhatIfData;
    tripId: string;
    journeys: JourneyView[];
    members: MemberOption[];
    timezones: { value: string; label: string }[];
    defaultTimezone: string;
    viewerMembershipId: string;
    /** The trip's base currency, which the cost field defaults to. */
    currency?: string;
}) {
    const [filter, setFilter] = useState<Filter>("all");
    // PHASE 5: the comp's sort control, deliberately deferred from week 3.
    const [sort, setSort] = useState<Sort>("arrival");

    // Set by the last successful save; cleared when another dialog opens, so
    // the banner always refers to the change the reader just made.
    const [shrink, setShrink] = useState<ShrinkInfo | null>(null);

    // `key` bumps on every open so the dialog remounts with the new draft as
    // its initial state — the alternative, syncing props into state inside an
    // effect, is the cascading-render pattern the React lint rules reject.
    const [dialog, setDialog] = useState<{
        open: boolean;
        mode: "manual" | "paste";
        draft: SegmentDraft;
        key: number;
        previewOnly?: boolean;
        pasteText?: string;
    }>(() => {
        // Arrived from the command palette ("Add your journey", or a pasted
        // confirmation): open the dialog the palette asked for.
        const intent = peekIntent(tripId, "journeys");
        return {
            open: Boolean(intent),
            mode: intent?.action === "paste" ? "paste" : "manual",
            draft: emptyDraft(viewerMembershipId, defaultTimezone),
            key: 0,
            pasteText: intent?.text,
        };
    });

    // The intent above is consumed once read; the subscription catches the
    // palette firing while this screen is already open.
    useEffect(() => {
        clearIntent(tripId, "journeys");
        return onIntent(tripId, "journeys", (intent) => {
            setShrink(null);
            setDialog((d) => ({
                open: true,
                mode: intent.action === "paste" ? "paste" : "manual",
                draft: emptyDraft(viewerMembershipId, defaultTimezone),
                key: d.key + 1,
                pasteText: intent.text,
            }));
        });
    }, [tripId, viewerMembershipId, defaultTimezone]);

    // Every leg renders in the trip's zone, so the abbreviation is the same
    // on every row (barring a DST change mid-trip); the header carries it.
    const tableZone =
        journeys.find((j) => j.arrival)?.arrival?.zoneAbbrev ??
        journeys.find((j) => j.departure)?.departure?.zoneAbbrev ??
        null;

    const counts = useMemo(
        () => ({
            all: journeys.filter((j) => j.arrival || j.departure).length,
            arriving: journeys.filter((j) => j.arrival).length,
            departing: journeys.filter((j) => j.departure).length,
            missing: journeys.filter((j) => j.missingCost).length,
        }),
        [journeys],
    );

    const visible = useMemo(() => {
        const filtered = (() => {
            switch (filter) {
                case "arriving":
                    return journeys.filter((j) => j.arrival);
                case "departing":
                    return journeys.filter((j) => j.departure);
                case "missing":
                    return journeys.filter((j) => j.missingCost);
                default:
                    return journeys.filter((j) => j.arrival || j.departure);
            }
        })();

        // A missing value always sorts last rather than as zero: somebody who
        // has not entered a cost is not the cheapest traveller, and somebody
        // with no flight yet is not the earliest arrival.
        const last = Number.POSITIVE_INFINITY;

        return filtered.slice().sort((a, b) => {
            switch (sort) {
                case "departure":
                    return (
                        (a.departure?.atMs ?? last) -
                        (b.departure?.atMs ?? last)
                    );
                case "cost":
                    // Descending: the point of the screen is the disparity, and
                    // the expensive journeys are the ones worth looking at.
                    return (b.totalCostCents ?? -1) - (a.totalCostCents ?? -1);
                case "member":
                    return a.displayName.localeCompare(b.displayName);
                default:
                    return (
                        (a.arrival?.atMs ?? last) -
                        (b.arrival?.atMs ?? last)
                    );
            }
        });
    }, [journeys, filter, sort]);

    function openAdd(mode: "manual" | "paste") {
        setShrink(null);
        setDialog((d) => ({
            open: true,
            mode,
            draft: emptyDraft(viewerMembershipId, defaultTimezone),
            key: d.key + 1,
        }));
    }

    function openTry() {
        setShrink(null);
        setDialog((d) => ({
            open: true,
            mode: "manual",
            draft: emptyDraft(viewerMembershipId, defaultTimezone),
            key: d.key + 1,
            previewOnly: true,
        }));
    }

    function openEdit(leg: LegView) {
        setShrink(null);
        setDialog((d) => ({
            open: true,
            mode: "manual",
            draft: leg.draft,
            key: d.key + 1,
        }));
    }

    return (
        <>
            <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
                <div>
                    <h1 className="q-page-title">Journeys</h1>
                    <p className="q-caption mt-1.5">Every arrival and departure, in local time</p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                    {whatIf && (
                        <button type="button" className="q-btn q-btn-secondary" onClick={openTry}>
                            <Plane size={20} strokeWidth={1.75} aria-hidden="true" /> Try a flight
                        </button>
                    )}
                    <button
                        type="button"
                        className="q-btn q-btn-secondary"
                        onClick={() => openAdd("paste")}
                    >
                        <Clipboard size={20} strokeWidth={1.75} aria-hidden="true" /> Paste
                        confirmation
                    </button>
                    <button
                        type="button"
                        className="q-btn q-btn-primary"
                        onClick={() => openAdd("manual")}
                    >
                        Add journey
                    </button>
                </div>
            </div>

            {shrink && <ShrinkBanner shrink={shrink} />}

            {counts.all === 0 ? (
                <EmptyState onAdd={() => openAdd("manual")} onPaste={() => openAdd("paste")} />
            ) : (
                <>
                    <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
                        <div
                            className="flex flex-wrap items-center gap-2.5"
                            role="group"
                            aria-label="Filter journeys"
                        >
                            <FilterPill
                                active={filter === "all"}
                                onClick={() => setFilter("all")}
                                count={counts.all}
                            >
                                All
                            </FilterPill>
                            <FilterPill
                                active={filter === "arriving"}
                                onClick={() => setFilter("arriving")}
                                count={counts.arriving}
                            >
                                Arriving
                            </FilterPill>
                            <FilterPill
                                active={filter === "departing"}
                                onClick={() => setFilter("departing")}
                                count={counts.departing}
                            >
                                Departing
                            </FilterPill>
                            {counts.missing > 0 && (
                                <FilterPill
                                    active={filter === "missing"}
                                    onClick={() => setFilter("missing")}
                                    count={counts.missing}
                                    icon={
                                        <CircleAlert
                                            size={15}
                                            strokeWidth={1.75}
                                            className="text-[var(--warning)]"
                                            aria-hidden="true"
                                        />
                                    }
                                >
                                    Missing cost
                                </FilterPill>
                            )}
                        </div>

                        <div className="flex items-center gap-3">
                            <label className="q-sr-only" htmlFor="journey-sort">
                                Sort journeys
                            </label>
                            <div className="q-pill !rounded-lg !py-0 !px-0 overflow-hidden">
                                <select
                                    id="journey-sort"
                                    value={sort}
                                    onChange={(e) => setSort(e.target.value as Sort)}
                                    className="bg-transparent py-2.5 pl-3.5 pr-9 text-[13px] font-medium
                                               appearance-none cursor-pointer"
                                >
                                    <option value="arrival">Sort: Arrival time</option>
                                    <option value="departure">Sort: Departure time</option>
                                    <option value="cost">Sort: Cost</option>
                                    <option value="member">Sort: Member</option>
                                </select>
                            </div>
                        </div>
                    </div>

                    <section
                        className="q-card overflow-hidden q-responsive-table"
                        aria-labelledby="journeys-heading"
                    >
                        <h2 id="journeys-heading" className="q-sr-only">
                            All journeys
                        </h2>

                        <div
                            className="overflow-x-auto"
                            tabIndex={0}
                            role="group"
                            aria-label="Table, scrollable horizontally"
                        >
                            <table className="q-table min-w-[760px]">
                                <thead>
                                    <tr>
                                        <th scope="col" className="q-th">
                                            Member
                                        </th>
                                        {/* No route column: the origin is under each
                                            name, and every route ends at the same
                                            destination. The zone is the same for
                                            every row too, so it is said once here. */}
                                        <th scope="col" className="q-th">
                                            Arrives{tableZone ? ` · ${tableZone}` : ""}
                                        </th>
                                        <th scope="col" className="q-th">
                                            Departs{tableZone ? ` · ${tableZone}` : ""}
                                        </th>
                                        <th scope="col" className="q-th">
                                            Carrier
                                        </th>
                                        <th scope="col" className="q-th text-right">
                                            Cost
                                        </th>
                                        <th scope="col">
                                            <span className="q-sr-only">Row actions</span>
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {visible.map((j) => (
                                        <JourneyRowView
                                            key={j.membershipId}
                                            tripId={tripId}
                                            tableZone={tableZone}
                                            journey={j}
                                            onEdit={openEdit}
                                            onAddCost={openEdit}
                                        />
                                    ))}
                                </tbody>
                            </table>
                        </div>

                        <ul className="q-stacked-card divide-y divide-[var(--border)]">
                            {visible.map((j) => (
                                <JourneyCard
                                    key={j.membershipId}
                                    tripId={tripId}
                                    journey={j}
                                    onEdit={openEdit}
                                />
                            ))}
                        </ul>

                        <div
                            className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3.5
                                       border-t border-[var(--border)]"
                        >
                            <p className="q-caption tabular">
                                {visible.length} journey{visible.length === 1 ? "" : "s"}
                                {counts.missing > 0 && ` · ${counts.missing} missing travel cost`}
                            </p>
                        </div>
                    </section>
                </>
            )}

            <SegmentDialog
                key={dialog.key}
                tripId={tripId}
                open={dialog.open}
                mode={dialog.mode}
                pasteText={dialog.pasteText}
                draft={dialog.draft}
                members={members}
                timezones={timezones}
                onClose={() => setDialog((d) => ({ ...d, open: false }))}
                onSaved={(info) => setShrink(info ?? null)}
                whatIf={whatIf}
                viewerMembershipId={viewerMembershipId}
                previewOnly={dialog.previewOnly}
                tripCurrency={currency}
            />
        </>
    );
}

/* --- Shrink warning ------------------------------------------------------ */

/**
 * Surfaced when the last saved segment cut the full-group window.
 *
 * Invariant 6: the amber band is backed by an icon and a sentence stating both
 * numbers, so the warning survives being read in greyscale or by a screen
 * reader.
 */
function ShrinkBanner({
    shrink,
}: {
    shrink: ShrinkInfo;
}) {
    return (
        <div className="q-banner-warning mb-5" role="status">
            <TriangleAlert
                size={20}
                strokeWidth={1.75}
                className="text-[var(--warning)] shrink-0 mt-0.5"
                aria-hidden="true"
            />
            <div className="min-w-0">
                <p className="text-[14px] font-semibold">
                    That change cuts the full-group window from{" "}
                    <span className="tabular">{shrink.beforeHours}h</span> to{" "}
                    <span className="tabular">{shrink.afterHours}h</span>
                </p>
                <p className="q-caption mt-1 tabular">
                    {Math.abs(shrink.deltaHours)}h less time with everyone together.
                </p>
            </div>
        </div>
    );
}

/* --- Rows ---------------------------------------------------------------- */

function JourneyRowView({
    tripId,
    tableZone,
    journey: j,
    onEdit,
    onAddCost,
}: {
    tripId: string;
    tableZone: string | null;
    journey: JourneyView;
    onEdit: (leg: LegView) => void;
    onAddCost: (leg: LegView) => void;
}) {
    const primary = j.arrival ?? j.departure!;

    return (
        <tr>
            <th scope="row" className="font-normal">
                <span className="flex items-center gap-3">
                    <Avatar name={j.displayName} colorIndex={j.colorIndex} size="lg" decorative />
                    <span className="min-w-0">
                        <span className="flex items-center gap-1.5">
                            <span className="text-[14px] font-semibold truncate">
                                {j.displayName}
                            </span>
                            {j.missingCost && (
                                <span className="text-[var(--warning)]">
                                    <CircleAlert size={15} strokeWidth={1.75} aria-hidden="true" />
                                    <span className="q-sr-only">Missing travel cost</span>
                                </span>
                            )}
                        </span>
                        <span className="block text-[13px] text-[var(--text-muted)]">
                            {j.homeLabel === "—" ? "—" : `from ${j.homeLabel}`}
                        </span>
                    </span>
                </span>
            </th>

            <td>
                <TimeCell leg={j.arrival} tableZone={tableZone} />
                <StayLink link={j.airportToStay} />
            </td>
            <td>
                <TimeCell leg={j.departure} tableZone={tableZone} />
            </td>

            <td>
                <span className="flex items-center gap-2">
                    <span className="text-[14px]">{primary.carrier ?? "—"}</span>
                    {primary.parsed && <span className="q-tag q-tag-parsed">Parsed</span>}
                </span>
                {primary.confirmationCode && (
                    <span className="block text-[13px] text-[var(--text-muted)] tabular">
                        {primary.confirmationCode}
                    </span>
                )}
            </td>

            <td className="text-right">
                {j.totalCostCents === null ? (
                    <button
                        type="button"
                        onClick={() => onAddCost(primary)}
                        className="q-btn q-btn-secondary !py-1.5 !px-3 !text-[13px]
                                   !bg-[var(--primary-tint)] !border-[var(--primary-line)] !text-[var(--primary)]"
                    >
                        Add cost
                    </button>
                ) : (
                    <>
                        <span className="text-[14px] font-medium tabular">
                            {money(j.totalCostCents, { currency: j.currency })}
                        </span>
                        {j.costNote && (
                            <span className="block text-[12px] text-[var(--text-muted)] tabular">
                                {j.costNote}
                            </span>
                        )}
                    </>
                )}
            </td>

            <td>
                <span className="q-row-actions flex items-center gap-1 justify-end">
                    <button
                        type="button"
                        className="q-btn q-btn-quiet !p-1.5"
                        aria-label={`Edit ${j.displayName}'s journey`}
                        onClick={() => onEdit(primary)}
                    >
                        <Pencil size={18} strokeWidth={1.75} aria-hidden="true" />
                    </button>
                    <DeleteButton
                        tripId={tripId}
                        segmentId={primary.segmentId}
                        label={`Delete ${j.displayName}'s journey`}
                    />
                </span>
            </td>
        </tr>
    );
}

function StayLink({ link }: { link: DirectionsLink | null | undefined }) {
    if (!link) return null;
    return (
        <a
            href={link.url}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-1 inline-flex items-center gap-1 text-[13px] underline"
        >
            <Navigation size={12} strokeWidth={1.75} aria-hidden="true" />
            {link.label}
        </a>
    );
}

/**
 * One leg's time. The zone is in the column header; it is repeated here only
 * when this leg's differs from it (a trip that crosses a DST change).
 */
function TimeCell({ leg, tableZone }: { leg: LegView | null; tableZone: string | null }) {
    if (!leg) {
        return <span className="text-[13px] text-[var(--text-muted)]">Not entered</span>;
    }

    return (
        <>
            <span className="block text-[14px] tabular">{leg.when}</span>
            {leg.zoneAbbrev !== tableZone && (
                <span className="block text-[13px] text-[var(--text-muted)] tabular">
                    {leg.zoneAbbrev}
                </span>
            )}
        </>
    );
}

function JourneyCard({
    tripId,
    journey: j,
    onEdit,
}: {
    tripId: string;
    journey: JourneyView;
    onEdit: (leg: LegView) => void;
}) {
    const primary = j.arrival ?? j.departure!;

    return (
        <li className="p-4">
            <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                    <Avatar name={j.displayName} colorIndex={j.colorIndex} size="lg" decorative />
                    <div className="min-w-0">
                        <p className="text-[14px] font-semibold truncate">{j.displayName}</p>
                        <p className="text-[13px] text-[var(--text-muted)]">{j.homeLabel}</p>
                    </div>
                </div>
                <div className="text-right shrink-0">
                    {j.totalCostCents === null ? (
                        <span className="q-tag q-tag-warning">
                            <CircleAlert size={13} strokeWidth={1.75} aria-hidden="true" /> Missing
                            cost
                        </span>
                    ) : (
                        <>
                            <span className="block text-[15px] font-semibold tabular">
                                {money(j.totalCostCents, { currency: j.currency })}
                            </span>
                            {j.costNote && (
                                <span className="block text-[12px] text-[var(--text-muted)] tabular">
                                    {j.costNote}
                                </span>
                            )}
                        </>
                    )}
                </div>
            </div>

            <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 mt-3.5 text-[13px]">
                <div>
                    <dt className="q-th mb-0.5">Route</dt>
                    <dd className="tabular font-medium">
                        {j.route ? `${j.route.from} → ${j.route.to}` : "—"}
                    </dd>
                </div>
                <div>
                    <dt className="q-th mb-0.5">Carrier</dt>
                    <dd>
                        {primary.carrier ?? "—"}{" "}
                        {primary.confirmationCode && (
                            <span className="text-[var(--text-muted)] tabular">
                                {primary.confirmationCode}
                            </span>
                        )}
                    </dd>
                </div>
                <div>
                    <dt className="q-th mb-0.5">Arrives</dt>
                    <dd className="tabular">
                        {j.arrival ? `${j.arrival.when} ${j.arrival.zoneAbbrev}` : "Not entered"}
                    </dd>
                    <StayLink link={j.airportToStay} />
                </div>
                <div>
                    <dt className="q-th mb-0.5">Departs</dt>
                    <dd className="tabular">
                        {j.departure
                            ? `${j.departure.when} ${j.departure.zoneAbbrev}`
                            : "Not entered"}
                    </dd>
                </div>
            </dl>

            <div className="flex items-center gap-2 mt-3.5">
                <button
                    type="button"
                    onClick={() => onEdit(primary)}
                    className={`q-btn q-btn-secondary flex-1 !text-[13px] ${
                        j.totalCostCents === null
                            ? "!bg-[var(--primary-tint)] !border-[var(--primary-line)] !text-[var(--primary)]"
                            : ""
                    }`}
                >
                    {j.totalCostCents === null ? "Add cost" : "Edit"}
                </button>
                <DeleteButton
                    tripId={tripId}
                    segmentId={primary.segmentId}
                    label={`Delete ${j.displayName}'s journey`}
                />
            </div>
        </li>
    );
}

/* --- Delete -------------------------------------------------------------- */

const EMPTY_DELETE: DeleteSegmentState = {};

function DeleteButton({
    tripId,
    segmentId,
    label,
}: {
    tripId: string;
    segmentId: string;
    label: string;
}) {
    const action = deleteSegment.bind(null, tripId);
    const [state, formAction, pending] = useActionState(action, EMPTY_DELETE);
    const [confirming, setConfirming] = useState(false);

    // Deleting is destructive and the row vanishes behind it, so the button
    // asks once rather than relying on an undo that does not exist yet.
    useEffect(() => {
        if (!confirming) return;
        const timer = setTimeout(() => setConfirming(false), 4000);
        return () => clearTimeout(timer);
    }, [confirming]);

    if (!confirming) {
        return (
            <button
                type="button"
                className="q-btn q-btn-quiet !p-1.5"
                aria-label={label}
                onClick={() => setConfirming(true)}
            >
                <Trash2 size={18} strokeWidth={1.75} aria-hidden="true" />
            </button>
        );
    }

    return (
        <form action={formAction} className="inline-flex items-center gap-1.5">
            <input type="hidden" name="segmentId" value={segmentId} />
            <button
                type="submit"
                className="q-btn q-btn-secondary !py-1.5 !px-2.5 !text-[13px]"
                disabled={pending}
            >
                {pending ? "Deleting…" : "Confirm"}
            </button>
            <button
                type="button"
                className="q-btn q-btn-quiet !py-1.5 !px-2 !text-[13px]"
                onClick={() => setConfirming(false)}
            >
                Cancel
            </button>
            {state.error && <span className="q-sr-only">{state.error}</span>}
        </form>
    );
}

/* --- Bits ---------------------------------------------------------------- */

function FilterPill({
    active,
    onClick,
    count,
    icon,
    children,
}: {
    active: boolean;
    onClick: () => void;
    count?: number;
    icon?: React.ReactNode;
    children: React.ReactNode;
}) {
    return (
        <button type="button" className="q-pill" aria-pressed={active} onClick={onClick}>
            {icon}
            {children}
            {typeof count === "number" && <span className="q-pill-count tabular">{count}</span>}
        </button>
    );
}

function EmptyState({ onAdd, onPaste }: { onAdd: () => void; onPaste: () => void }) {
    return (
        <div className="q-dashed p-8 text-center">
            <Plane
                size={28}
                strokeWidth={1.5}
                className="mx-auto text-[var(--text-muted)]"
                aria-hidden="true"
            />
            <p className="font-semibold mt-3">No journeys yet</p>
            <p className="q-caption mt-1.5 mx-auto max-w-[46ch]">
                Add an arrival and a departure for each person. Once two people have both, the
                timeline shows how long everyone is actually together.
            </p>
            <div className="flex items-center justify-center gap-3 mt-4">
                <button type="button" className="q-btn q-btn-secondary" onClick={onPaste}>
                    Paste confirmation
                </button>
                <button type="button" className="q-btn q-btn-primary" onClick={onAdd}>
                    Add journey
                </button>
            </div>
        </div>
    );
}
