"use client";

/**
 * Activities — phase 3, matching mockups/activities.html.
 *
 * The comp's header names four components and they are all here:
 * `ActivityFilters` (the pills + board/list toggle), `OverlapStrip` (the slim
 * presence band with a pin per activity), `ActivityCard`, and
 * `ProposeActivityCard` (the dashed placeholder).
 *
 * This component owns the state because the comp's state spans the page: the
 * filter pills change which cards render *and* which pins the strip draws, and
 * the Propose button in the header opens a dialog that the dashed card at the
 * end of the board also opens.
 *
 * Invariant 6: the outside-window state carries an icon and a sentence on
 * every surface it appears on — the card, the strip pin's screen-reader text,
 * and the propose dialog. Never the amber tint alone. The comp models this
 * exactly and the port keeps it.
 *
 * Invariant 2: no zone logic here. Times arrive pre-formatted; the strip's
 * geometry is epoch milliseconds, which carry no zone.
 */

import { useEffect, useMemo, useState } from "react";
import { clearIntent, onIntent, peekIntent } from "@/lib/intent";
import Link from "next/link";
import {
    Beer,
    Calendar,
    Check,
    CircleAlert,
    Clock,
    Coffee,
    DollarSign,
    Film,
    Gamepad2,
    Landmark,
    MapPin,
    Navigation,
    Music,
    Pencil,
    Plus,
    Receipt,
    ShoppingBag,
    Trees,
    TriangleAlert,
    Utensils,
    type LucideIcon,
} from "lucide-react";
import { AvatarStack } from "@/components/Avatar";
import { ProposeActivityDialog } from "@/components/ProposeActivityDialog";
import { ActivitiesMapView } from "@/components/places/ActivitiesMapView";
import { mapsEnabled } from "@/lib/places/loader";
import { mapsSearchUrl, type DirectionsLink } from "@/lib/places/maps-links";
import type { DayPlanStart } from "@/components/places/DayPlanPanel";
import { RsvpControl, StatusControl, DeleteActivityButton } from "@/components/ActivityControls";
import type { ActivityStatus, RsvpState, WindowFit } from "@/lib/activity-kinds";

/** The shape the server page hands down, all strings pre-formatted. */
export interface ActivityView {
    id: string;
    title: string;
    status: ActivityStatus;
    iconName: string;
    /** "Fri 25 Oct, 7:00pm — 9:00pm", or null when no time is set. */
    when: string | null;
    placeName: string | null;
    placeId?: string | null;
    placeLat?: number | null;
    placeLng?: number | null;
    /** "Directions from your stay" and its link, precomputed on the server. */
    directions?: DirectionsLink | null;
    costLabel: string | null;
    /** "$120.00 in expenses, split 3 ways", when the activity feeds one. */
    expenseLabel: string | null;
    proposedByName: string;
    proposedByMe: boolean;
    going: { displayName: string; colorIndex: number }[];
    goingCount: number;
    undecidedCount: number;
    notGoingCount: number;
    myRsvp: RsvpState | null;
    windowFit: WindowFit;
    windowReason: string | null;
    startsAtMs: number | null;
    editDate: string;
    editStartTime: string;
    editEndTime: string;
    editCost: string;
}

export interface StripModel {
    range: { start: number; end: number };
    window: { start: number; end: number } | null;
    days: { label: string; fraction: number }[];
    windowLabel: string | null;
    windowHours: number | null;
}

const ICONS: Record<string, LucideIcon> = {
    utensils: Utensils,
    music: Music,
    trees: Trees,
    beer: Beer,
    landmark: Landmark,
    gamepad: Gamepad2,
    coffee: Coffee,
    shoppingBag: ShoppingBag,
    film: Film,
    calendar: Calendar,
};

type Filter = "all" | "confirmed" | "proposed";

