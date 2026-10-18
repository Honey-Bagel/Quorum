/**
 * The Quorum stat card — design doc § 4's third pillar, made visible (week 8).
 *
 * Ported from mockups/overview.html:78-88, which draws "5 of 4" over
 * "✓ threshold met". Week 4 shipped this card counting commitment states,
 * because the `pledges` table was empty; this is the threshold it was always
 * missing, added rather than replacing it — the counts are still underneath.
 *
 * Invariant 6: every state here carries a count and a sentence, never a colour
 * alone. "Threshold met" is green *and* has a check icon *and* says the words;
 * the not-yet state has an icon and a number. The card is readable in
 * greyscale.
 *
 * THE PRIVACY RULE (design doc § 4: "Pledges show as a count without exposing
 * who's wavering"). This component receives `PublicQuorumView`, in which every
 * threshold but the reader's own is already null — the redaction happened
 * server-side in `publicQuorumView`, not here. There is deliberately no prop
 * on this component that could carry someone else's number, so a future edit
 * cannot leak one by reaching for data it already has.
 *
 * The one residual leak is the shortfall: with exactly one pledge outstanding,
 * "2 more needed" is attributable by elimination on a roster this small. The
 * server decides that with `attributableShortfall` and this card falls back to
 * the count alone when it says so.
 */

"use client";

import { useState } from "react";
import { Check, CircleAlert, UserCheck } from "lucide-react";
import type { PublicQuorumView } from "@/lib/quorum";
import { PledgeDialog } from "@/components/PledgeDialog";

export function QuorumCard({
    tripId,
    quorum,
    rosterSize,
    /** True when naming the shortfall would name whose pledge it is. */
    shortfallIsAttributable,
}: {
    tripId: string;
    quorum: PublicQuorumView;
    rosterSize: number;
    shortfallIsAttributable: boolean;
}) {
    const [dialogKey, setDialogKey] = useState<number | null>(null);

    const viewer = quorum.viewer;
    const hasPledges = quorum.pledgeCount > 0;

    return (
        <div className="q-card p-5 flex flex-col">
            <div className="flex items-start justify-between gap-3">
                <p className="q-stat-label">Quorum</p>
                <span className="text-[var(--text-muted)] shrink-0">
                    <UserCheck size={22} strokeWidth={1.75} aria-hidden="true" />
                </span>
            </div>

            {/* The figure. "5 of 4" is set size over the binding threshold once
                quorum is met — the comp's exact shape. Before that it is the
                number of people in over the roster, which is the only honest
                denominator when no threshold is binding yet. */}
            {quorum.met && quorum.bindingThreshold !== null ? (
                <>
                    <p className="q-stat-figure mt-2.5 tabular">
                        {quorum.setSize}{" "}
                        <span className="font-normal text-[var(--text-muted)]">of</span>{" "}
                        {quorum.bindingThreshold}
                    </p>
                    <p className="q-caption mt-1.5 flex items-center gap-1.5 text-[var(--success)] font-medium">
                        <Check size={15} strokeWidth={2} aria-hidden="true" />
                        threshold met
                    </p>
                </>
            ) : (
                <>
                    {/* Before a threshold binds, the numerator is everyone who
                        has said something affirmative — booked or pledged —
                        over the roster. Not `setSize`, which is 0 while the
                        pledges are unresolved and would read as "nobody is in"
                        on a trip where four people have pledged. */}
                    <p className="q-stat-figure mt-2.5 tabular">
                        {quorum.committedCount + quorum.pledgeCount}{" "}
                        <span className="font-normal text-[var(--text-muted)]">of</span>{" "}
                        {rosterSize}
                    </p>
                    <p className="q-caption mt-1.5">
                        <PendingCaption
                            quorum={quorum}
                            shortfallIsAttributable={shortfallIsAttributable}
                        />
                    </p>
                </>
            )}

            {/* The counts week 4 shipped, kept underneath the threshold. */}
            <p className="q-caption mt-1 tabular">
                <StateCounts quorum={quorum} />
            </p>

            <div className="mt-4 pt-4 border-t border-[var(--border)] flex flex-wrap items-center gap-2">
                <button
                    type="button"
                    className="q-btn q-btn-secondary !py-2 !px-3 text-[13px]"
                    onClick={() => setDialogKey((k) => (k ?? 0) + 1)}
                >
                    {viewer?.state === "pledged"
                        ? "Change pledge"
                        : viewer?.state === "committed"
                          ? "Update commitment"
                          : "I'm in, if…"}
                </button>

                {/* The reader's own standing. Their threshold is the one number
                    they are allowed to see, because it is theirs. */}
                {viewer?.state === "pledged" && typeof viewer.thresholdCount === "number" && (
                    <span className="q-caption tabular">
                        {viewer.role === "pledged_satisfied" ? (
                            <span className="inline-flex items-center gap-1.5 text-[var(--success)] font-medium">
                                <Check size={14} strokeWidth={2} aria-hidden="true" />
                                your pledge of {viewer.thresholdCount} is met
                            </span>
                        ) : (
                            <span className="inline-flex items-center gap-1.5">
                                <CircleAlert
                                    size={14}
                                    strokeWidth={1.75}
                                    className="text-[var(--warning)]"
                                    aria-hidden="true"
                                />
                                yours needs {viewer.shortBy} more
                            </span>
                        )}
                    </span>
                )}

                {viewer?.state === "committed" && (
                    <span className="q-caption inline-flex items-center gap-1.5 text-[var(--success)] font-medium">
                        <Check size={14} strokeWidth={2} aria-hidden="true" />
                        you are booked
                    </span>
                )}

                {viewer?.state === "out" && <span className="q-caption">you are out</span>}
            </div>

            {!hasPledges && quorum.committedCount === 0 && (
                <p className="q-hint">
                    A pledge says &ldquo;I book if N others do&rdquo;. Nobody has to go first.
                </p>
            )}

            {dialogKey !== null && (
                <PledgeDialog
                    key={dialogKey}
                    tripId={tripId}
                    viewer={viewer}
                    rosterSize={rosterSize}
                    onClose={() => setDialogKey(null)}
                />
            )}
        </div>
    );
}

