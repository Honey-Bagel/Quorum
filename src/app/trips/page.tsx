/**
 * Trip list — where a signed-in user lands.
 *
 * Each card says, in words with an icon, where the trip stands for the viewer:
 * quorum, the decision deadline, their money position and what they still have
 * to add. Active and archived trips are separate; archived ones are collapsed.
 */

import Link from "next/link";
import { redirect } from "next/navigation";
import {
    Archive,
    CalendarDays,
    CircleAlert,
    CircleCheck,
    Clock,
    FlaskConical,
    MapPin,
    Plus,
    UserRound,
    Users,
    Wallet,
} from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import { listTripSummaries, type TripSummary } from "@/lib/trip-list";
import { calendarDayLabel } from "@/lib/format";
import { SignOutButton } from "@/components/SignOutButton";
import { ExploreExampleButton } from "@/components/ExampleTrip";

export const metadata = { title: "Your trips · Quorum" };

export default async function TripsPage({
    searchParams,
}: {
    searchParams: Promise<{ left?: string; archived?: string; deleted?: string }>;
}) {
    if (!(await getSessionUser())) redirect("/sign-in?next=/trips");

    const [summaries, { left, archived: justArchived, deleted }] = await Promise.all([
        listTripSummaries(),
        searchParams,
    ]);

    const active = summaries.filter((t) => !t.archived);
    const archived = summaries.filter((t) => t.archived);

    return (
        <main id="main" className="q-app min-h-screen p-5 sm:p-8">
            <div className="mx-auto w-full max-w-[720px]">
                {left && (
                    <Notice title="You left the trip.">
                        Your journey, lodging and pledge went with you. Expenses you paid for
                        stayed on the trip.
                    </Notice>
                )}
                {justArchived && (
                    <Notice title="Trip archived.">
                        It is under Archived below. Unarchive it from the trip&apos;s settings.
                    </Notice>
                )}
                {deleted && <Notice title="Trip deleted.">Everything on it is gone.</Notice>}

                <div className="flex flex-wrap items-start justify-between gap-4 mb-7">
                    <div>
                        <h1 className="q-page-title">Your trips</h1>
                        <p className="q-caption mt-1.5">
                            {summaries.length === 0
                                ? "Nothing yet."
                                : `${active.length} active${
                                      archived.length > 0 ? `, ${archived.length} archived` : ""
                                  }.`}
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                        <Link href="/account" className="q-btn q-btn-quiet">
                            <UserRound size={17} strokeWidth={1.75} aria-hidden="true" />
                            Account
                        </Link>
                        <SignOutButton />
                        <Link href="/trips/new" className="q-btn q-btn-primary">
                            <Plus size={18} strokeWidth={1.75} aria-hidden="true" />
                            New trip
                        </Link>
                    </div>
                </div>

                {summaries.length === 0 ? (
                    <div className="q-dashed p-8 text-center">
                        <p className="font-semibold">No trips yet</p>
                        <p className="q-caption mt-1.5 mb-5">
                            Create one, open an invite link someone sent you, or look around an
                            example first.
                        </p>
                        <div className="flex flex-wrap items-start justify-center gap-3">
                            <Link href="/trips/new" className="q-btn q-btn-primary">
                                <Plus size={18} strokeWidth={1.75} aria-hidden="true" />
                                Create a trip
                            </Link>
                            <ExploreExampleButton />
                        </div>
                    </div>
                ) : (
                    <>
                        {active.length > 0 ? (
                            <ul className="flex flex-col gap-3">
                                {active.map((trip) => (
                                    <li key={trip.id}>
                                        <TripCard trip={trip} />
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <p className="q-caption">No active trips.</p>
                        )}

                        {archived.length > 0 && (
                            <details className="mt-8">
                                <summary className="q-caption cursor-pointer inline-flex items-center gap-2 select-none">
                                    <Archive size={15} strokeWidth={1.75} aria-hidden="true" />
                                    Archived ({archived.length})
                                </summary>
                                <ul className="flex flex-col gap-3 mt-3">
                                    {archived.map((trip) => (
                                        <li key={trip.id}>
                                            <TripCard trip={trip} />
                                        </li>
                                    ))}
                                </ul>
                            </details>
                        )}
                    </>
                )}
            </div>
        </main>
    );
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
    return (
        <div className="q-system-card mb-6" role="status">
            <span className="font-semibold">{title}</span>
            <span className="q-caption">{children}</span>
        </div>
    );
}

function TripCard({ trip }: { trip: TripSummary }) {
    const iconProps = { size: 15, strokeWidth: 1.75, "aria-hidden": true } as const;
    const MoneyIcon = trip.money.kind === "square" ? CircleCheck : Wallet;

    return (
        <Link
            href={`/trips/${trip.id}`}
            className="q-card block p-5 hover:border-[var(--border-strong)] transition-colors"
        >
            <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                    <h2 className="font-semibold text-[16px] truncate">{trip.name}</h2>
                    <p className="q-caption mt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
                        <span className="inline-flex items-center gap-1.5">
                            <MapPin {...iconProps} />
                            {trip.destination}
                        </span>
                        {trip.startDate && (
                            <span className="inline-flex items-center gap-1.5 tabular">
                                <CalendarDays {...iconProps} />
                                <DateRange start={trip.startDate} end={trip.endDate} />
                            </span>
                        )}
                    </p>
                </div>
                <span className="flex flex-wrap justify-end gap-1.5 shrink-0">
                    {trip.isExample && (
                        <span className="q-tag q-tag-neutral">
                            <FlaskConical size={12} strokeWidth={1.75} aria-hidden="true" />
                            Example
                        </span>
                    )}
                    {trip.role === "organizer" && (
                        <span className="q-tag q-tag-neutral">Organizer</span>
                    )}
                </span>
            </div>

            <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-[13px] text-[var(--text-muted)]">
                <li className="inline-flex items-center gap-1.5 tabular">
                    <Users {...iconProps} />
                    {trip.quorum.text}
                </li>
                {trip.deadline && (
                    <li className="inline-flex items-center gap-1.5 tabular">
                        <Clock {...iconProps} />
                        {trip.deadline.text}
                    </li>
                )}
                <li className="inline-flex items-center gap-1.5 tabular">
                    <MoneyIcon {...iconProps} />
                    {trip.money.text}
                </li>
                {trip.setup && (
                    <li className="inline-flex items-center gap-1.5 font-medium text-[var(--warning)]">
                        <CircleAlert {...iconProps} />
                        {trip.setup}
                    </li>
                )}
            </ul>
        </Link>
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