export function ActivitiesScreen({
    tripId,
    activities,
    viewerIsOrganizer,
    zoneLabel,
    strip,
    destination,
    zone,
    viewerStay = null,
}: {
    tripId: string;
    activities: ActivityView[];
    /** Trip destination coordinates, to bias place search; null when not picked. */
    destination?: { lat: number; lng: number } | null;
    viewerIsOrganizer: boolean;
    zoneLabel: string;
    strip: StripModel | null;
    /** The trip's IANA zone, for the day plan's days and times. */
    zone: string;
    /** The viewer's own stay; the day plan starts there. */
    viewerStay?: DayPlanStart | null;
}) {
    const [filter, setFilter] = useState<Filter>("all");
    const [view, setView] = useState<"list" | "map">("list");
    const [dialog, setDialog] = useState<{ open: boolean; edit: ActivityView | null; key: number }>(
        () => ({ open: Boolean(peekIntent(tripId, "activities")), edit: null, key: 0 }),
    );

    // "Propose an activity" from the command palette.
    useEffect(() => {
        clearIntent(tripId, "activities");
        return onIntent(tripId, "activities", () =>
            setDialog((d) => ({ open: true, edit: null, key: d.key + 1 })),
        );
    }, [tripId]);

    const counts = useMemo(
        () => ({
            all: activities.length,
            confirmed: activities.filter((a) => a.status === "confirmed").length,
            proposed: activities.filter((a) => a.status === "proposed").length,
        }),
        [activities],
    );

    const visible = useMemo(
        () => (filter === "all" ? activities : activities.filter((a) => a.status === filter)),
        [activities, filter],
    );

    // Anything outside the window is worth a standing count above the board:
    // the whole reason this screen is not generic CRUD.
    const outsideCount = activities.filter(
        (a) => a.windowFit === "outside" || a.windowFit === "partial",
    ).length;

    function openNew() {
        setDialog((d) => ({ open: true, edit: null, key: d.key + 1 }));
    }

    function openEdit(a: ActivityView) {
        setDialog((d) => ({ open: true, edit: a, key: d.key + 1 }));
    }

    return (
        <div className="flex flex-col gap-6">
            {/* ===== Page header ===== */}
            <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <h1 className="q-page-title">Activities</h1>
                    <p className="q-caption mt-1.5">Things to do while everyone is here</p>
                </div>
                <button type="button" className="q-btn q-btn-primary" onClick={openNew}>
                    <Plus size={18} strokeWidth={1.75} aria-hidden="true" />
                    Propose activity
                </button>
            </div>

            {/* ===== Standing outside-window count ===== */}
            {outsideCount > 0 && (
                <div className="q-banner-warning" role="status">
                    <TriangleAlert
                        size={20}
                        strokeWidth={1.75}
                        className="text-[var(--warning)] shrink-0 mt-0.5"
                        aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                        <p className="text-[14px] font-semibold tabular">
                            {outsideCount === 1
                                ? "One activity falls outside the everyone-here window"
                                : `${outsideCount} activities fall outside the everyone-here window`}
                        </p>
                        <p className="q-caption mt-1">
                            Not everyone is in town for them. Each is flagged on its card.
                        </p>
                    </div>
                </div>
            )}

            {/* ===== ActivityFilters ===== */}
            {activities.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-4">
                    <div
                        className="flex flex-wrap items-center gap-2.5"
                        role="group"
                        aria-label="Filter activities"
                    >
                        {(["all", "confirmed", "proposed"] as Filter[]).map((f) => (
                            <button
                                key={f}
                                type="button"
                                className="q-pill"
                                aria-pressed={filter === f}
                                onClick={() => setFilter(f)}
                            >
                                {f === "all" ? "All" : f === "confirmed" ? "Confirmed" : "Proposed"}{" "}
                                <span className="q-pill-count tabular">{counts[f]}</span>
                            </button>
                        ))}
                    </div>

                    {/* Only offered when a map can actually render and something is pinned. */}
                    {visible.some((a) => a.placeLat != null || a.startsAtMs != null) && (
                        <div className="flex items-center gap-2.5" role="group" aria-label="View">
                            {(["list", "map"] as const).map((m) => (
                                <button
                                    key={m}
                                    type="button"
                                    className="q-pill"
                                    aria-pressed={view === m}
                                    onClick={() => setView(m)}
                                >
                                    {m === "list" ? "List" : mapsEnabled() ? "Map" : "Day plan"}
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {view === "map" && (
                <ActivitiesMapView activities={visible} zone={zone} viewerStay={viewerStay} />
            )}

            {/* ===== OverlapStrip ===== */}
            {strip && (
                <OverlapStrip
                    strip={strip}
                    activities={visible}
                    zoneLabel={zoneLabel}
                />
            )}

            {/* ===== Activity board ===== */}
            <section aria-labelledby="board-heading" hidden={view === "map"}>
                <h2 id="board-heading" className="q-sr-only">
                    Proposed and confirmed activities
                </h2>

                <ul className="grid gap-4 grid-cols-1 sm:grid-cols-2 xl:grid-cols-3">
                    {visible.map((a) => (
                        <ActivityCard
                            key={a.id}
                            tripId={tripId}
                            activity={a}
                            viewerIsOrganizer={viewerIsOrganizer}
                            onEdit={() => openEdit(a)}
                        />
                    ))}

                    <ProposeActivityCard
                        onClick={openNew}
                        isFirst={activities.length === 0}
                        filtered={activities.length > 0 && visible.length === 0}
                    />
                </ul>
            </section>

            {dialog.open && (
                <ProposeActivityDialog
                    key={dialog.key}
                    tripId={tripId}
                    activity={dialog.edit}
                    viewerIsOrganizer={viewerIsOrganizer}
                    zoneLabel={zoneLabel}
                    bias={destination}
                    onClose={() => setDialog((d) => ({ ...d, open: false }))}
                />
            )}
        </div>
    );
}

/* --- OverlapStrip -------------------------------------------------------- */

/** Closer than this along the strip (percent of its width), labels share a row and collide. */
const PIN_LABEL_GAP_PCT = 24;

/**
 * The slim presence band with a pin per activity.
 *
 * The comp hard-codes pin positions with a comment saying "a real build
 * derives them from activity.startsAt against the rendered range". This is
 * that build: `fraction` below is `pinFraction`'s arithmetic, inlined because
 * it is two lines and the component already holds the range.
 *
 * Pins for activities outside the window get the warning tag *and* a
 * screen-reader sentence, exactly as the comp does — the position alone is not
 * the state carrier.
 */
function OverlapStrip({
    strip,
    activities,
    zoneLabel,
}: {
    strip: StripModel;
    activities: ActivityView[];
    zoneLabel: string;
}) {
    const span = strip.range.end - strip.range.start;

    const placed = activities
        .filter((a): a is ActivityView & { startsAtMs: number } => a.startsAtMs !== null)
        .map((a) => ({
            id: a.id,
            title: a.title,
            outside: a.windowFit === "outside" || a.windowFit === "partial",
            reason: a.windowReason,
            left:
                span > 0
                    ? Math.min(100, Math.max(0, ((a.startsAtMs - strip.range.start) / span) * 100))
                    : 0,
        }))
        .sort((a, b) => a.left - b.left);

    // Up to three label rows. Each pin takes the first row where its label
    // clears the previous one, so "Group dinner" and "Karaoke" three hours
    // apart stay readable instead of printing over each other — at phone
    // width too, where the strip is a third as wide. Past three, the last row
    // is shared; the cards below always list every activity in full.
    const lastInLane = [-Infinity, -Infinity, -Infinity];
    const pins = placed.map((p) => {
        const free = lastInLane.findIndex((last) => p.left - last >= PIN_LABEL_GAP_PCT);
        const lane = free === -1 ? lastInLane.length - 1 : free;
        lastInLane[lane] = p.left;
        return { ...p, lane };
    });

    const band =
        strip.window && span > 0
            ? {
                  left: Math.max(0, ((strip.window.start - strip.range.start) / span) * 100),
                  right: Math.max(0, ((strip.range.end - strip.window.end) / span) * 100),
              }
            : null;

    return (
        <section className="q-card p-5 sm:p-6" aria-labelledby="strip-heading">
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-5">
                <h2 id="strip-heading" className="q-card-title">
                    Everyone is here
                </h2>
                {strip.windowLabel ? (
                    <p className="q-caption tabular">
                        {strip.windowLabel} · {zoneLabel}
                    </p>
                ) : (
                    <p className="q-caption flex items-center gap-1.5">
                        <CircleAlert
                            size={15}
                            strokeWidth={1.75}
                            className="text-[var(--warning)]"
                            aria-hidden="true"
                        />
                        No window with everyone here
                    </p>
                )}
            </div>

            <div
                className="overflow-x-auto pb-1"
                tabIndex={0}
                role="group"
                aria-label="Presence timeline, scrollable horizontally"
            >
                <div className="min-w-[300px] sm:min-w-[620px]">
                    {/* Day headers, positioned from real zone offsets. */}
                    <div className="relative h-5 mb-3">
                        {/* A partial first day (the strip starts at the first
                            arrival) leaves its tick very close to the next one;
                            at phone width the two labels printed over each
                            other. Drop a label that would crowd the next. */}
                        {strip.days
                            .filter(
                                (d, i, all) =>
                                    i === all.length - 1 ||
                                    all[i + 1].fraction - d.fraction >= 0.12,
                            )
                            .map((d) => (
                                <span
                                    key={d.label}
                                    className="absolute text-[13px] text-[var(--text-muted)] tabular whitespace-nowrap"
                                    style={{
                                        left: `${d.fraction * 100}%`,
                                        // Centred on its tick, except at the edges,
                                        // where centring pushed half the label out of
                                        // the card ("ı 12").
                                        transform:
                                            d.fraction < 0.05
                                                ? "none"
                                                : d.fraction > 0.95
                                                  ? "translateX(-100%)"
                                                  : "translateX(-50%)",
                                    }}
                                >
                                    {d.label}
                                </span>
                            ))}
                    </div>

                    <div className="relative h-[124px]">
                        {band && (
                            <div
                                className="q-overlap-band"
                                style={{
                                    left: `${band.left}%`,
                                    right: `${band.right}%`,
                                    borderRadius: 6,
                                }}
                            />
                        )}

                        {pins.map((p) => (
                            <div
                                key={p.id}
                                className="absolute inset-y-0 flex flex-col items-center -translate-x-1/2"
                                style={{ left: `${p.left}%` }}
                            >
                                <span
                                    className={`whitespace-nowrap inline-flex items-center gap-1 ${
                                        p.lane === 2 ? "mt-16" : p.lane === 1 ? "mt-8" : ""
                                    } ${
                                        p.outside
                                            ? "q-tag q-tag-warning !text-[12px] !px-2.5 !py-1"
                                            : "bg-[var(--primary)] text-[var(--on-primary)] text-[12px] font-semibold px-2.5 py-1 rounded-md"
                                    }`}
                                >
                                    {p.outside && (
                                        <CircleAlert
                                            size={13}
                                            strokeWidth={2}
                                            aria-hidden="true"
                                        />
                                    )}
                                    {p.title}
                                    {p.outside && (
                                        <span className="q-sr-only">
                                            , outside the everyone-here window
                                            {p.reason ? ` — ${p.reason}` : ""}
                                        </span>
                                    )}
                                </span>
                                <span
                                    className={`w-px flex-1 ${
                                        p.outside
                                            ? "bg-[var(--warning)]"
                                            : "bg-[var(--primary)]"
                                    }`}
                                />
                                <span
                                    className={`w-2 h-2 rounded-full ${
                                        p.outside
                                            ? "bg-[var(--warning)]"
                                            : "bg-[var(--primary)]"
                                    }`}
                                />
                            </div>
                        ))}
                    </div>

                    <div className="relative h-px bg-[var(--border-strong)] mt-1" />
                </div>
            </div>

            {pins.length === 0 && (
                <p className="q-caption mt-4">
                    Activities with a date and time appear on this strip.
                </p>
            )}
        </section>
    );
}

/* --- ActivityCard -------------------------------------------------------- */

function ActivityCard({
    tripId,
    activity: a,
    viewerIsOrganizer,
    onEdit,
}: {
    tripId: string;
    activity: ActivityView;
    viewerIsOrganizer: boolean;
    onEdit: () => void;
}) {
    const Icon = ICONS[a.iconName] ?? Calendar;
    const warn = a.windowFit === "outside" || a.windowFit === "partial";
    const canEdit = a.proposedByMe || viewerIsOrganizer;

    return (
        <li className={`q-card p-5 flex flex-col ${a.status === "cancelled" ? "opacity-70" : ""}`}>
            <div className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-lg grid place-items-center shrink-0 bg-[var(--primary-tint)] text-[var(--primary)]">
                    <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
                </span>
                <h3 className="text-[16px] font-semibold min-w-0 flex-1 truncate">{a.title}</h3>
            </div>

            {/* Status carries a word, not just a tint (invariant 6). */}
            <div className="flex flex-wrap items-center gap-2 mt-3">
                <span
                    className={`q-tag !text-[12px] !px-2.5 !py-1 ${
                        a.status === "confirmed" ? "q-tag-parsed" : "q-tag-neutral"
                    }`}
                >
                    {a.status === "confirmed" && (
                        <Check size={13} strokeWidth={2} aria-hidden="true" />
                    )}
                    {a.status === "confirmed"
                        ? "Confirmed"
                        : a.status === "cancelled"
                          ? "Cancelled"
                          : "Proposed"}
                </span>
            </div>

            <ul className="flex flex-col gap-2.5 mt-4">
                <MetaRow icon={Clock}>
                    {a.when ? (
                        <span className="tabular">{a.when}</span>
                    ) : (
                        <span className="text-[var(--text-muted)]">No time set yet</span>
                    )}
                </MetaRow>

                {a.placeName && (
                    <MetaRow icon={MapPin}>
                        {a.placeName}
                        {mapsSearchUrl({
                            name: a.placeName,
                            placeId: a.placeId,
                            lat: a.placeLat,
                            lng: a.placeLng,
                        }) && (
                            <>
                                {" · "}
                                <a
                                    href={
                                        mapsSearchUrl({
                                            name: a.placeName,
                                            placeId: a.placeId,
                                            lat: a.placeLat,
                                            lng: a.placeLng,
                                        }) ?? undefined
                                    }
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="underline"
                                >
                                    Open in Maps
                                    <span className="q-sr-only"> ({a.placeName})</span>
                                </a>
                            </>
                        )}
                        {a.directions && (
                            <>
                                {" · "}
                                <a
                                    href={a.directions.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="underline inline-flex items-center gap-1"
                                >
                                    <Navigation size={12} strokeWidth={1.75} aria-hidden="true" />
                                    {a.directions.label}
                                    <span className="q-sr-only"> to {a.placeName}</span>
                                </a>
                            </>
                        )}
                    </MetaRow>
                )}

                {a.costLabel && (
                    <MetaRow icon={DollarSign}>
                        <span className="tabular">{a.costLabel}</span>
                        <span className="text-[var(--text-muted)]"> each, estimated</span>
                    </MetaRow>
                )}

                {a.expenseLabel && (
                    <MetaRow icon={Receipt}>
                        <Link
                            href={`/trips/${tripId}/expenses`}
                            className="tabular underline decoration-[var(--border-strong)] underline-offset-2 hover:decoration-[var(--primary)]"
                        >
                            {a.expenseLabel}
                        </Link>
                    </MetaRow>
                )}
            </ul>

            <p className="q-caption mt-3">
                Proposed by {a.proposedByMe ? "you" : a.proposedByName}
            </p>

            {/* The window warning — the reason this screen exists. Icon plus a
                sentence naming which edge it falls outside. */}
            {warn && (
                <p className="q-tag q-tag-warning mt-3 !text-[12px] !px-2.5 !py-1.5 self-start !items-start text-left !whitespace-normal">
                    <CircleAlert size={14} strokeWidth={2} className="shrink-0 mt-px" aria-hidden="true" />
                    <span>
                        {a.windowFit === "outside" ? "Outside" : "Partly outside"} everyone-here
                        window — {a.windowReason}
                    </span>
                </p>
            )}

            <div className="flex items-center gap-3 mt-5 flex-wrap">
                {a.going.length > 0 && (
                    <AvatarStack
                        people={a.going.slice(0, 5).map((g) => ({
                            name: g.displayName,
                            colorIndex: g.colorIndex,
                        }))}
                        size="sm"
                    />
                )}
                <span className="text-[13px] text-[var(--text-muted)] tabular">
                    {a.goingCount} going
                    {a.undecidedCount > 0 && (
                        <span className="block">{a.undecidedCount} undecided</span>
                    )}
                </span>
            </div>

            <div className="mt-5 pt-4 border-t border-[var(--border)] flex flex-wrap items-center gap-2">
                <RsvpControl tripId={tripId} activityId={a.id} myRsvp={a.myRsvp} />

                {canEdit && (
                    <button
                        type="button"
                        className="q-btn q-btn-quiet !py-2 !px-2.5 text-[13px]"
                        onClick={onEdit}
                    >
                        <Pencil size={15} strokeWidth={1.75} aria-hidden="true" />
                        <span className="q-sr-only">Edit {a.title}</span>
                    </button>
                )}

                {viewerIsOrganizer && (
                    <StatusControl tripId={tripId} activityId={a.id} status={a.status} />
                )}

                {canEdit && (
                    <DeleteActivityButton
                        tripId={tripId}
                        activityId={a.id}
                        title={a.title}
                    />
                )}
            </div>
        </li>
    );
}

function MetaRow({ icon: Icon, children }: { icon: LucideIcon; children: React.ReactNode }) {
    return (
        <li className="flex items-start gap-2.5 text-[13px]">
            <span className="text-[var(--text-muted)] shrink-0 mt-px">
                <Icon size={17} strokeWidth={1.75} aria-hidden="true" />
            </span>
            <span className="min-w-0">{children}</span>
        </li>
    );
}

/* --- ProposeActivityCard ------------------------------------------------- */

/** The dashed placeholder at the end of the board. */
function ProposeActivityCard({
    onClick,
    isFirst,
    filtered,
}: {
    onClick: () => void;
    isFirst: boolean;
    filtered: boolean;
}) {
    return (
        <li>
            <button
                type="button"
                onClick={onClick}
                className="q-dashed w-full h-full min-h-[180px] p-6 flex flex-col items-center justify-center gap-2 text-center hover:bg-[var(--sidebar)] transition-colors"
            >
                <Plus size={22} strokeWidth={1.75} aria-hidden="true" />
                <span className="text-[14px] font-medium">
                    {isFirst ? "Propose the first activity" : "Propose an activity"}
                </span>
                <span className="q-caption">
                    {isFirst
                        ? "Anything the group might do while everyone is in town."
                        : filtered
                          ? "Nothing matches this filter yet."
                          : "It gets checked against the everyone-here window."}
                </span>
            </button>
        </li>
    );
}
