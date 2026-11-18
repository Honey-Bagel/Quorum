"use client";

/**
 * Total burden per person — the stacked bar from mockups/balance.html.
 *
 * "Existing tools split the bill evenly and call it fair. This one knows what
 * it actually cost each person to be there." This chart is that sentence drawn.
 *
 * Client, not server, for one reason: the rebalance dial rewrites every bar on
 * every drag frame, and a round trip per frame would make the slider feel
 * broken. The figures still come from the solvers — `previewRebalance` and
 * `computeBurden` are pure modules with no `@/db` import, so they run here
 * against the membership-keyed inputs the page handed down. Nothing on this
 * screen divides money outside `splitCents`.
 *
 * Invariant 6, which this component is mostly about: a stacked bar is the
 * purest case of state carried by colour, so every segment's figure is printed
 * as text beside it — in the row on a phone, in the bar's `aria-label` and the
 * legend on a desktop — and the whole chart has a screen-reader summary. A
 * reader who sees no colour at all still gets every number.
 */

import { useMemo } from "react";
import { Avatar } from "@/components/Avatar";
import { money } from "@/lib/format";
import { buildBurdenChart, type BalancePerson, type BurdenChartModel } from "@/lib/balance";
import { previewRebalance } from "@/lib/rebalance";
import type { ExpenseInput, MemberCostInput } from "@/lib/burden";

/** Leave room on the right for the total figure column, as the comp does. */
const CHART_MAX_PCT = 97;

export type BurdenView = "current" | "rebalanced";

export function BurdenChart({
    current,
    rebalanced,
    view,
    onViewChange,
    canRebalance,
    currency,
}: {
    current: BurdenChartModel;
    /** The same chart at the dial's position. Null when there is nothing to shift. */
    rebalanced: BurdenChartModel | null;
    view: BurdenView;
    onViewChange: (view: BurdenView) => void;
    canRebalance: boolean;
    /** The trip's currency — every figure here is in its minor units. */
    currency: string;
}) {
    const showing = view === "rebalanced" && rebalanced ? rebalanced : current;

    return (
        <section className="q-card p-5 sm:p-6 mb-6" aria-labelledby="burden-heading">
            <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <h2 id="burden-heading" className="q-card-title">
                        Total burden per person
                    </h2>

                    {/* Each segment carries a label, so colour is never the sole carrier. */}
                    <ul
                        className="flex flex-wrap items-center gap-5 mt-3"
                        aria-label="Chart legend"
                    >
                        <LegendItem tone="var(--burden-travel)" label="Travel" />
                        <LegendItem tone="var(--burden-lodging)" label="Lodging" />
                        <LegendItem tone="var(--burden-shared)" label="Shared" />
                    </ul>
                </div>

                {canRebalance && (
                    <div className="q-segmented" role="group" aria-label="Burden view">
                        <button
                            type="button"
                            className="q-segmented-btn"
                            aria-pressed={view === "current"}
                            onClick={() => onViewChange("current")}
                        >
                            Current
                        </button>
                        <button
                            type="button"
                            className="q-segmented-btn"
                            aria-pressed={view === "rebalanced"}
                            onClick={() => onViewChange("rebalanced")}
                        >
                            Rebalanced
                        </button>
                    </div>
                )}
            </div>

            {showing.hasAnyCost ? (
                <>
                    {/* Desktop / tablet */}
                    <div className="mt-6 hidden sm:block">
                        <ChartRows model={showing} currency={currency} />
                    </div>

                    {/* Phone: stacked cards, figure right-aligned */}
                    <ul className="mt-5 sm:hidden space-y-4">
                        {showing.rows.map((row) => (
                            <PhoneCard key={row.person.membershipId} row={row} currency={currency} />
                        ))}
                    </ul>

                    <p className="q-sr-only">{chartSummary(showing, view, currency)}</p>
                </>
            ) : (
                <p className="q-caption mt-5">
                    Nobody has entered a cost yet. Flight costs go on Journeys, where
                    people are staying on Lodging, and anything the group paid together
                    on Expenses.
                </p>
            )}
        </section>
    );
}

function LegendItem({ tone, label }: { tone: string; label: string }) {
    return (
        <li className="flex items-center gap-2 text-[13px]">
            <span className="q-legend-dot" style={{ background: tone }} aria-hidden="true" />
            {label}
        </li>
    );
}

/**
 * The desktop rows, with the average line laid across them.
 *
 * The line's position is a `calc()` across the bar column only — the comp
 * derives it from the 150px name column and the 78px figure column, and the
 * same arithmetic is reproduced here so the dashed line lands on the same
 * scale as the bars rather than on the card's full width.
 */
function ChartRows({ model, currency }: { model: BurdenChartModel; currency: string }) {
    const avgPct = model.averageFraction * CHART_MAX_PCT;
    const avgLeft = `calc(150px + 1rem + (100% - 150px - 1rem - 78px - 1rem) * ${avgPct / 100})`;

    return (
        <div className="relative">
            {/* The label is text, not a colour cue. */}
            <p
                className="q-caption text-[12px] absolute -top-1 -translate-x-1/2 whitespace-nowrap bg-[var(--surface)] px-2 z-10 tabular"
                style={{ left: avgLeft }}
            >
                Average {money(model.averageCents, { currency })}
            </p>

            <div className="relative pt-6">
                <div className="q-average-line" style={{ left: avgLeft }} aria-hidden="true" />

                {model.rows.map((row) => (
                    <ChartRow key={row.person.membershipId} row={row} currency={currency} />
                ))}
            </div>
        </div>
    );
}

