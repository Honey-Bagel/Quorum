/**
 * Upcoming — the right column's lower card in mockups/overview.html.
 *
 * Activities are week 4-5 and the `activities` table is still empty, so this
 * renders the card's real empty state rather than the comp's three illustrative
 * rows. The shape is the one the comp draws — icon tile, title, time, who is
 * going — so filling it later is a query, not a redesign.
 */

import Link from "next/link";
import { CalendarPlus } from "lucide-react";

export function UpcomingCard({ tripId }: { tripId: string }) {
    return (
        <section className="q-card p-5 sm:p-6" aria-labelledby="upcoming-heading">
            <div className="flex items-center justify-between gap-4 mb-4">
                <h2 id="upcoming-heading" className="q-card-title">
                    Upcoming
                </h2>
                <Link
                    href={`/trips/${tripId}/activities`}
                    className="text-[13px] font-medium text-[var(--primary)] hover:underline"
                >
                    All activities
                </Link>
            </div>

            <div className="flex items-start gap-3">
                <span
                    className="w-9 h-9 rounded-lg grid place-items-center shrink-0
                               bg-[var(--primary-tint)] text-[var(--primary)]"
                    aria-hidden="true"
                >
                    <CalendarPlus size={18} strokeWidth={1.75} />
                </span>
                <div className="min-w-0">
                    <p className="text-[14px] font-medium">Nothing planned yet</p>
                    <p className="q-caption mt-1">
                        Activities land here once someone proposes one.
                    </p>
                </div>
            </div>
        </section>
    );
}
