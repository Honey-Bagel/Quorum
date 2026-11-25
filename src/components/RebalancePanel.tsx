"use client";

/**
 * Rebalance shared costs — the dial, from mockups/balance.html.
 *
 * Design doc § 7 calls this the headline feature: the thing that makes the
 * pitch true rather than merely stated. The slider moves a single 0..1 value
 * through `previewRebalance`, and every figure beside it is that solver's
 * output — this file computes nothing.
 *
 * PRODUCT.md principle 2, which shapes the whole panel: the app never imposes
 * a fairness rule. The dial produces a *preview* that the group looks at and
 * chooses to apply; nothing is written until someone presses Apply. That is
 * also why the copy never says anyone is underpaying — it says what shifts and
 * by how much, and leaves the judgement to the people on the trip.
 *
 * Invariant 6: the slider's position is reported in `aria-valuetext` as words
 * plus the spread it achieves, so the dial's meaning never depends on seeing
 * where the thumb sits. The preview's deltas are a live region.
 */

import { useActionState, useId, type Ref } from "react";
import { ArrowRight, Scale } from "lucide-react";
import { money } from "@/lib/format";
import { minorUnitDigits } from "@/lib/money";
import { REBALANCE_STOPS, firstNameOf, type BalancePerson } from "@/lib/balance";
import type { RebalancePreview } from "@/lib/rebalance";
import {
    applyRebalance,
    resetWeights,
    type RebalanceState,
} from "@/app/trips/[tripId]/balance/actions";

const EMPTY: RebalanceState = {};

