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

import { CircleAlert } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import type { TimelineModel } from "@/lib/journeys";

/** Width of the pinned member-name column; the comp's 84px. */
const NAME_COL = "84px";

export function PresenceTimeline({
    model,
    timezoneLabel,
}: {
    model: TimelineModel;
    timezoneLabel: string;
}) {
    const { days, rulePcts, bars, band, gatingText, excluded } = model;

    return (
        <section className="q-card p-5 sm:p-6 min-w-0" aria-labelledby="timeline-heading">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-2">
                <div>
                    <h2 id="timeline-heading" className="q-card-title">
                        Who&apos;s here when
                    </h2>
                    <p className="q-caption mt-1">All times in {timezoneLabel}</p>
                </div>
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
                                            left: `${bar.startPct}%`,
                                            width: `${Math.max(1, bar.endPct - bar.startPct)}%`,
                                            // An open-ended bar is drawn hollow so it never
                                            // reads as a confirmed stay. The label says so too.
                                            ...(bar.complete
                                                ? {}
                                                : {
                                                      background:
                                                          "repeating-linear-gradient(45deg, var(--primary) 0 6px, transparent 6px 12px)",
                                                      opacity: 0.55,
                                                  }),
                                        }}
                                        role="img"
                                        aria-label={bar.label}
                                    />
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </div>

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
