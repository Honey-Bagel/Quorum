"use client";

/**
 * The Balance screen's interactive shell — mockups/balance.html.
 *
 * Exists because the comp's state spans the page: the Settle up button sits in
 * the header and the panel it opens sits at the bottom, and the rebalance dial
 * drives both the preview beside it *and* the burden chart above it. One
 * component has to own that, and this is it. Everything it renders is a
 * presentational piece that takes what it needs as props.
 *
 * WHAT IS AND IS NOT COMPUTED HERE: nothing. The server handed down
 * membership-keyed solver inputs; `useRebalancedChart` runs `previewRebalance`
 * against them in the browser so the dial is continuous, and both
 * `previewRebalance` and `computeBurden` are pure modules with no `@/db`
 * import. The figures are the solvers' own (invariant 3), and every division
 * happens inside `splitCents` (invariant 1).
 *
 * `useState` for the dial rather than a URL param: the preview is a
 * conversation the group has with the number before deciding, not a location
 * anyone would want to link to or restore.
 */

import { useId, useMemo, useRef, useState } from "react";
import { Download, History } from "lucide-react";
import { BurdenChart, useRebalancedChart, type BurdenView } from "@/components/BurdenChart";
import { RebalancePanel } from "@/components/RebalancePanel";
import { SettleUpButton, SettleUpPanel } from "@/components/SettleUpList";
import { BalanceStats } from "@/components/BalanceStats";
import { REBALANCE_STOPS, type BalanceModel, type BalancePerson } from "@/lib/balance";
import { money } from "@/lib/format";

export function BalanceScreen({ tripId, model }: { tripId: string; model: BalanceModel }) {
    const settlePanelId = useId();

    const [settleOpen, setSettleOpen] = useState(false);
    const [stopIndex, setStopIndex] = useState(0);
    const [view, setView] = useState<BurdenView>("current");
    const dialRef = useRef<HTMLInputElement>(null);

    // Rebalancing needs shared money to move and more than one person to move
    // it between. With either missing the dial has nothing to do, and saying
    // so plainly beats rendering a slider that visibly does nothing.
    const canRebalance = model.hasSharedExpenses && model.chart.rows.length > 1;

    const people = useMemo(
        () => new Map<string, BalancePerson>(model.people.map((p) => [p.membershipId, p])),
        [model.people],
    );

    const amount = REBALANCE_STOPS[stopIndex]?.amount ?? 0;

    const rebalanced = useRebalancedChart({
        memberInputs: model.memberInputs,
        expenses: model.expenses,
        people,
        amount,
        enabled: canRebalance,
    });

    return (
        <>
            {/* ===== Page header ===== */}
            <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
                <div>
                    <h1 className="q-page-title">Balance</h1>
                    <p className="q-caption mt-1.5">What the trip actually cost each person</p>
                </div>

                <div className="flex items-center gap-3">
                    {/* PHASE 5: real now. A route handler generates an .ics the
                        browser downloads and any calendar app imports — no
                        Google OAuth, so the blank GOOGLE_CLIENT_ID never
                        blocked it. An anchor rather than a button because it is
                        a navigation to a file, which `download` and middle-click
                        both then handle correctly. */}
                    <a
                        href={`/trips/${tripId}/export`}
                        className="q-btn q-btn-secondary"
                        download
                        aria-describedby="export-note"
                    >
                        <Download size={18} strokeWidth={1.75} aria-hidden="true" />
                        Export
                    </a>

                    <SettleUpButton
                        open={settleOpen}
                        onToggle={() => setSettleOpen((v) => !v)}
                        panelId={settlePanelId}
                        count={model.settle.transfers.length}
                    />
                </div>
            </div>

            <p id="export-note" className="q-sr-only">
                Downloads a calendar file (.ics) with the everyone-here window, your own
                travel legs, the trip&apos;s activities and the decision deadline.
            </p>

            {/* ===== Stat cards ===== */}
            <BalanceStats model={model} />

            {/* ===== Burden chart ===== */}
            <BurdenChart
                current={model.chart}
                rebalanced={rebalanced?.chart ?? null}
                view={view}
                onViewChange={setView}
                canRebalance={canRebalance}
                currency={model.currency}
            />

            {/* ===== Drift since the last rebalance ===== */}
            {model.drift && canRebalance && (
                <div className="q-banner-info flex-wrap mb-6" role="status">
                    <History
                        size={20}
                        strokeWidth={1.75}
                        className="text-[var(--primary)] shrink-0 mt-0.5"
                        aria-hidden="true"
                    />
                    <div className="min-w-[200px] flex-1">
                        <p className="text-[14px] tabular">
                            {model.drift.count}{" "}
                            {model.drift.count === 1 ? "expense was" : "expenses were"} added
                            since the last rebalance on {model.drift.sinceLabel}, and{" "}
                            {model.drift.count === 1 ? "is" : "are"} split by{" "}
                            {model.drift.count === 1 ? "its" : "their"} own weights. The spread
                            is now {money(model.spreadCents, { currency: model.currency })}.
                        </p>
                        <p className="q-caption mt-1">
                            Applying an adjustment again includes{" "}
                            {model.drift.count === 1 ? "it" : "them"}. Nothing changes until
                            someone does.
                        </p>
                    </div>
                    <button
                        type="button"
                        className="q-btn q-btn-secondary shrink-0 sm:self-center"
                        // Takes the reader to the dial; which adjustment to
                        // re-apply is theirs to choose, and nothing is written
                        // until they press Apply there.
                        onClick={() => {
                            dialRef.current?.focus();
                            dialRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
                        }}
                    >
                        Re-apply an adjustment
                    </button>
                </div>
            )}

            {/* ===== Rebalance ===== */}
            <RebalancePanel
                tripId={tripId}
                stopIndex={stopIndex}
                onStopChange={(index) => {
                    setStopIndex(index);
                    // Moving the dial is a request to see its effect, so the
                    // chart follows it rather than waiting for a second click
                    // on a toggle the reader may not have noticed.
                    setView(index === 0 ? "current" : "rebalanced");
                }}
                preview={rebalanced?.preview ?? null}
                currentSpreadCents={model.spreadCents}
                people={people}
                canRebalance={canRebalance}
                reason={rebalanceReason(model)}
                currency={model.currency}
                dialRef={dialRef}
            />

            {/* ===== Settle up ===== */}
            {settleOpen && (
                <SettleUpPanel
                    id={settlePanelId}
                    tripId={tripId}
                    settle={model.settle}
                    people={model.people}
                    currency={model.currency}
                    hasExpenses={model.hasSharedExpenses}
                    onClose={() => setSettleOpen(false)}
                />
            )}
        </>
    );
}

function rebalanceReason(model: BalanceModel): string {
    if (!model.hasSharedExpenses) {
        return "Rebalancing moves shared expenses between people, so it needs at least one expense the group paid together. Log one on Expenses and the dial appears here.";
    }
    if (model.chart.rows.length <= 1) {
        return "Rebalancing shifts cost between people, so it needs more than one person on the trip.";
    }
    return "Nothing to rebalance yet.";
}
