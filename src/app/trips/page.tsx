/**
 * Trip list — where a signed-in user lands.
 */

import Link from "next/link";
import { redirect } from "next/navigation";
import { CalendarDays, MapPin, Plus } from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import { listMyTrips } from "@/lib/trips";
import { calendarDayLabel } from "@/lib/format";
import { SignOutButton } from "@/components/SignOutButton";

export const metadata = { title: "Your trips · Quorum" };

export default async function TripsPage({
    searchParams,
}: {
    searchParams: Promise<{ left?: string }>;
}) {
    if (!(await getSessionUser())) redirect("/sign-in?next=/trips");

    const [trips, { left }] = await Promise.all([listMyTrips(), searchParams]);

    return (
        <main id="main" className="q-app min-h-screen p-5 sm:p-8">
            <div className="mx-auto w-full max-w-[720px]">
                {left && (
                    <div className="q-system-card mb-6" role="status">
                        <span className="font-semibold">You left the trip.</span>
                        <span className="q-caption">
                            Your journey, lodging and pledge went with you. Expenses you
                            paid for stayed on the trip.
                        </span>
                    </div>
                )}

                <div className="flex flex-wrap items-start justify-between gap-4 mb-7">
                    <div>
                        <h1 className="q-page-title">Your trips</h1>
                        <p className="q-caption mt-1.5">
                            {trips.length === 0
                                ? "Nothing yet."
                                : `${trips.length} trip${trips.length === 1 ? "" : "s"}.`}
                        </p>
                    </div>
                    <div className="flex items-center gap-3">
                        <SignOutButton />
                        <Link href="/trips/new" className="q-btn q-btn-primary">
                            <Plus size={18} strokeWidth={1.75} aria-hidden="true" />
                            New trip
                        </Link>
                    </div>
                </div>

                {trips.length === 0 ? (
                    <div className="q-dashed p-8 text-center">
                        <p className="font-semibold">No trips yet</p>
                        <p className="q-caption mt-1.5 mb-5">
                            Create one, or open an invite link someone sent you.
                        </p>
                        <Link href="/trips/new" className="q-btn q-btn-primary">
                            <Plus size={18} strokeWidth={1.75} aria-hidden="true" />
                            Create a trip
                        </Link>
                    </div>
                ) : (
                    <ul className="flex flex-col gap-3">
                        {trips.map((trip) => (
                            <li key={trip.id}>
                                <Link
                                    href={`/trips/${trip.id}`}
                                    className="q-card block p-5 hover:border-[var(--border-strong)] transition-colors"
                                >
                                    <div className="flex items-start justify-between gap-4">
                                        <div className="min-w-0">
                                            <h2 className="font-semibold text-[16px] truncate">
                                                {trip.name}
                                            </h2>
                                            <p className="q-caption mt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
                                                <span className="inline-flex items-center gap-1.5">
                                                    <MapPin size={15} strokeWidth={1.75} aria-hidden="true" />
                                                    {trip.destination}
                                                </span>
                                                {trip.startDate && (
                                                    <span className="inline-flex items-center gap-1.5 tabular">
                                                        <CalendarDays size={15} strokeWidth={1.75} aria-hidden="true" />
                                                        <DateRange
                                                            start={trip.startDate}
                                                            end={trip.endDate}
                                                        />
                                                    </span>
                                                )}
                                            </p>
                                        </div>
                                        {trip.role === "organizer" && (
                                            <span className="q-tag q-tag-neutral shrink-0">Organizer</span>
                                        )}
                                    </div>
                                </Link>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </main>
    );
}

/**
 * A trip's nominal span.
 *
 * These are calendar dates, not instants — "24 Oct" is the 24th wherever you
 * read it — so they are formatted from their own parts and never pushed
 * through a timezone conversion that could shift the day.
 */
function DateRange({ start, end }: { start: string; end: string | null }) {
    const from = calendarDayLabel(start);
    const to = end && end !== start ? calendarDayLabel(end) : null;
    return <>{to ? `${from} — ${to}` : from}</>;
}
