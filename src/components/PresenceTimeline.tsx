/**
 * The presence timeline — the signature component.
 *
 * Ported from the `#timeline-body` block in mockups/overview.html. The comp's
 * `overlap.present` percentages are computed here by `buildTimeline` from real
 * instants against the rendered day axis.
 *
 * Invariant 2: every time is rendered in the trip's destination zone, which
 * the caller passes explicitly — this is one shared axis, so a per-reader zone
 * would make two members disagree about when the group is together.
 *
 * Invariant 6: the band is not the only thing saying how long the window is.
 * The chip states the duration as text, the caption below names who gates each
 * end, and an incomplete bar carries a label rather than just a lighter fill.
 */

import Link from "next/link";
import { CircleAlert } from "lucide-react";
import { Avatar, memberTone } from "@/components/Avatar";
import type { TimelineModel } from "@/lib/journeys";

/** Width of the pinned member-name column; the comp's 84px. */
const NAME_COL = "84px";

/** An activity placed on the axis. Times are preformatted server-side. */
export interface TimelinePlan {
    id: string;
    title: string;
    /** "Sat 7:00pm", in the destination zone. */
    when: string;
    pct: number;
    href: string;
}

export function PresenceTimeline({
    model,
    timezoneLabel,
    plans = [],
    unplacedPlans = 0,
    plansHref: plansLink,
    nowPct = null,
    action,
}: {
    /** Activities with no time (or outside the axis), counted so the legend
        accounts for every activity the nav badge counts. */
    unplacedPlans?: number;
    /** Where the unplaced count links. */
    plansHref?: string;
    model: TimelineModel;
    timezoneLabel: string;
    /** Scheduled activities, drawn as a row of markers under the people. */
    plans?: TimelinePlan[];
    /** Where now falls on the axis, while the trip is happening. */
    nowPct?: number | null;
    /** A link in the card header, e.g. to the journeys table. */
    action?: React.ReactNode;
}) {
    const { days, rulePcts, bars, band, gatingText, excluded } = model;
    const placed = placePlans(plans);
    const plansHref = plansLink ?? plans[0]?.href ?? null;

    return (
        <section className="q-card p-5 sm:p-6 min-w-0" aria-labelledby="timeline-heading">
            <div className="flex flex-wrap items-start justify-between gap-4 mb-2">
                <div>
                    <h2 id="timeline-heading" className="q-card-title">
                        Who&apos;s here when
                    </h2>
                    <p className="q-caption mt-1">All times in {timezoneLabel}</p>
                </div>
                {action}
            </div>

            <div
                className="overflow-x-auto pb-1"
                tabIndex={0}
                role="group"
                aria-label="Presence timeline, scrollable horizontally"
            >
                <div className="min-w-[300px] sm:min-w-[540px] pr-1">
                    {/* Window chip: the duration is text, not a color cue. */}
                    <div className="relative h-9">
                        {band ? (
                            <span
                                className="absolute top-0 -translate-x-1/2 whitespace-nowrap
                                           bg-[var(--primary)] text-[var(--on-primary)] text-[13px] font-semibold
                                           px-3 py-1.5 rounded-md tabular"
                                style={{
                                    left: `calc(${NAME_COL} + (100% - ${NAME_COL}) * ${band.midPct / 100})`,
                                }}
                            >
                                {band.label}
                            </span>
                        ) : (
                            <span
                                className="absolute top-0 flex items-center gap-1.5 whitespace-nowrap
                                           text-[13px] font-semibold text-[var(--warning)]"
                                style={{ left: NAME_COL }}
                            >
                                <CircleAlert size={15} strokeWidth={1.75} aria-hidden="true" />
                                No window with everyone here
                            </span>
                        )}
                    </div>

                    {/* Day headers, one column per local day. */}
                    <div className="grid items-end" style={{ gridTemplateColumns: `${NAME_COL} 1fr` }}>
                        <span />
                        <div
                            className="grid"
                            style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}
                        >
                            {days.map((d) => (
                                <span
                                    key={d}
                                    className="text-[13px] text-[var(--text-muted)] text-center pb-2 tabular"
                                >
                                    {d}
                                </span>
                            ))}
                        </div>
                    </div>

                    <div className="relative mt-2">
                        {/* Overlap band, behind the bars, spanning the row stack. */}
                        {band && (
                            <div
                                className="absolute inset-y-0"
                                style={{ left: NAME_COL, right: 0 }}
                                aria-hidden="true"
                            >
                                <div
                                    className="q-overlap-band"
                                    style={{
                                        left: `${band.startPct}%`,
                                        width: `${Math.max(0, band.endPct - band.startPct)}%`,
                                    }}
                                />
                            </div>
                        )}

                        {/* Day boundary rules. */}
                        <div
                            className="absolute inset-y-0"
                            style={{ left: NAME_COL, right: 0 }}
                            aria-hidden="true"
                        >
                            {rulePcts.map((p) => (
                                <div key={p} className="q-day-rule" style={{ left: `${p}%` }} />
                            ))}
                        </div>

                        {/* Now, while the trip is happening: one accent hairline
                            across every row, labelled in words below. */}
                        {nowPct !== null && (
                            <div
                                className="absolute inset-y-0 z-20 pointer-events-none"
                                style={{ left: NAME_COL, right: 0 }}
                                aria-hidden="true"
                            >
                                <div className="q-now-line" style={{ left: `${nowPct}%` }} />
                            </div>
                        )}

                        {bars.map((bar) => (
                            <div
                                key={bar.membershipId}
                                className="grid items-center h-[46px] relative"
                                style={{ gridTemplateColumns: `${NAME_COL} 1fr` }}
                            >
                                <div className="flex items-center gap-2.5 min-w-0 pr-2 bg-[var(--surface)] z-10">
                                    <Avatar
                                        name={bar.displayName}
                                        colorIndex={bar.colorIndex}
                                        size="sm"
                                        decorative
                                    />
                                    <span className="text-[13px] font-medium truncate">
                                        {firstName(bar.displayName)}
                                    </span>
                                </div>

                                <div className="relative h-full">
                                    <div
                                        className="q-timeline-bar"
                                        style={{
                                            // The person's own colour, the same as
                                            // their avatar; the name beside it carries
                                            // who it is (invariant 6).
                                            ["--bar" as string]: memberTone(bar.colorIndex),
                                            left: `${bar.startPct}%`,
                                            width: `${Math.max(1, bar.endPct - bar.startPct)}%`,
                                            // An open-ended bar is drawn hollow so it never
                                            // reads as a confirmed stay. The label says so too.
                                            ...(bar.complete
                                                ? {}
                                                : {
                                                      background:
                                                          "repeating-linear-gradient(45deg, var(--bar) 0 6px, transparent 6px 12px)",
                                                      opacity: 0.55,
                                                  }),
                                        }}
                                        role="img"
                                        aria-label={bar.label}
                                    />
                                </div>
                            </div>
                        ))}

                        {placed.length > 0 && (
                            <div
                                className="grid items-center h-[48px] relative border-t border-dashed border-[var(--border)]"
                                style={{ gridTemplateColumns: `${NAME_COL} 1fr` }}
                                aria-hidden="true"
                            >
                                <span className="q-caption font-medium bg-[var(--surface)] z-10 pr-2">
                                    Plans
                                </span>
                                <div className="relative h-full">
                                    {placed.map((p) => (
                                        <span
                                            key={p.id}
                                            className="q-plan-marker tabular"
                                            style={{
                                                left: `${p.pct}%`,
                                                top: `calc(50% + ${p.lift}px)`,
                                            }}
                                        >
                                            {p.n}
                                        </span>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                    {nowPct !== null && (
                        <div
                            className="grid"
                            style={{ gridTemplateColumns: `${NAME_COL} 1fr` }}
                            aria-hidden="true"
                        >
                            <span />
                            <div className="relative h-6">
                                <span
                                    className="absolute top-1 -translate-x-1/2 text-[12px] font-semibold text-[var(--primary)] whitespace-nowrap"
                                    style={{ left: `${nowPct}%` }}
                                >
                                    Now
                                </span>
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {/* The plans, named: the markers above are numbered, and this list
                is what a touch or keyboard reader actually uses. */}
            {(placed.length > 0 || unplacedPlans > 0) && (
                <ol className="q-plan-legend" aria-label="Scheduled activities">
                    {placed.map((p) => (
                        <li key={p.id}>
                            <Link href={p.href} className="q-plan-legend-item">
                                <span className="q-plan-marker q-plan-marker-static tabular" aria-hidden="true">
                                    {p.n}
                                </span>
                                <span className="font-medium">{p.title}</span>
                                <span className="text-[var(--text-muted)] tabular">{p.when}</span>
                            </Link>
                        </li>
                    ))}
                    {unplacedPlans > 0 && plansHref && (
                        <li>
                            <Link href={plansHref} className="q-plan-legend-item text-[var(--text-muted)]">
                                <span className="tabular">
                                    +{unplacedPlans} {unplacedPlans === 1 ? "activity" : "activities"} with
                                    no time set
                                </span>
                            </Link>
                        </li>
                    )}
                </ol>
            )}

            {gatingText && <p className="q-caption mt-5 tabular">{gatingText}</p>}

            {excluded.length > 0 && (
                <p className="q-caption mt-2 flex items-start gap-1.5">
                    <CircleAlert
                        size={15}
                        strokeWidth={1.75}
                        className="text-[var(--warning)] shrink-0 mt-0.5"
                        aria-hidden="true"
                    />
                    <span>
                        {joinNames(excluded.map((e) => firstName(e.displayName)))}{" "}
                        {excluded.length === 1 ? "is" : "are"} not counted in the window —
                        one leg of the journey is still missing.
                    </span>
                </p>
            )}
        </section>
    );
}

function firstName(displayName: string) {
    return displayName.trim().split(/\s+/)[0] || displayName;
}

/** ["Ana"] -> "Ana"; ["Ana","Bo"] -> "Ana and Bo"; more -> "Ana, Bo and Cy". */
function joinNames(names: string[]) {
    if (names.length <= 1) return names[0] ?? "";
    if (names.length === 2) return `${names[0]} and ${names[1]}`;
    return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/**
 * Number the plans in time order and nudge markers that would sit on top of
 * each other (within ~3% of the axis) up and down, so four plans always read
 * as four markers.
 */
function placePlans(plans: TimelinePlan[]) {
    const sorted = [...plans].sort((a, b) => a.pct - b.pct);
    let clusterStart = -Infinity;
    let inCluster = 0;
    return sorted.map((p, i) => {
        if (p.pct - clusterStart < 3) inCluster += 1;
        else {
            clusterStart = p.pct;
            inCluster = 0;
        }
        const lift = inCluster === 0 ? 0 : inCluster % 2 === 1 ? -11 : 11;
        return { ...p, n: i + 1, lift };
    });
}
