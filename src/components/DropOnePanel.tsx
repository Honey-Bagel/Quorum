/**
 * Drop-one counterfactuals — "without Jae the group would have 38h instead of
 * 19h".
 *
 * `solveOverlap` computes these and nothing rendered them until now. Only
 * members whose absence would actually lengthen the window appear: for
 * everyone else the counterfactual equals the real window, and a row saying
 * "no change" for four people would bury the one that matters.
 *
 * The framing is deliberate. This is a scheduling fact, not a verdict on a
 * person — the copy says what the window would be, and never suggests anyone
 * should be dropped.
 */

import { Avatar } from "@/components/Avatar";
import { duration } from "@/lib/format";
import type { DropOneRow } from "@/lib/journeys";

export function DropOnePanel({
    rows,
    actualHours,
}: {
    rows: DropOneRow[];
    actualHours: number;
}) {
    if (rows.length === 0) return null;

    return (
        <section className="q-card p-5 sm:p-6" aria-labelledby="dropone-heading">
            <h2 id="dropone-heading" className="q-card-title">
                What shapes the window
            </h2>
            <p className="q-caption mt-1.5">
                Everyone is here for{" "}
                <span className="tabular font-medium">{duration(actualHours)}</span>. These
                arrival and departure times are what set that.
            </p>

            <ul className="mt-4 space-y-3">
                {rows.map((row) => (
                    <li key={row.membershipId} className="flex items-start gap-3">
                        <Avatar
                            name={row.displayName}
                            colorIndex={row.colorIndex}
                            size="sm"
                            decorative
                        />
                        <p className="text-[13px] leading-relaxed min-w-0">
                            <span className="font-medium">{firstName(row.displayName)}</span>
                            {row.isConstraint ? " sets one end of the window. " : " narrows it. "}
                            <span className="text-[var(--text-muted)]">
                                Without them the group would have{" "}
                                <span className="tabular font-medium text-[var(--text)]">
                                    {row.without ? duration(row.without.hours) : "no shared window"}
                                </span>{" "}
                                instead of{" "}
                                <span className="tabular font-medium text-[var(--text)]">
                                    {duration(actualHours)}
                                </span>
                                .
                            </span>
                        </p>
                    </li>
                ))}
            </ul>
        </section>
    );
}

function firstName(displayName: string) {
    return displayName.trim().split(/\s+/)[0] || displayName;
}