export function RebalancePanel({
    tripId,
    stopIndex,
    onStopChange,
    preview,
    currentSpreadCents,
    people,
    canRebalance,
    reason,
    currency,
    dialRef,
}: {
    tripId: string;
    /** Index into REBALANCE_STOPS — the range input is a three-position dial. */
    stopIndex: number;
    onStopChange: (index: number) => void;
    /** Null when there is nothing to rebalance. */
    preview: RebalancePreview | null;
    currentSpreadCents: number;
    people: Map<string, BalancePerson>;
    canRebalance: boolean;
    /** Why the panel is inert, when it is. */
    reason: string | null;
    /** The trip's currency — every figure here is in its minor units. */
    currency: string;
    /** Lets the drift notice move focus to the dial. */
    dialRef?: Ref<HTMLInputElement>;
}) {
    const sliderId = useId();
    const noteId = useId();

    const applyAction = applyRebalance.bind(null, tripId);
    const [applyState, applyFormAction, applying] = useActionState(applyAction, EMPTY);

    const resetAction = resetWeights.bind(null, tripId);
    const [resetState, resetFormAction, resetting] = useActionState(resetAction, EMPTY);

    const stop = REBALANCE_STOPS[stopIndex] ?? REBALANCE_STOPS[0];
    const previewSpread = preview?.result.spreadCents ?? currentSpreadCents;
    const deltas = preview ? describeDeltas(preview, people, currency) : [];

    const state = applyState.error ? applyState : resetState;
    const pending = applying || resetting;

    return (
        <section className="q-card overflow-hidden" aria-labelledby="rebalance-heading">
            <div className="flex items-center gap-3 px-5 sm:px-6 py-4 bg-[var(--sidebar)] border-b border-[var(--border)]">
                <span className="text-[var(--primary)]">
                    <Scale size={20} strokeWidth={1.75} aria-hidden="true" />
                </span>
                <h2 id="rebalance-heading" className="q-card-title">
                    Rebalance shared costs
                </h2>
            </div>

            {canRebalance ? (
                <div className="p-5 sm:p-6 grid gap-8 lg:grid-cols-[1fr_auto_minmax(320px,0.8fr)]">
                    {/* --- The dial --- */}
                    <div>
                        <label htmlFor={sliderId} className="text-[13px] font-semibold block mb-4">
                            Adjustment
                        </label>

                        <input
                            type="range"
                            id={sliderId}
                            ref={dialRef}
                            className="q-range"
                            min={0}
                            max={REBALANCE_STOPS.length - 1}
                            step={1}
                            value={stopIndex}
                            aria-describedby={noteId}
                            aria-valuetext={`${stop.label}, spread ${money(previewSpread, { currency })}`}
                            onChange={(e) => onStopChange(Number(e.target.value))}
                        />

                        {/* Each stop's name sits under its own position and is
                            itself a button, so the current one is marked in
                            place instead of being repeated in the middle. */}
                        <div className="grid grid-cols-3 mt-3 text-[13px] gap-2" aria-hidden="true">
                            {REBALANCE_STOPS.map((s, i) => (
                                <button
                                    key={s.label}
                                    type="button"
                                    tabIndex={-1}
                                    onClick={() => onStopChange(i)}
                                    className={`q-rebalance-stop ${
                                        i === 0 ? "text-left" : i === REBALANCE_STOPS.length - 1 ? "text-right" : "text-center"
                                    }`}
                                    data-active={i === stopIndex || undefined}
                                >
                                    {s.label}
                                </button>
                            ))}
                        </div>

                        <p className="q-caption mt-5" id={noteId}>
                            {stop.note}
                        </p>
                    </div>

                    <div className="hidden lg:block w-px bg-[var(--border)]" aria-hidden="true" />

                    {/* --- Live preview --- */}
                    <div className="lg:pl-2 border-t lg:border-t-0 border-[var(--border)] pt-6 lg:pt-0">
                        <p className="text-[13px] font-semibold mb-4">Preview</p>

                        {previewSpread === currentSpreadCents ? (
                            // Nothing moves at this setting: one figure, said once.
                            <div className="flex items-baseline gap-4 flex-wrap">
                                <span className="text-[14px] text-[var(--text-muted)] w-[52px]">
                                    Spread
                                </span>
                                <span className="q-stat-figure tabular">
                                    {money(currentSpreadCents, { currency })}
                                </span>
                                <span className="q-caption">unchanged</span>
                            </div>
                        ) : (
                            <div className="flex items-center gap-4 flex-wrap">
                                <span className="text-[14px] text-[var(--text-muted)] w-[52px]">
                                    Spread
                                </span>
                                <span className="q-stat-figure tabular text-[var(--text-muted)] line-through decoration-1">
                                    {money(currentSpreadCents, { currency })}
                                </span>
                                <span className="text-[var(--text-muted)]" aria-hidden="true">
                                    <ArrowRight size={20} strokeWidth={1.75} />
                                </span>
                                <span className="q-stat-figure text-[var(--primary)] tabular">
                                    {money(previewSpread, { currency })}
                                </span>
                                <span className="q-sr-only">
                                    Spread goes from {money(currentSpreadCents, { currency })} to{" "}
                                    {money(previewSpread, { currency })}.
                                </span>
                            </div>
                        )}

                        <p className="q-caption mt-3 tabular" role="status" aria-live="polite">
                            {deltas.length > 0
                                ? deltas.join(" · ")
                                : stopIndex === 0
                                  ? "Shared costs stay as they are split now."
                                  : "No one's share moves by a whole unit at this setting."}
                        </p>

                        {state.error && (
                            <p className="q-caption mt-3 text-[var(--danger)]" role="alert">
                                {state.error}
                            </p>
                        )}

                        {applyState.ok && !applying && (
                            <p className="q-caption mt-3" role="status">
                                Applied. The expense splits now reflect this adjustment.
                            </p>
                        )}
                        {resetState.ok && !resetting && (
                            <p className="q-caption mt-3" role="status">
                                Reset. Every expense is split evenly again.
                            </p>
                        )}

                        <div className="flex flex-wrap items-center gap-3 mt-6 lg:justify-end">
                            {/* Reset is a write, not just a slider move: once
                                Apply has stored fractional weights, putting the
                                slider back to zero changes the preview but not
                                the database. */}
                            <form action={resetFormAction}>
                                <input type="hidden" name="confirm" value="even" />
                                <button
                                    type="submit"
                                    className="q-btn q-btn-secondary"
                                    disabled={pending}
                                >
                                    {resetting ? "Resetting…" : "Reset to even"}
                                </button>
                            </form>

                            <form action={applyFormAction}>
                                <input
                                    type="hidden"
                                    name="amount"
                                    value={String(stop.amount)}
                                />
                                <button
                                    type="submit"
                                    className="q-btn q-btn-primary"
                                    disabled={pending || stopIndex === 0}
                                >
                                    {applying ? "Applying…" : "Apply to expenses"}
                                </button>
                            </form>
                        </div>

                        <p className="q-caption mt-3 lg:text-right">
                            Nothing changes until you apply it.
                        </p>
                    </div>
                </div>
            ) : (
                <div className="p-5 sm:p-6">
                    <p className="text-[14px]">{reason}</p>
                </div>
            )}
        </section>
    );
}

/**
 * "Maya pays $94 less · Noah pays $88 more".
 *
 * The two largest movements in each direction, which is what the comp shows —
 * a list of every member would be a table, not a caption. Ordering is by size
 * so the sentence leads with what actually moved.
 */
function describeDeltas(
    preview: RebalancePreview,
    people: Map<string, BalancePerson>,
    currency: string,
): string[] {
    const oneUnit = 10 ** minorUnitDigits(currency);
    const entries = Object.entries(preview.deltas)
        // A movement under one whole unit of the currency (a dollar, a euro,
        // a yen) is rounding, not a decision worth reporting.
        .filter(([, cents]) => Math.abs(cents) >= oneUnit)
        .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
        .slice(0, 2);

    return entries.map(([membershipId, cents]) => {
        const name = people.get(membershipId)?.firstName ?? firstNameOf("Member");
        const direction = cents < 0 ? "less" : "more";
        return `${name} pays ${money(Math.abs(cents), { currency })} ${direction}`;
    });
}
