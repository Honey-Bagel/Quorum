/**
 * Shown on the overview while the trip has no dates: a pointer to the poll.
 * Self-contained, no data of its own.
 */

import Link from "next/link";
import { CalendarDays } from "lucide-react";

export function PickDatesCard({ tripId }: { tripId: string }) {
    return (
        <section className="q-card p-4 sm:p-5 mb-6 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
                <CalendarDays
                    size={20}
                    strokeWidth={1.75}
                    className="shrink-0 mt-0.5 text-[var(--text-muted)]"
                    aria-hidden="true"
                />
                <div className="min-w-0">
                    <h2 className="text-[14px] font-semibold">No dates set</h2>
                    <p className="q-caption mt-0.5">
                        Propose ranges and vote on them to settle the trip dates.
                    </p>
                </div>
            </div>
            <Link href={`/trips/${tripId}/dates`} className="q-btn q-btn-secondary">
                Pick dates
            </Link>
        </section>
    );
}
