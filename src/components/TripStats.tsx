/**
 * The overview stat row — four cards, ported from `<TripStats />` in
 * mockups/overview.html.
 *
 * Every figure here is computed from real data or says plainly that it is not
 * available yet. The comp shows illustrative numbers for all four; two of them
 * (pledge threshold, shared expenses) belong to later weeks, and the cards
 * report what is true today rather than borrowing the comp's placeholders.
 *
 * Invariant 6: no card carries its state in colour alone — the quorum card
 * pairs its tint with an icon and a count, and every "not yet" state is a
 * sentence, not a greyed-out number.
 *
 * Invariant 2: instants arrive pre-formatted from the server in the trip's
 * destination zone. No zone logic lives in this component.
 */

import Link from "next/link";
import { ArrowRight, CalendarCheck, Check, CircleAlert, Tag, Users, type LucideIcon } from "lucide-react";
import { duration, money } from "@/lib/format";
import type { CostModel } from "@/lib/overview";
import type { TimelineModel } from "@/lib/journeys";
import type { PublicQuorumView } from "@/lib/quorum";
import { QuorumCard } from "@/components/QuorumCard";

export interface DeadlineView {
    /** "12 Sep" */
    short: string;
    /**
     * Where the deadline stands, computed server-side by `deadlineStatus` —
     * the clock is read in a data function, never during render
     * (`react-hooks/purity`).
     */
    state: "upcoming" | "today" | "passed";
    /** Days left when upcoming, days elapsed when passed, 0 today. */
    days: number;
    /** Whether quorum was met. Decides what a passed deadline says. */
    quorumMet: boolean;
}

export function TripStats({
    tripId,
    timeline,
    quorum,
    shortfallIsAttributable,
    cost,
    deadline,
    windowRange,
    memberCount,
    currency = "USD",
    cards = ["window", "quorum", "spread", "deadline"],
}: {
    /**
     * Which cards to show, in order. The stage-aware overview shows the ones
     * that matter for where the trip is, not all four at every stage.
     */
    cards?: ("window" | "quorum" | "spread" | "deadline")[];
    tripId: string;
    timeline: TimelineModel | null;
    /** Already redacted server-side by `publicQuorumView` (design doc § 4). */
    quorum: PublicQuorumView;
    shortfallIsAttributable: boolean;
    cost: CostModel;
    deadline: DeadlineView | null;
    /** "Fri 2:00pm — Sun 11:00am", pre-formatted in the destination zone. */
    windowRange: string | null;
    memberCount: number;
    /** The trip's currency, for the cost-spread figure. */
    currency?: string;
}) {
    return (
        <section
            aria-label="Trip status"
            className={`grid gap-4 grid-cols-1 sm:grid-cols-2 ${
                cards.length >= 4 ? "xl:grid-cols-4" : cards.length === 3 ? "lg:grid-cols-3" : ""
            }`}
        >
            {cards.map((card) =>
                card === "window" ? (
                    <EveryoneHereCard
                        key={card}
                        tripId={tripId}
                        timeline={timeline}
                        windowRange={windowRange}
                        memberCount={memberCount}
                    />
                ) : card === "quorum" ? (
                    <QuorumCard
                        key={card}
                        tripId={tripId}
                        quorum={quorum}
                        rosterSize={memberCount}
                        shortfallIsAttributable={shortfallIsAttributable}
                    />
                ) : card === "spread" ? (
                    <CostSpreadCard key={card} tripId={tripId} cost={cost} currency={currency} />
                ) : (
                    <DeadlineCard key={card} tripId={tripId} deadline={deadline} />
                ),
            )}
        </section>
    );
}

/* --- Card chrome --------------------------------------------------------- */

/**
 * One stat card. The four sit in a row that stretches to its tallest member
 * (the Quorum card, which carries the pledge action), so every card ends in a
 * footer pinned to the bottom: the cards share one anatomy — figure, caption,
 * divider, action — instead of three of them trailing empty space.
 */
function StatCard({
    label,
    icon: Icon,
    footer,
    children,
}: {
    label: string;
    icon: LucideIcon;
    footer?: { href: string; label: string };
    children: React.ReactNode;
}) {
    return (
        <div className="q-card p-5 flex flex-col">
            <div className="flex items-start justify-between gap-3">
                <p className="q-stat-label">{label}</p>
                <span className="text-[var(--text-muted)] shrink-0">
                    <Icon size={22} strokeWidth={1.75} aria-hidden="true" />
                </span>
            </div>
            {children}
            {footer && (
                <div className="mt-auto pt-4">
                    <Link
                        href={footer.href}
                        className="flex items-center justify-between gap-2 pt-4 border-t border-[var(--border)] text-[13px] font-medium text-[var(--primary)] hover:text-[var(--primary-hover)] group"
                    >
                        {footer.label}
                        <ArrowRight
                            size={15}
                            strokeWidth={1.75}
                            className="shrink-0 transition-transform group-hover:translate-x-0.5"
                            aria-hidden="true"
                        />
                    </Link>
                </div>
            )}
        </div>
    );
}

/** The muted figure used wherever a number genuinely is not known yet. */
function PendingFigure({ children }: { children: React.ReactNode }) {
    return (
        <p className="q-stat-figure mt-2.5 text-[var(--text-muted)]" aria-hidden="true">
            {children}
        </p>
    );
}

/* --- Everyone here ------------------------------------------------------- */

