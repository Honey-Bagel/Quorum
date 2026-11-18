/**
 * Trip overview — the dashboard, week 4.
 *
 * Ported from mockups/overview.html: page header, standing shrink banner, the
 * four stat cards, then a two-column grid with the presence timeline beside
 * cost-per-person and upcoming.
 *
 * This page is composition. `solveOverlap`, `buildTimeline` and `computeBurden`
 * are written and tested; nothing here computes a window or divides money. The
 * only judgement it makes is about absence — which cards can state a figure
 * today, and which have to say plainly that they cannot yet.
 *
 * Invariant 5: the layout already ran `requireMembership`, and every read here
 * runs it again through its own data function rather than trusting the caller.
 *
 * Invariant 2: every instant is converted here, server-side, in the trip's
 * destination zone. The client components receive strings they only print.
 */

import Link from "next/link";
import { CalendarDays, MapPin, UserPlus, Users } from "lucide-react";
import { getTripContext } from "@/lib/trips";
import { buildTimeline, listJourneys } from "@/lib/journeys";
import { listLodging } from "@/lib/lodging";
import { listExpenses, toBurdenExpenses } from "@/lib/expenses";
import { recentShrink, relativeTime } from "@/lib/changes";
import { loadQuorum } from "@/lib/commitment";
import { listActivities } from "@/lib/activities";
import { activityIconName } from "@/lib/activity-kinds";
import { buildCostModel } from "@/lib/overview";
import { calendarDayLabel, dateTime, deadlineStatus, inZone, zoneAbbrev } from "@/lib/format";
import { Avatar } from "@/components/Avatar";
import { PresenceTimeline } from "@/components/PresenceTimeline";
import { TripStats } from "@/components/TripStats";
import { CostPerPersonCard } from "@/components/CostPerPersonCard";
import { UpcomingCard } from "@/components/UpcomingCard";
import { StandingShrinkBanner } from "@/components/StandingShrinkBanner";
import { PickDatesCard } from "@/components/PickDatesCard";
import { OnboardingSection } from "@/components/OnboardingSection";
import { ExampleBanner } from "@/components/ExampleTrip";
import { isExampleCode } from "@/lib/example-seed";
import { TripMapSection } from "@/components/places/TripMapSection";