function ChartRow({
    row,
    currency,
}: {
    row: BurdenChartModel["rows"][number];
    currency: string;
}) {
    const { person } = row;

    return (
        <div className="grid grid-cols-[150px_1fr_78px] items-center gap-4 py-2.5">
            <div className="flex items-center gap-3 min-w-0">
                <Avatar
                    name={person.displayName}
                    colorIndex={person.colorIndex}
                    size="md"
                    decorative
                />
                <span className="min-w-0">
                    <span className="text-[14px] font-medium truncate block">
                        {person.firstName}
                        {person.isViewer && (
                            <span className="text-[var(--text-muted)] font-normal"> (you)</span>
                        )}
                    </span>
                    {row.sharedCents === 0 && row.totalCents > 0 && (
                        <span className="q-caption text-[12px] block">
                            travel + lodging only
                        </span>
                    )}
                </span>
            </div>

            {/* The bar is an image with the full breakdown as its label, so the
                proportions are never information only a sighted reader gets. */}
            <div
                className="q-burden-track"
                style={{ width: `${row.barFraction * CHART_MAX_PCT}%` }}
                role="img"
                aria-label={rowLabel(row, currency)}
            >
                <Segment className="q-burden-travel" fraction={row.travelFraction} />
                <Segment className="q-burden-lodging" fraction={row.lodgingFraction} />
                <Segment className="q-burden-shared" fraction={row.sharedFraction} />
            </div>

            <span className="text-[15px] font-semibold tabular text-right">
                {money(row.totalCents, { currency })}
            </span>
        </div>
    );
}

function PhoneCard({
    row,
    currency,
}: {
    row: BurdenChartModel["rows"][number];
    currency: string;
}) {
    const { person } = row;

    return (
        <li>
            <div className="flex items-center justify-between gap-3 mb-2">
                <span className="flex items-center gap-2.5 min-w-0">
                    <Avatar
                        name={person.displayName}
                        colorIndex={person.colorIndex}
                        size="sm"
                        decorative
                    />
                    <span className="text-[14px] font-medium truncate">
                        {person.firstName}
                        {person.isViewer && (
                            <span className="text-[var(--text-muted)] font-normal"> (you)</span>
                        )}
                    </span>
                </span>
                <span className="text-[15px] font-semibold tabular">
                    {money(row.totalCents, { currency })}
                </span>
            </div>

            <div
                className="q-burden-track"
                style={{ width: `${row.barFraction * 100}%` }}
                aria-hidden="true"
            >
                <Segment className="q-burden-travel" fraction={row.travelFraction} />
                <Segment className="q-burden-lodging" fraction={row.lodgingFraction} />
                <Segment className="q-burden-shared" fraction={row.sharedFraction} />
            </div>

            {/* The breakdown in words: on a phone this is the primary carrier,
                not a fallback for the bar. */}
            <p className="q-caption mt-1.5 tabular">
                Travel {money(row.travelCents, { currency })} · Lodging{" "}
                {money(row.lodgingCents, { currency })} · Shared{" "}
                {money(row.sharedCents, { currency })}
            </p>
        </li>
    );
}

function Segment({ className, fraction }: { className: string; fraction: number }) {
    if (fraction <= 0) return null;
    return <div className={`q-burden-seg ${className}`} style={{ width: `${fraction * 100}%` }} />;
}

function rowLabel(row: BurdenChartModel["rows"][number], currency: string) {
    return (
        `${row.person.displayName}: travel ${money(row.travelCents, { currency })}, ` +
        `lodging ${money(row.lodgingCents, { currency })}, ` +
        `shared ${money(row.sharedCents, { currency })}, ` +
        `total ${money(row.totalCents, { currency })}`
    );
}

function chartSummary(model: BurdenChartModel, view: BurdenView, currency: string) {
    if (model.rows.length === 0) return "No costs entered yet.";

    const prefix = view === "rebalanced" ? "Rebalanced burden" : "Burden";

    if (model.rows.length === 1) {
        const only = model.rows[0];
        return `${prefix}: ${only.person.displayName}, ${money(only.totalCents, { currency })}.`;
    }

    return (
        `${prefix} ranges from ${money(model.rows[0].totalCents, { currency })} ` +
        `(${model.highest?.displayName}) down to ` +
        `${money(model.rows[model.rows.length - 1].totalCents, { currency })} ` +
        `(${model.lowest?.displayName}). Average ${money(model.averageCents, { currency })}, ` +
        `spread ${money(model.spreadCents, { currency })}.`
    );
}

/* --- The live preview hook ----------------------------------------------- */

/**
 * Recompute the chart at a dial position, in the browser.
 *
 * Memoized on the dial alone: `memberInputs` and `expenses` are the page's
 * props and do not change between renders, so the solver runs once per
 * distinct slider position rather than once per render.
 */
export function useRebalancedChart({
    memberInputs,
    expenses,
    people,
    amount,
    enabled,
}: {
    memberInputs: MemberCostInput[];
    expenses: ExpenseInput[];
    people: Map<string, BalancePerson>;
    amount: number;
    enabled: boolean;
}) {
    return useMemo(() => {
        if (!enabled) return null;
        const preview = previewRebalance(memberInputs, expenses, amount);
        return { preview, chart: buildBurdenChart(preview.result, people) };
    }, [memberInputs, expenses, people, amount, enabled]);
}
