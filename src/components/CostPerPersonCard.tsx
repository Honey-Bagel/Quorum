/**
 * Cost per person — the compact burden list from mockups/overview.html.
 *
 * "Existing tools split the bill evenly and call it fair. This one knows what
 * it actually cost each person to be there." This card is where that claim
 * first becomes visible: flights plus separately-paid lodging, per person,
 * sorted by who the trip costs most.
 *
 * The figures come from `computeBurden` via `buildCostModel` — the same
 * `shareOf()`-backed module the balance screen settles from (invariant 3).
 * Nothing is computed here; this renders what the solver returned.
 *
 * Invariant 6: the bar is never the only carrier of the figure — every row
 * prints its amount as text, and an incomplete row says so in words.
 */

import Link from "next/link";
import { CircleAlert } from "lucide-react";
import { Avatar, memberTone } from "@/components/Avatar";
import { money } from "@/lib/format";
import type { CostModel } from "@/lib/overview";

export function CostPerPersonCard({
    tripId,
    cost,
    currency = "USD",
}: {
    tripId: string;
    cost: CostModel;
    /** The trip's currency — every figure here is in its minor units. */
    currency?: string;
}) {
    return (
        <section className="q-card p-5 sm:p-6" aria-labelledby="cost-heading">
            <div className="flex items-center justify-between gap-4 mb-4">
                <h2 id="cost-heading" className="q-card-title">
                    Cost per person
                </h2>
                <Link
                    href={`/trips/${tripId}/balance`}
                    className="text-[13px] font-medium text-[var(--primary)] hover:underline"
                >
                    Rebalance
                </Link>
            </div>

            {cost.hasAnyCost ? (
                <>
                    <ul className="space-y-1">
                        {cost.rows.map((row) => (
                            <li
                                key={row.membershipId}
                                className="grid grid-cols-[auto_58px_1fr_auto] items-center gap-3 py-1.5"
                            >
                                <Avatar
                                    name={row.displayName}
                                    colorIndex={row.colorIndex}
                                    size="sm"
                                    decorative
                                />
                                <span className="text-[14px] truncate">
                                    {firstName(row.displayName)}
                                </span>

                                {/* Decorative: the figure beside it is the real value. */}
                                <span className="h-2 rounded-full bg-[var(--border)]" aria-hidden="true">
                                    <span
                                        className="block h-2 rounded-full"
                                        // The person's own colour, the same as their
                                        // avatar and timeline bar; the name and the
                                        // figure beside it carry the meaning.
                                        style={{
                                            width: `${Math.round(row.barFraction * 100)}%`,
                                            background: memberTone(row.colorIndex),
                                        }}
                                    />
                                </span>

                                <span className="text-[14px] font-semibold tabular text-right inline-flex items-center gap-1.5 justify-end">
                                    {row.incomplete && (
                                        <CircleAlert
                                            size={14}
                                            strokeWidth={1.75}
                                            className="text-[var(--warning)] shrink-0"
                                            aria-hidden="true"
                                        />
                                    )}
                                    {money(row.totalCents, { compact: true, currency })}
                                    {row.incomplete && (
                                        <span className="q-sr-only">
                                            — costs still missing for {row.displayName}
                                        </span>
                                    )}
                                </span>
                            </li>
                        ))}
                    </ul>

                    <div className="flex items-center justify-between gap-4 mt-4 pt-4 border-t border-[var(--border)]">
                        <span className="text-[14px] font-medium">Spread</span>
                        <span className="text-[15px] font-semibold tabular">
                            {money(cost.spreadCents, { compact: true, currency })}
                        </span>
                    </div>

                    {cost.incompleteNames.length > 0 && (
                        <p className="q-caption mt-3 flex items-start gap-1.5">
                            <CircleAlert
                                size={15}
                                strokeWidth={1.75}
                                className="text-[var(--warning)] shrink-0 mt-0.5"
                                aria-hidden="true"
                            />
                            <span>
                                Still partial — {joinNames(cost.incompleteNames.map(firstName))}{" "}
                                {cost.incompleteNames.length === 1 ? "has" : "have"} costs nobody
                                has entered.
                            </span>
                        </p>
                    )}

                    <p className="q-caption mt-3">
                        {cost.hasSharedExpenses
                            ? "Travel, separately-paid lodging, and each person's share of the group's expenses."
                            : "Travel and separately-paid lodging. Shared expenses count here once any are logged."}
                    </p>
                </>
            ) : (
                <div className="py-2">
                    <p className="text-[14px]">Nobody has entered a cost yet.</p>
                    <p className="q-caption mt-1.5">
                        Add flight costs on{" "}
                        <Link
                            href={`/trips/${tripId}/journeys`}
                            className="font-medium text-[var(--primary)] hover:underline"
                        >
                            Journeys
                        </Link>{" "}
                        and where people are staying on{" "}
                        <Link
                            href={`/trips/${tripId}/lodging`}
                            className="font-medium text-[var(--primary)] hover:underline"
                        >
                            Lodging
                        </Link>
                        .
                    </p>
                </div>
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