export default async function TripOverviewPage({
    params,
    searchParams,
}: {
    params: Promise<{ tripId: string }>;
    searchParams: Promise<{ created?: string; joined?: string }>;
}) {
    const { tripId } = await params;
    const { created, joined } = await searchParams;

    // Membership is already enforced by the layout, but every one of these
    // runs the same guard rather than assuming (invariant 5).
    const [
        { trip, members, user },
        { journeys },
        { rows: lodgingRows },
        { rows: expenseRows, roster },
        activityResult,
    ] = await Promise.all([
        getTripContext(tripId),
        listJourneys(tripId),
        listLodging(tripId),
        listExpenses(tripId),
        listActivities(tripId),
    ]);

    const zone = trip.destinationTimezone;

    const timeline = buildTimeline(journeys, zone);
    // Week 5: shared expenses now reach the burden. `toBurdenExpenses` is the
    // one place user ids become membership ids — the solver's key.
    const cost = buildCostModel(
        members,
        journeys,
        lodgingRows,
        toBurdenExpenses(expenseRows, roster),
    );
    // Week 8: the quorum solver, run server-side. `loadQuorum` returns both the
    // full model and a redacted view; only the redacted one goes to the client
    // (design doc § 4 — pledges show as a count, never as who is wavering).
    const quorum = await loadQuorum(tripId, members);

    // The banner retires itself once the window is restored, so the read needs
    // the window as it stands now to compare against.
    const shrink = await recentShrink(tripId, timeline?.overlap.window?.hours ?? 0);

    // Week 8: the deadline now resolves rather than counting down forever.
    // `deadlineStatus` reads the clock here, in the data section — not in the
    // JSX, which `react-hooks/purity` rejects even in an async Server
    // Component.
    const deadline = trip.decisionDeadline
        ? {
              short: inZone(trip.decisionDeadline, zone, "d MMM"),
              ...deadlineStatus(trip.decisionDeadline),
              quorumMet: quorum.model.met,
          }
        : null;

    // Phase 3: the Upcoming card now shows real activities. Soonest first,
    // and anything without a time sorts last — an undated idea is not
    // "upcoming", it is just an idea.
    const upcoming = activityResult.rows
        .filter((a) => a.status !== "cancelled")
        .slice()
        .sort((a, b) => {
            const at = a.startsAtUtc?.getTime() ?? Number.POSITIVE_INFINITY;
            const bt = b.startsAtUtc?.getTime() ?? Number.POSITIVE_INFINITY;
            return at - bt;
        })
        .slice(0, 3)
        .map((a) => ({
            id: a.id,
            title: a.title,
            iconName: activityIconName(a.title),
            when: a.startsAtUtc ? inZone(a.startsAtUtc, zone, "EEE d MMM, h:mmaaa") : null,
            going: a.rsvps
                .filter((r) => r.state === "going")
                .map((r) => ({ displayName: r.displayName, colorIndex: r.colorIndex })),
            goingCount: a.goingCount,
            outsideWindow: a.window.fit === "outside" || a.window.fit === "partial",
            confirmed: a.status === "confirmed",
        }));

    const organizer = members.find((m) => m.role === "organizer");
    const viewerIsOrganizer = organizer?.userId === user.id;

    const window = timeline?.overlap.window ?? null;

    // The zone abbreviation is read at an instant inside the trip, not at
    // "now": a trip in October is PDT even when the page is opened in January.
    const zoneLabel = zoneAbbrev(
        window?.start ?? journeys.find((j) => j.arrival)?.arrival?.datetimeUtc ?? new Date(0),
        zone,
    );

    return (
        <>
            {(created || joined) && (
                <div className="q-system-card mb-6" role="status">
                    <span className="font-semibold">
                        {created ? "Trip created." : `You joined ${trip.name}.`}
                    </span>
                    <span className="q-caption">
                        {created
                            ? "Invite everyone else, then add your journey."
                            : "Add your journey so the group can see the overlap."}
                    </span>
                </div>
            )}

            {isExampleCode(trip.inviteCode) && <ExampleBanner tripId={trip.id} />}

            {/* ===== Page header ===== */}
            <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
                <div className="min-w-0">
                    <h1 className="q-page-title">{trip.name}</h1>
                    <p className="q-caption mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1">
                        <span className="inline-flex items-center gap-1.5">
                            <MapPin size={15} strokeWidth={1.75} aria-hidden="true" />
                            {trip.destination}
                        </span>
                        {trip.startDate && (
                            <span className="inline-flex items-center gap-1.5 tabular">
                                <CalendarDays size={15} strokeWidth={1.75} aria-hidden="true" />
                                {calendarDayLabel(trip.startDate)}
                                {trip.endDate && trip.endDate !== trip.startDate
                                    ? ` — ${calendarDayLabel(trip.endDate)}`
                                    : ""}
                                {/* The pick-dates card disappears once dates are set;
                                    this keeps the poll (and reopening it) reachable. */}
                                <Link
                                    href={`/trips/${trip.id}/dates`}
                                    className="underline underline-offset-2 hover:text-[var(--text)]"
                                >
                                    Date poll
                                </Link>
                            </span>
                        )}
                        <span className="inline-flex items-center gap-1.5">
                            <Users size={15} strokeWidth={1.75} aria-hidden="true" />
                            {members.length} {members.length === 1 ? "member" : "members"}
                            {organizer ? ` · organized by ${organizer.displayName}` : ""}
                        </span>
                    </p>
                </div>

                <div className="flex items-center gap-3">
                    <Link href={`/trips/${trip.id}/balance`} className="q-btn q-btn-secondary">
                        Settle up
                    </Link>
                    <Link href={`/trips/${trip.id}/journeys`} className="q-btn q-btn-primary">
                        Add journey
                    </Link>
                </div>
            </div>

            {!trip.startDate && <PickDatesCard tripId={trip.id} />}
            <OnboardingSection
                trip={trip}
                members={members}
                journeys={journeys}
                lodging={lodgingRows}
                viewerUserId={user.id}
            />

            {/* ===== Standing shrink warning ===== */}
            {shrink && (
                <div className="mb-6">
                    <StandingShrinkBanner
                        tripId={trip.id}
                        shrink={{
                            id: shrink.id,
                            travellerName: shrink.travellerName,
                            changedByName: shrink.changedByName,
                            action: shrink.action,
                            beforeHours: shrink.beforeHours,
                            afterHours: shrink.afterHours,
                            relative: relativeTime(shrink.changedAt),
                            absolute: dateTime(shrink.changedAt, zone),
                        }}
                    />
                </div>
            )}

            {/* ===== Stat cards ===== */}
            <div className="mb-6">
                <TripStats
                    tripId={trip.id}
                    timeline={timeline}
                    quorum={quorum.view}
                    shortfallIsAttributable={quorum.shortfallIsAttributable}
                    cost={cost}
                    currency={trip.currency}
                    memberCount={members.length}
                    windowRange={
                        window
                            ? `${inZone(window.start, zone, "EEE h:mmaaa")} — ${inZone(
                                  window.end,
                                  zone,
                                  "EEE h:mmaaa",
                              )}`
                            : null
                    }
                    deadline={deadline}
                />
            </div>

            {/* ===== Timeline + right column ===== */}
            <div className="grid gap-6 xl:grid-cols-[minmax(0,1.55fr)_minmax(320px,1fr)] items-start">
                {timeline ? (
                    <PresenceTimeline
                        model={timeline}
                        timezoneLabel={`${trip.destination} · ${zoneLabel}`}
                    />
                ) : (
                    <EmptyTimeline tripId={trip.id} memberCount={members.length} />
                )}

                <div className="grid gap-6 content-start">
                    <CostPerPersonCard tripId={trip.id} cost={cost} currency={trip.currency} />
                    <UpcomingCard tripId={trip.id} activities={upcoming} />
                </div>
            </div>

            {/* ===== Map: destination, stays, activities, where everyone is coming from ===== */}
            <TripMapSection tripId={trip.id} />

            {/* ===== Roster ===== */}
            <section className="q-card p-5 mt-6">
                <h2 className="q-card-title">Who is in</h2>
                <ul className="flex flex-col gap-3 mt-4">
                    {members.map((m) => (
                        <li key={m.membershipId} className="flex items-center gap-3">
                            <Avatar
                                name={m.displayName}
                                colorIndex={m.colorIndex}
                                size="md"
                                decorative
                            />
                            <span className="min-w-0 flex-1">
                                <span className="block font-medium truncate">
                                    {m.displayName}
                                    {m.userId === user.id && (
                                        <span className="text-[var(--text-muted)] font-normal">
                                            {" "}
                                            (you)
                                        </span>
                                    )}
                                </span>
                                <span className="q-caption">
                                    {m.role === "organizer" ? "Organizer" : "Member"}
                                    {/* Commitment *state* is public — the group
                                        needs to know who has booked and who is
                                        out in order to plan. It is the pledge
                                        *threshold* that design doc § 4 keeps
                                        private, and that is not rendered here
                                        for anyone but the reader (see
                                        QuorumCard). */}
                                    {commitmentLabel(m.commitmentState) && (
                                        <>
                                            {" · "}
                                            {commitmentLabel(m.commitmentState)}
                                        </>
                                    )}
                                </span>
                            </span>
                        </li>
                    ))}
                </ul>

                {members.length === 1 && (
                    <p className="q-caption mt-4">
                        {viewerIsOrganizer
                            ? "Just you so far. Send the invite link to get the group in."
                            : "Just you so far."}
                    </p>
                )}
            </section>

            {members.length === 1 && (
                <div className="mt-6">
                    <Link href={`/trips/${trip.id}/invite`} className="q-btn q-btn-primary">
                        <UserPlus size={18} strokeWidth={1.75} aria-hidden="true" />
                        Invite people
                    </Link>
                </div>
            )}
        </>
    );
}

