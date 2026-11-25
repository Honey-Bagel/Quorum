/**
 * The Balance screen's stat row — mockups/balance.html.
 *
 * Three cards: what the trip cost altogether, how far apart the highest and
 * lowest burdens are, and how many transfers clear it. The middle one is the
 * product's thesis as a single number — a spread of $0 would mean the trip
 * cost everyone the same, and it never does.
 *
 * A server component: nothing here is interactive, and keeping it out of the
 * client bundle keeps the interactive shell small. It is rendered by
 * `BalanceScreen`, which is a client component, so this runs as a server
 * component only in the sense that it holds no state and imports no hooks —
 * React will render it within the client tree. Its inputs are plain numbers
 * already computed by the solvers.
 *
 * Invariant 1: cents in, `money()` out. Nothing is divided here.
 */

import { CircleAlert } from "lucide-react";
import { money } from "@/lib/format";
import type { BalanceModel } from "@/lib/balance";

export function BalanceStats({ model }: { model: BalanceModel }) {
    const { settle } = model;

    return (
        // One summary strip, not three identical stat cards: the three figures
        // are one thought (what it cost, how uneven, what settles it), and on a
        // phone three stacked cards pushed the chart below the fold.
        <section aria-label="Trip cost summary" className="mb-6">
            <dl className="q-card q-summary-strip">
                <div>
                    <dt>Whole trip</dt>
                    <dd className="tabular">{money(model.totalCents, { currency: model.currency })}</dd>
                    <p className="q-caption tabular">
                        {model.hasSharedExpenses ? "travel + lodging + shared" : "travel + lodging"}
                    </p>
                </div>
                <div>
                    <dt>Spread</dt>
                    <dd className="tabular">{money(model.spreadCents, { currency: model.currency })}</dd>
                    <p className="q-caption">
                        {model.chart.highest && model.chart.lowest && model.spreadCents > 0
                            ? `${model.chart.highest.firstName} carries the most, ${model.chart.lowest.firstName} the least`
                            : "between highest and lowest"}
                    </p>
                </div>
                <div>
                    <dt>Payments to settle</dt>
                    <dd className="tabular">{settle.transfers.length}</dd>
                    <p className="q-caption tabular">{transfersCaption(settle)}</p>
                </div>
            </dl>

            {/* Invariant 6: an incomplete figure says so in words and carries an
                icon, so "this number is provisional" is never a colour. */}
            {model.incompleteNames.length > 0 && (
                <p className="q-caption mt-3 flex items-start gap-1.5">
                    <CircleAlert
                        size={15}
                        strokeWidth={1.75}
                        className="text-[var(--warning)] shrink-0 mt-0.5"
                        aria-hidden="true"
                    />
                    <span>
                        These totals are still partial — {joinNames(model.incompleteNames)}{" "}
                        {model.incompleteNames.length === 1 ? "has" : "have"} costs nobody has
                        entered yet.
                    </span>
                </p>
            )}
        </section>
    );
}

/**
 * "simplified from 9" describes the expenses; once payments are recorded it
 * would describe debts that are partly paid, so the caption says that instead.
 */
function transfersCaption(settle: BalanceModel["settle"]) {
    const n = settle.payments.length;
    if (n > 0 && settle.transfers.length > 0) {
        return `after ${n} recorded ${n === 1 ? "payment" : "payments"}`;
    }
    if (n === 0 && settle.naiveCount > settle.transfers.length) {
        return `simplified from ${settle.naiveCount}`;
    }
    // Transfers are outstanding but nothing was simplified away: say what the
    // number means rather than falling through to "nothing to settle", which
    // contradicted a non-zero count beside it.
    if (settle.transfers.length > 0) {
        return settle.transfers.length === 1 ? "settles everything" : "settle everything";
    }
    return settle.allSquare ? "everyone is square" : "nothing to settle yet";
}

/** ["Ana"] -> "Ana"; ["Ana","Bo"] -> "Ana and Bo"; more -> "Ana, Bo and Cy". */
function joinNames(names: string[]) {
    if (names.length <= 1) return names[0] ?? "";
    if (names.length === 2) return `${names[0]} and ${names[1]}`;
    return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