/**
 * The sentence under the figure when quorum is not met.
 *
 * Four genuinely different situations, and conflating any two of them would
 * misreport the group's position:
 *   - nobody has said anything at all
 *   - people have committed but nobody pledged, so there is no condition
 *   - a pledge exists and the group is N short of closing it
 *   - a pledge exists but naming the shortfall would name the pledger
 */
function PendingCaption({
    quorum,
    shortfallIsAttributable,
}: {
    quorum: PublicQuorumView;
    shortfallIsAttributable: boolean;
}) {
    if (quorum.pledgeCount === 0) {
        if (quorum.committedCount > 0) {
            return (
                <span className="tabular">
                    {quorum.committedCount} booked · no pledges yet
                </span>
            );
        }
        return <>Nobody has pledged yet</>;
    }

    if (quorum.nextThreshold && !shortfallIsAttributable) {
        const { needed } = quorum.nextThreshold;
        return (
            <span className="inline-flex items-start gap-1.5">
                <CircleAlert
                    size={15}
                    strokeWidth={1.75}
                    className="text-[var(--warning)] shrink-0 mt-px"
                    aria-hidden="true"
                />
                <span className="tabular">
                    {needed} more {needed === 1 ? "person" : "people"} to close it
                </span>
            </span>
        );
    }

    // The attributable case, and the case where no outstanding pledge could be
    // met by a roster this size. Both get the count without the shortfall.
    return (
        <span className="inline-flex items-start gap-1.5">
            <CircleAlert
                size={15}
                strokeWidth={1.75}
                className="text-[var(--warning)] shrink-0 mt-px"
                aria-hidden="true"
            />
            <span className="tabular">
                {quorum.pledgeCount} {quorum.pledgeCount === 1 ? "pledge" : "pledges"} outstanding
            </span>
        </span>
    );
}

/** "2 committed · 1 pledged · 1 out", omitting whatever is zero. */
function StateCounts({ quorum }: { quorum: PublicQuorumView }) {
    const parts: string[] = [];

    if (quorum.committedCount > 0) parts.push(`${quorum.committedCount} committed`);
    if (quorum.pledgeCount > 0) parts.push(`${quorum.pledgeCount} pledged`);
    if (quorum.interestedCount > 0) parts.push(`${quorum.interestedCount} interested`);
    if (quorum.outCount > 0) parts.push(`${quorum.outCount} out`);

    if (parts.length === 0) return <>Nobody has said yet</>;
    return <>{parts.join(" · ")}</>;
}