/**
 * The roster's commitment label.
 *
 * `interested` is the default on join and returns null: labelling it would put
 * a word on every member of a trip nobody has decided about yet, which says
 * nothing. The other three are real statements someone made.
 *
 * This is state only — never a threshold. See design doc § 4 and the note in
 * `src/lib/quorum.ts`.
 */
function commitmentLabel(state: "interested" | "pledged" | "committed" | "out") {
    if (state === "committed") return "Booked";
    if (state === "pledged") return "Pledged";
    if (state === "out") return "Out";
    return null;
}

/**
 * The timeline's place before anyone has entered a journey.
 *
 * Holds the same grid cell the timeline will occupy, so the page does not
 * reflow the first time a flight is added.
 */
function EmptyTimeline({ tripId, memberCount }: { tripId: string; memberCount: number }) {
    return (
        <section className="q-card p-5 sm:p-6 min-w-0" aria-labelledby="timeline-empty-heading">
            <h2 id="timeline-empty-heading" className="q-card-title">
                Who&apos;s here when
            </h2>
            <p className="q-caption mt-1.5">
                The overlap window appears here once people add their arrival and
                departure times.
            </p>

            <div className="q-dashed mt-5 p-6 text-center">
                <p className="text-[14px] font-medium">No journeys yet</p>
                <p className="q-caption mt-1.5">
                    {memberCount === 1
                        ? "Add yours, then invite the rest of the group."
                        : "Add yours to start the window."}
                </p>
                <Link href={`/trips/${tripId}/journeys`} className="q-btn q-btn-primary mt-4">
                    Add a journey
                </Link>
            </div>
        </section>
    );
}
