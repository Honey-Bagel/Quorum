"use client";

/**
 * The landing page's hero: the example trip as an arrivals board.
 *
 * Six rows ranked by landing time, closing on what Quorum computes from them —
 * the full-group window and the spread between the most and least the trip
 * cost anyone. One control changes one real fact (Maya's return flight), and
 * both totals move because of it.
 *
 * Both versions of the trip are computed on the server by the real solvers and
 * passed in; this component only chooses which to show. With JavaScript off it
 * renders the rebooked version, which is the one the rest of the page uses.
 *
 * Invariant 6: the warning carries an icon and text, every cost its figure,
 * and the row markers ("lands last") are words, not colours.
 */

import { useState } from "react";
import { CircleAlert } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { useExampleVariant } from "./ExampleVariant";
import type { ExampleBoardRow, ExampleVariant } from "@/lib/example-trip";

export interface BoardVersion {
    /** Formatted on the server, so money keeps one formatter (`money`). */
    rows: (ExampleBoardRow & { totalCostLabel: string })[];
    windowLabel: string;
    windowRange: string;
    windowHours: number;
    gatingText: string;
    spread: string;
    /** The real timeline band, as percentages of the trip span. */
    band: { startPct: number; endPct: number; days: string[] };
    highest: string;
    lowest: string;
}

