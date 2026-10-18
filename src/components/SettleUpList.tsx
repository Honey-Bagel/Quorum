"use client";

/**
 * Settle up — the simplified transfers, from mockups/balance.html.
 *
 * Every figure here comes from `simplifyDebts` in `burden.ts`, which nets each
 * member to a single balance through the same `shareOf()` the burden chart
 * reads. That shared dependency is invariant 3, and it is the reason this
 * component does no arithmetic of its own: a "total you owe" computed here
 * from the rendered rows would be a second source of truth, so it arrives
 * already summed in `SettleModel`.
 *
 * This is a *derived* view. There is no `settlements` table and the comp has
 * no "mark as paid" control, so the list recomputes from the expense rows on
 * every load and stores nothing. A transfer disappears when the expenses that
 * created it change, which is correct — the debt itself changed.
 *
 * Invariant 6: direction is carried by an arrow glyph and the words "pays",
 * never by the colour of a row.
 */

import { ArrowRight, Check, X } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { money } from "@/lib/format";
import type { SettleModel } from "@/lib/balance";

/**
 * The header's disclosure button.
 *
 * The comp puts this in the page header and the panel it controls at the
 * bottom of the page, so the open state cannot live in either one — it belongs
 * to `BalanceScreen`, which renders both. That is also why these are two
 * exports rather than one component with a trigger inside it.
 */
export function SettleUpButton({
    open,
    onToggle,
    panelId,
    count,
}: {
    open: boolean;
    onToggle: () => void;
    panelId: string;
    count: number;
}) {
    return (
        <button
            type="button"
            className="q-btn q-btn-primary"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={onToggle}
        >
            Settle up
            {count > 0 && <span className="tabular">&nbsp;({count})</span>}
        </button>
    );
}

export function SettleUpPanel({
    id,
    settle,
    hasExpenses,
    onClose,
}: {
    id: string;
    settle: SettleModel;
    hasExpenses: boolean;
    onClose: () => void;
}) {
    return (
        <section className="q-card p-5 sm:p-6 mt-6" id={id} aria-labelledby={`${id}-heading`}>
            <div className="flex items-start justify-between gap-4">
                <div>
                    <h2 id={`${id}-heading`} className="q-card-title">
                        Settle up
                    </h2>
                    <p className="q-caption mt-1.5">{settleCaption(settle, hasExpenses)}</p>
                </div>
                <button type="button" className="q-btn q-btn-quiet -mt-1 -mr-1" onClick={onClose}>
                    <X size={18} strokeWidth={1.75} aria-hidden="true" />
                    <span className="q-sr-only">Close settle up</span>
                </button>
            </div>

            {settle.transfers.length > 0 ? (
                <>
                    <ul className="mt-5 divide-y divide-[var(--border)]">
                        {settle.transfers.map((t, i) => (
                            <TransferItem
                                key={`${t.from.membershipId}-${t.to.membershipId}-${i}`}
                                transfer={t}
                            />
                        ))}
                    </ul>

                    {(settle.viewerOwesCents > 0 || settle.viewerOwedCents > 0) && (
                        <p className="q-caption mt-4 tabular">{viewerLine(settle)}</p>
                    )}
                </>
            ) : (
                <div className="mt-5 flex items-start gap-2.5">
                    {settle.allSquare && (
                        <Check
                            size={18}
                            strokeWidth={2}
                            className="text-[var(--primary)] shrink-0 mt-0.5"
                            aria-hidden="true"
                        />
                    )}
                    <p className="text-[14px]">
                        {settle.allSquare
                            ? "Everyone is square. Every expense is already paid by the people it is split between."
                            : "Nothing to settle yet — no shared expenses have been logged."}
                    </p>
                </div>
            )}
        </section>
    );
}

function TransferItem({ transfer }: { transfer: SettleModel["transfers"][number] }) {
    const { from, to } = transfer;

    return (
        <li className="flex flex-wrap items-center gap-3 py-3.5">
            <span className="flex items-center gap-2.5">
                <Avatar
                    name={from.displayName}
                    colorIndex={from.colorIndex}
                    size="sm"
                    decorative
                />
                <span className="text-[14px] font-medium">
                    {from.firstName}
                    {from.isViewer && (
                        <span className="text-[var(--text-muted)] font-normal"> (you)</span>
                    )}
                </span>
            </span>

            {/* The arrow says which way the money moves. Screen readers get the
                word "pays" instead, since a glyph is not a direction to them. */}
            <span className="text-[var(--text-muted)]" aria-hidden="true">
                <ArrowRight size={18} strokeWidth={1.75} />
            </span>
            <span className="q-sr-only">pays</span>

            <span className="flex items-center gap-2.5">
                <Avatar name={to.displayName} colorIndex={to.colorIndex} size="sm" decorative />
                <span className="text-[14px] font-medium">
                    {to.firstName}
                    {to.isViewer && (
                        <span className="text-[var(--text-muted)] font-normal"> (you)</span>
                    )}
                </span>
            </span>

            <span className="ml-auto text-[15px] font-semibold tabular">
                {money(transfer.amountCents)}
            </span>
        </li>
    );
}

function settleCaption(settle: SettleModel, hasExpenses: boolean) {
    const n = settle.transfers.length;

    if (n === 0) {
        return hasExpenses ? "Every balance already nets to zero." : "No shared expenses yet.";
    }

    const transfers = `${n} ${n === 1 ? "transfer clears" : "transfers clear"} every balance`;

    // "simplified from 9" is only worth saying when it actually simplified
    // something. Claiming a saving of zero reads as noise.
    return settle.naiveCount > n
        ? `${transfers}, simplified from ${settle.naiveCount}.`
        : `${transfers}.`;
}

function viewerLine(settle: SettleModel) {
    const parts: string[] = [];
    if (settle.viewerOwesCents > 0) parts.push(`You owe ${money(settle.viewerOwesCents)}`);
    if (settle.viewerOwedCents > 0) parts.push(`you are owed ${money(settle.viewerOwedCents)}`);
    return `${parts.join(" and ")}.`;
}
