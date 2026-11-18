"use client";

/**
 * Live "what does this flight do to the group" panel inside SegmentDialog.
 *
 * Computed here, in the browser, by `previewFlight` from the pure solvers.
 * It reads the plain values the server handed down and writes nothing. Imports
 * only pure modules (`whatif`, `format`, `money`, types), never a db module.
 *
 * Invariant 6: a shrink is an icon plus a sentence, and every figure is printed.
 * Invariant 2: the typed wall-clock time is converted with the leg's explicit
 * zone via `fromZonedParts`, never the browser's.
 */

import { useMemo } from "react";
import { CircleCheck, Info, TriangleAlert } from "lucide-react";
import { fromZonedParts, money } from "@/lib/format";
import { parseAmountToMinor } from "@/lib/money";
import type { ExpenseInput } from "@/lib/burden";
import { previewFlight, type WhatIfMember } from "@/lib/whatif";

/** Serializable inputs the journeys page computes server-side. */
export interface WhatIfData {
    members: WhatIfMember[];
    expenses: ExpenseInput[];
    /** The trip's base currency; the cost field is read in it. */
    currency: string;
}

export interface WhatIfValues {
    segmentId?: string;
    membershipId: string;
    kind: "arrival" | "departure";
    date: string;
    time: string;
    timezone: string;
    cost: string;
    /** ISO code the cost was typed in. Absent means the trip's currency. */
    currency?: string;
}

export function WhatIfPreview({
    data,
    values,
    viewerMembershipId,
}: {
    data: WhatIfData;
    values: WhatIfValues;
    viewerMembershipId: string;
}) {
    const { segmentId, membershipId, kind, date, time, timezone, cost } = values;
    const { members, expenses, currency } = data;
    // A cost typed in another currency only becomes trip-currency cents on
    // save, at that day's rate (`src/lib/fx.ts`, server-side). The browser has
    // no rate, so the preview reports the window and says plainly that the
    // cost effect waits for the save — never a guessed conversion.
    const foreignCost = Boolean(values.currency && values.currency !== currency && cost.trim());

    const result = useMemo(() => {
        const at = date && time ? fromZonedParts(date, time, timezone) : null;
        if (!at) return null;

        const parsedCost = foreignCost ? null : parseAmountToMinor(cost, currency);

        return previewFlight(members, expenses, {
            segmentId: segmentId ?? null,
            memberId: membershipId,
            kind,
            atMs: at.getTime(),
            costCents: typeof parsedCost === "number" ? parsedCost : null,
        });
    }, [members, expenses, currency, foreignCost, segmentId, membershipId, kind, date, time, timezone, cost]);

    if (!result) {
        return (
            <section className="q-dashed mt-5 p-4" aria-label="Effect on the group">
                <p className="q-caption flex items-start gap-2">
                    <Info size={16} strokeWidth={1.75} className="shrink-0 mt-0.5" aria-hidden="true" />
                    Enter a date and time to see what this does to the group window and the costs.
                </p>
            </section>
        );
    }

    const { window: w, cost: c, notes, inverted } = result;
    const warn = w.direction === "shrinks" || w.direction === "closes" || inverted;
    const Icon = warn ? TriangleAlert : w.direction === "none" ? Info : CircleCheck;
    const whose = membershipId === viewerMembershipId ? "Your" : `${c?.name ?? "Their"}'s`;

    return (
        <section
            className={`${warn ? "q-banner-warning" : "q-banner-info"} mt-5`}
            aria-label="Effect on the group"
            aria-live="polite"
        >
            <Icon
                size={20}
                strokeWidth={1.75}
                className={`shrink-0 mt-0.5 ${warn ? "text-[var(--warning)]" : "text-[var(--text-muted)]"}`}
                aria-hidden="true"
            />
            <div className="min-w-0 space-y-2">
                <p className="q-th">If you save this</p>

                <p className="text-[14px] font-semibold tabular">{w.headline}</p>
                {w.detail && <p className="q-caption">{w.detail}</p>}

                {foreignCost && (
                    <p className="q-caption">
                        The cost is in {values.currency}, so its effect on totals shows once it&apos;s
                        saved and converted to {currency} at that day&apos;s rate.
                    </p>
                )}

                {c && !foreignCost && (
                    <p className="text-[14px] tabular">
                        {whose} total: {money(c.beforeCents, { currency })} {"→"}{" "}
                        {money(c.afterCents, { currency })}
                        <span className="text-[var(--text-muted)]">
                            {" · "}spread {money(c.spreadBeforeCents, { currency })}{" "}
                            {"→"} {money(c.spreadAfterCents, { currency })}
                        </span>
                    </p>
                )}

                {notes.map((n) => (
                    <p key={n} className="q-caption">
                        {n}
                    </p>
                ))}
            </div>
        </section>
    );
}