function EveryoneHereCard({
    tripId,
    timeline,
    windowRange,
    memberCount,
}: {
    tripId: string;
    timeline: TimelineModel | null;
    windowRange: string | null;
    memberCount: number;
}) {
    const window = timeline?.overlap.window ?? null;

    return (
        <StatCard
            label="Everyone here"
            icon={Users}
            footer={{ href: `/trips/${tripId}/journeys`, label: "Who arrives when" }}
        >
            {window ? (
                <>
                    <p className="q-stat-figure mt-2.5">{duration(window.hours)}</p>
                    {windowRange && <p className="q-caption mt-1.5 tabular">{windowRange}</p>}
                </>
            ) : timeline ? (
                <>
                    <PendingFigure>—</PendingFigure>
                    <p className="q-caption mt-1.5 flex items-start gap-1.5">
                        <CircleAlert
                            size={15}
                            strokeWidth={1.75}
                            className="text-[var(--warning)] shrink-0 mt-px"
                            aria-hidden="true"
                        />
                        <span>No window with everyone here</span>
                    </p>
                </>
            ) : (
                <>
                    <PendingFigure>—</PendingFigure>
                    <p className="q-caption mt-1.5">
                        {memberCount === 1
                            ? "Add your journey to start the window"
                            : "No journeys entered yet"}
                    </p>
                </>
            )}
        </StatCard>
    );
}

/* --- Quorum -------------------------------------------------------------- */

// The quorum card moved to its own file in week 8. It owns interactive state
// (the pledge dialog) and receives the solved, redacted quorum view, which is
// more than a card in this row's shared chrome wanted to carry.

/* --- Cost spread --------------------------------------------------------- */

/**
 * The headline disparity: the gap between what the trip costs the person it
 * costs most and the person it costs least. This is the product's whole claim,
 * so it says explicitly when the figure is still partial rather than letting an
 * incomplete spread pass as the real one.
 */
function CostSpreadCard({
    tripId,
    cost,
    currency,
}: {
    tripId: string;
    cost: CostModel;
    currency: string;
}) {
    const incomplete = cost.incompleteNames.length > 0;

    return (
        <StatCard
            label="Cost spread"
            icon={Tag}
            footer={{ href: `/trips/${tripId}/balance`, label: "What each person carries" }}
        >
            {cost.hasAnyCost ? (
                <>
                    <p className="q-stat-figure mt-2.5 tabular">
                        {money(cost.spreadCents, { compact: true, currency })}
                    </p>
                    {incomplete ? (
                        <p className="q-caption mt-1.5 flex items-start gap-1.5">
                            <CircleAlert
                                size={15}
                                strokeWidth={1.75}
                                className="text-[var(--warning)] shrink-0 mt-px"
                                aria-hidden="true"
                            />
                            <span>
                                Partial — {cost.incompleteNames.length}{" "}
                                {cost.incompleteNames.length === 1 ? "person has" : "people have"}{" "}
                                costs missing
                            </span>
                        </p>
                    ) : (
                        cost.highestName &&
                        cost.lowestName &&
                        cost.highestName !== cost.lowestName && (
                            <p className="q-caption mt-1.5">
                                {firstName(cost.highestName)} highest,{" "}
                                {firstName(cost.lowestName)} lowest
                            </p>
                        )
                    )}
                </>
            ) : (
                <>
                    <PendingFigure>—</PendingFigure>
                    <p className="q-caption mt-1.5">No costs entered yet</p>
                </>
            )}
        </StatCard>
    );
}

/* --- Decide by ----------------------------------------------------------- */

/**
 * The decision deadline, and — new in week 8 — what happened at it.
 *
 * Before week 8 this counted down and then said "Today" forever, because
 * `daysUntil` floors at zero. A deadline that never resolves is not a deadline,
 * and the countdown was the half of week 8's milestone that existed without
 * the half that gives it meaning. Now a passed deadline states the outcome:
 * quorum was met by then, or it was not.
 *
 * Invariant 6: the passed-and-unmet state carries an icon and a sentence, not
 * a red number.
 */
function DeadlineCard({ tripId, deadline }: { tripId: string; deadline: DeadlineView | null }) {
    return (
        <StatCard
            label="Decide by"
            icon={CalendarCheck}
            footer={{ href: `/trips/${tripId}/settings`, label: "Deadline settings" }}
        >
            {deadline ? (
                <>
                    <p className="q-stat-figure mt-2.5 tabular">{deadline.short}</p>
                    {deadline.state === "passed" ? (
                        deadline.quorumMet ? (
                            <p className="q-caption mt-1.5 flex items-start gap-1.5">
                                <Check
                                    size={15}
                                    strokeWidth={2}
                                    className="text-[var(--success)] shrink-0 mt-px"
                                    aria-hidden="true"
                                />
                                <span>Passed — quorum was met</span>
                            </p>
                        ) : (
                            <p className="q-caption mt-1.5 flex items-start gap-1.5">
                                <CircleAlert
                                    size={15}
                                    strokeWidth={1.75}
                                    className="text-[var(--warning)] shrink-0 mt-px"
                                    aria-hidden="true"
                                />
                                <span>Passed without quorum</span>
                            </p>
                        )
                    ) : (
                        <p className="q-caption mt-1.5 tabular">
                            {deadline.state === "today"
                                ? "Today"
                                : `${deadline.days} ${deadline.days === 1 ? "day" : "days"} left`}
                        </p>
                    )}
                </>
            ) : (
                <>
                    <PendingFigure>—</PendingFigure>
                    <p className="q-caption mt-1.5">No deadline set</p>
                </>
            )}
        </StatCard>
    );
}

function firstName(displayName: string) {
    return displayName.trim().split(/\s+/)[0] || displayName;
}