export function ArrivalsBoard({
    versions,
    leaveLabels,
}: {
    versions: Record<ExampleVariant, BoardVersion>;
    /** Maya's return flight in each version, e.g. "Sun 7:00pm". */
    leaveLabels: Record<ExampleVariant, string>;
}) {
    const { variant, setVariant } = useExampleVariant();
    // Values only flip once the reader has changed something; on first paint
    // the rows settle instead.
    const [touched, setTouched] = useState(false);

    const v = versions[variant];
    const before = versions.original;
    const flip = (value: string) =>
        touched ? (
            <span key={value} className="q-flip">
                {value}
            </span>
        ) : (
            value
        );

    const choose = (next: ExampleVariant) => {
        setVariant(next);
        setTouched(true);
    };

    return (
        <section className="q-card overflow-hidden flex flex-col" aria-labelledby="board-heading">
            <div className="order-1 flex flex-wrap items-start justify-between gap-4 px-5 pt-5 sm:px-6">
                <div>
                    <h2 id="board-heading" className="q-card-title">
                        Kumoricon 2026, Portland
                    </h2>
                    <p className="q-caption mt-1">Example trip · times in Portland</p>
                </div>

                <div className="flex flex-col items-start gap-1.5">
                    <span className="text-[12px] font-medium text-[var(--text-muted)]" id="maya-flight">
                        Maya&apos;s flight home
                    </span>
                    <div className="q-segmented" role="group" aria-labelledby="maya-flight">
                        {(["original", "rebooked"] as const).map((key) => (
                            <button
                                key={key}
                                type="button"
                                className="q-segmented-btn tabular"
                                aria-pressed={variant === key}
                                onClick={() => choose(key)}
                            >
                                {leaveLabels[key]}
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            <table className="order-3 sm:order-2 w-full mt-4 text-[14px]">
                <caption className="q-sr-only">
                    Who lands when, and what the trip costs each person, in landing order
                </caption>
                <thead>
                    <tr className="border-b border-[var(--border)]">
                        <th scope="col" className="q-th py-2.5 pl-5 sm:pl-6 pr-3">
                            Who
                        </th>
                        <th scope="col" className="q-th py-2.5 px-3 hidden sm:table-cell">
                            Lands
                        </th>
                        <th scope="col" className="q-th py-2.5 px-3 hidden sm:table-cell">
                            Leaves
                        </th>
                        <th scope="col" className="q-th py-2.5 pr-5 sm:pr-6 pl-3 text-right whitespace-nowrap">
                            <span className="sm:hidden">Cost</span>
                            <span className="hidden sm:inline">What it cost</span>
                        </th>
                    </tr>
                </thead>
                <tbody>
                    {v.rows.map((row, i) => (
                        <tr
                            key={row.id}
                            className="q-settle border-b border-[var(--border)] last:border-b-0"
                            style={{ "--i": i } as React.CSSProperties}
                        >
                            <th scope="row" className="py-3 pl-5 sm:pl-6 pr-3 text-left font-normal">
                                <span className="flex items-center gap-3 min-w-0">
                                    <Avatar
                                        name={row.name}
                                        colorIndex={row.colorIndex}
                                        size="md"
                                        decorative
                                    />
                                    <span className="min-w-0">
                                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                            <span className="font-semibold">{row.firstName}</span>
                                            {row.isLastToArrive && (
                                                <span className="q-tag q-tag-neutral">lands last</span>
                                            )}
                                            {row.isFirstToLeave && (
                                                <span className="q-tag q-tag-neutral">leaves first</span>
                                            )}
                                        </span>
                                        <span className="q-caption block">
                                            {row.from}
                                            <span className="hidden sm:inline"> · {row.carrier}</span>
                                        </span>
                                        {/* Phone: the two time columns fold in here. */}
                                        <span className="block text-[12px] text-[var(--text-muted)] tabular whitespace-nowrap sm:hidden">
                                            {row.lands} → {flip(row.leaves)}
                                        </span>
                                    </span>
                                </span>
                            </th>
                            <td className="py-3 px-3 tabular whitespace-nowrap hidden sm:table-cell">
                                {row.lands}
                            </td>
                            <td className="py-3 px-3 tabular whitespace-nowrap hidden sm:table-cell">
                                {flip(row.leaves)}
                            </td>
                            <td className="py-3 pr-5 sm:pr-6 pl-3 text-right tabular font-semibold whitespace-nowrap">
                                {flip(row.totalCostLabel)}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>

            {/* What Quorum computed from the rows. On a phone it moves up under the
                toggle, so the answer is in the first screen, not 1,400px down. */}
            <div className="order-2 sm:order-3 mt-4 sm:mt-0 border-y sm:border-b-0 border-[var(--border-strong)] bg-[var(--ground)] px-5 py-4 sm:px-6 grid grid-cols-2 gap-x-5 gap-y-3">
                {/* The window as geometry, not only a number: the band is the
                    real timeline band, so a rebooked flight visibly cuts it. */}
                <div className="col-span-2" aria-hidden="true">
                    <div className="relative h-2 rounded-full bg-[var(--track)]">
                        <div
                            className="q-board-band absolute inset-y-0 left-0 right-0 rounded-full bg-[var(--primary)]"
                            style={{
                                clipPath: `inset(0 ${100 - v.band.endPct}% 0 ${v.band.startPct}% round 999px)`,
                            }}
                        />
                    </div>
                    <div
                        className="mt-1.5 grid text-center text-[11px] text-[var(--text-muted)] tabular"
                        style={{ gridTemplateColumns: `repeat(${v.band.days.length}, minmax(0, 1fr))` }}
                    >
                        {v.band.days.map((d) => (
                            <span key={d}>{d}</span>
                        ))}
                    </div>
                </div>
                {/* The two answers side by side at every width, so on a phone
                    both land in the first screen, not just the window. */}
                <div aria-live="polite">
                    <p className="inline-flex items-center rounded-md bg-[var(--primary)] text-[var(--on-primary)] text-[13px] sm:text-[14px] font-semibold px-2 sm:px-2.5 py-1 tabular whitespace-nowrap">
                        Everyone here ·&nbsp;{flip(v.windowLabel)}
                    </p>
                    {/* Each endpoint stays whole; a narrow column may only
                        break at the arrow, never inside "Sat 9:00pm". */}
                    <p className="tabular text-[14px] mt-1.5">
                        <span className="whitespace-nowrap">{flip(v.windowRange.split(" → ")[0])}</span>{" "}
                        <span className="whitespace-nowrap">→ {flip(v.windowRange.split(" → ")[1])}</span>
                    </p>
                </div>

                <div aria-live="polite">
                    <p className="text-[24px] leading-none font-bold tracking-[-0.02em] tabular">
                        {flip(v.spread)}
                    </p>
                    <p className="text-[14px] mt-1.5">between the most and least it cost</p>
                </div>

                <div className="col-span-2 grid gap-1 sm:grid-cols-2 sm:gap-4">
                    {variant === "rebooked" ? (
                        <p className="flex items-start gap-1.5 text-[13px] font-medium text-[var(--warning)]">
                            <CircleAlert size={15} strokeWidth={1.75} className="shrink-0 mt-px" aria-hidden="true" />
                            <span className="tabular">
                                Maya&apos;s new flight cuts the window from {before.windowLabel} to {v.windowLabel}
                            </span>
                        </p>
                    ) : (
                        <p className="q-caption tabular">
                            {/* Keep "Sun 2:00pm" whole, as the range above does. */}
                            {v.gatingText.replace(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun) (?=\d)/g, "$1 ")}
                        </p>
                    )}
                    <p className="q-caption tabular">
                        {v.highest} · {v.lowest}
                    </p>
                </div>
            </div>
        </section>
    );
}
