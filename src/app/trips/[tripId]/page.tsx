/**
 * Trip overview, stage-aware.
 *
 * The overview used to show everything at every stage: setup, four stat
 * cards, the timeline, cost, activities, map and roster, whether the group
 * was still deciding or already home. It now reads where the trip is
 * (`deriveStage` in `src/lib/stage.ts`) and leads with what that stage needs:
 *
 *   forming        who is in, the deadline, the date poll
 *   booking        who has booked, the window, what it costs each person
 *   on-the-ground  who is here now, who lands or leaves today, today's plan
 *   wrap-up        what you owe or are owed, and settle-up
 *
 * Under the stage card sits the You card (your arrival, cost, money and
 * to-dos) and then the presence timeline, full width, with the group's
 * scheduled activities on it. The roster that used to close the page moved
 * to the sidebar, which every screen shows.
 *
 * This page is composition. Overlap, burden, settle-up and quorum come from
 * their tested solvers; nothing here computes a window or divides money
 * (invariant 1). Every instant is converted here, server-side, in the trip's
 * destination zone (invariant 2). Membership is enforced by the layout and
 * again by each data function (invariant 5).
 */

import Link from "next/link";
import { CalendarDays, MapPin, UserPlus, Users } from "lucide-react";
import { getTripContext } from "@/lib/trips";
import { buildTimeline, listJourneys } from "@/lib/journeys";
import { axisPct } from "@/lib/timeline";
import { listLodging } from "@/lib/lodging";
import { listExpenses, toBurdenExpenses } from "@/lib/expenses";
import { listSettlements } from "@/lib/settlements";
import { toSettlementInputs } from "@/lib/balance";
import { simplifyDebts } from "@/lib/burden";
import { moneyPosition, viewerNetCents } from "@/lib/trip-status";
import { recentShrink, relativeTime } from "@/lib/changes";
import { loadQuorum } from "@/lib/commitment";
import { listActivities } from "@/lib/activities";
import { activityIconName } from "@/lib/activity-kinds";
import { buildCostModel } from "@/lib/overview";
import { deriveStage, myTodos, stageSteps, type TripStage } from "@/lib/stage";
import { readClock } from "@/lib/clock";
import {
    calendarDayLabel,
    dateTime,
    deadlineStatus,
    duration,
    inZone,
    money,
    zoneAbbrev,
} from "@/lib/format";
import { PresenceTimeline, type TimelinePlan } from "@/components/PresenceTimeline";
import { Avatar } from "@/components/Avatar";
import { TripStats } from "@/components/TripStats";
import { CostPerPersonCard } from "@/components/CostPerPersonCard";
import { UpcomingCard } from "@/components/UpcomingCard";
import { StandingShrinkBanner } from "@/components/StandingShrinkBanner";
import { PickDatesCard } from "@/components/PickDatesCard";
import { OnboardingSection } from "@/components/OnboardingSection";
import { ExampleBanner } from "@/components/ExampleTrip";
import { isExampleCode } from "@/lib/example-seed";
import { TripMapSection } from "@/components/places/TripMapSection";
import {
    StageCard,
    StageTrack,
    YouCard,
    type StageCardModel,
    type YouCardModel,
} from "@/components/StageOverview";
import type { JourneyRow } from "@/lib/timeline";

const DAY_MS = 86_400_000;

export default async function TripOverviewPage({
    params,
    searchParams,
}: {
    params: Promise<{ tripId: string }>;
    searchParams: Promise<{ created?: string; joined?: string }>;
}) {
    const { tripId } = await params;
    const { created, joined } = await searchParams;

    const [
        { trip, members, user, membership },
        { journeys },
        { rows: lodgingRows },
        { rows: expenseRows, roster },
        activityResult,
        settlementRows,
    ] = await Promise.all([
        getTripContext(tripId),
        listJourneys(tripId),
        listLodging(tripId),
        listExpenses(tripId),
        listActivities(tripId),
        listSettlements(tripId),
    ]);

    const zone = trip.destinationTimezone;
    // One instant per request, read in a data function (react-hooks/purity).
    const now = readClock();
    const today = inZone(now, zone, "yyyy-MM-dd");

    const timeline = buildTimeline(journeys, zone);
    const burdenExpenses = toBurdenExpenses(expenseRows, roster);
    const cost = buildCostModel(members, journeys, lodgingRows, burdenExpenses);
    const quorum = await loadQuorum(tripId, members);
    const shrink = await recentShrink(tripId, timeline?.overlap.window?.hours ?? 0);

    const deadline = trip.decisionDeadline
        ? {
              short: inZone(trip.decisionDeadline, zone, "d MMM"),
              ...deadlineStatus(trip.decisionDeadline, now),
              quorumMet: quorum.model.met,
          }
        : null;

    /* --- Stage ------------------------------------------------------------ */

    const arrivals = journeys.flatMap((j) => (j.arrival ? [j.arrival.datetimeUtc.getTime()] : []));
    const departures = journeys.flatMap((j) =>
        j.departure ? [j.departure.datetimeUtc.getTime()] : [],
    );
    const stage = deriveStage({
        startDate: trip.startDate,
        endDate: trip.endDate,
        today,
        nowMs: now,
        quorumMet: quorum.view.met,
        committedCount: quorum.view.committedCount,
        firstArrivalMs: arrivals.length ? Math.min(...arrivals) : null,
        lastDepartureMs: departures.length ? Math.max(...departures) : null,
    });

    /* --- Money, the viewer's side ---------------------------------------- */

    // The same two solver steps settle-up runs: shares, then recorded
    // repayments. Membership-keyed on both sides (see the balance page seam).
    const settlements = toSettlementInputs(settlementRows, roster);
    const myNet = viewerNetCents(burdenExpenses, membership.id, settlements);
    const myMoney = moneyPosition(myNet, trip.currency, burdenExpenses.length > 0);
    const { transfers } = simplifyDebts(burdenExpenses, settlements);
    const transferCount = transfers.length;
    const memberById = new Map(members.map((m) => [m.membershipId, m]));
    const transferRows = transfers.map((tr) => ({
        from: memberById.get(tr.fromMemberId),
        to: memberById.get(tr.toMemberId),
        amount: money(tr.amountCents, { currency: trip.currency }),
        mine: tr.fromMemberId === membership.id || tr.toMemberId === membership.id,
    }));

    /* --- Activities ------------------------------------------------------- */

    const live = activityResult.rows.filter((a) => a.status !== "cancelled");
    const timed = live
        .filter((a) => a.startsAtUtc)
        .sort((a, b) => a.startsAtUtc!.getTime() - b.startsAtUtc!.getTime());

    const plans: TimelinePlan[] = timeline
        ? timed.flatMap((a) => {
              const pct = axisPct(timeline, a.startsAtUtc!.getTime());
              return pct === null
                  ? []
                  : [
                        {
                            id: a.id,
                            title: a.title,
                            when: inZone(a.startsAtUtc!, zone, "EEE h:mmaaa"),
                            pct,
                            href: `/trips/${trip.id}/activities`,
                        },
                    ];
          })
        : [];

    const upcoming = [...timed.filter((a) => a.startsAtUtc!.getTime() >= now), ...live.filter((a) => !a.startsAtUtc)]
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

    /* --- Cards ------------------------------------------------------------ */

    const window = timeline?.overlap.window ?? null;
    const zoneLabel = zoneAbbrev(
        window?.start ?? journeys.find((j) => j.arrival)?.arrival?.datetimeUtc ?? new Date(0),
        zone,
    );
    const windowRange = window
        ? `${inZone(window.start, zone, "EEE h:mmaaa")} — ${inZone(window.end, zone, "EEE h:mmaaa")}`
        : null;

    const viewer = members.find((m) => m.userId === user.id);
    const organizer = members.find((m) => m.role === "organizer");
    const viewerIsOrganizer = organizer?.userId === user.id;
    const myJourney = journeys.find((j) => j.userId === user.id);
    const myLodging = lodgingRows.find((l) => l.userId === user.id);
    const myCost = cost.rows.find((r) => r.membershipId === membership.id);

    const stageCard = buildStageCard({
        stage,
        tripId: trip.id,
        total: quorum.view.total,
        committed: quorum.view.committedCount,
        pledged: quorum.view.pledgeCount,
        out: quorum.view.outCount,
        met: quorum.view.met,
        viewerState: viewer?.commitmentState ?? "interested",
        hasDates: Boolean(trip.startDate),
        startDate: trip.startDate,
        endDate: trip.endDate,
        today,
        deadline,
        memberCount: members.length,
        windowHours: window?.hours ?? null,
        windowRange,
        spread: cost.hasAnyCost ? money(cost.spreadCents, { currency: trip.currency }) : null,
        hasJourney: Boolean(myJourney?.arrival || myJourney?.departure),
        journeys,
        now,
        zone,
        todaysPlans: timed
            .filter((a) => inZone(a.startsAtUtc!, zone, "yyyy-MM-dd") === today)
            .map((a) => ({
                title: a.title,
                atMs: a.startsAtUtc!.getTime(),
                time: inZone(a.startsAtUtc!, zone, "h:mmaaa"),
            })),
        myMoney,
        transferCount,
        totalTrip: money(cost.burden.totalCents, { currency: trip.currency }),
    });

    const you: YouCardModel = {
        tripId: trip.id,
        name: viewer?.displayName ?? user.displayName,
        colorIndex: viewer?.colorIndex ?? membership.colorIndex,
        commitmentLabel: commitmentWords(viewer?.commitmentState ?? "interested"),
        arrive: myJourney?.arrival
            ? {
                  when: inZone(myJourney.arrival.datetimeUtc, zone, "EEE d MMM, h:mmaaa"),
                  from: myJourney.arrival.origin,
              }
            : null,
        leave: myJourney?.departure
            ? { when: inZone(myJourney.departure.datetimeUtc, zone, "EEE d MMM, h:mmaaa") }
            : null,
        cost:
            myCost && myCost.totalCents > 0
                ? money(myCost.totalCents, { currency: trip.currency })
                : null,
        average:
            cost.hasAnyCost && members.length > 1
                ? money(cost.burden.averageCents, { currency: trip.currency })
                : null,
        money: myMoney,
        todos: myTodos({
            stage,
            hasJourney: Boolean(myJourney?.arrival || myJourney?.departure),
            journeyComplete: Boolean(myJourney?.arrival && myJourney?.departure),
            journeyMissingCost: Boolean(myJourney?.missingCost),
            hasLodging: Boolean(myLodging?.lodging),
            commitment: viewer?.commitmentState ?? "interested",
            owesCents: Math.max(0, -myNet),
        }).map((t) => ({
            id: t.id,
            label: t.label,
            href: t.id === "commit" ? "#quorum" : `/trips/${trip.id}${t.segment ? `/${t.segment}` : ""}`,
        })),
    };

    const statCards: Record<TripStage, ("window" | "quorum" | "spread" | "deadline")[]> = {
        forming: timeline ? ["quorum", "deadline", "window"] : ["quorum", "deadline"],
        booking: ["quorum", "window", "spread"],
        "on-the-ground": [],
        "wrap-up": [],
    };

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
                                {/* Keeps the poll (and reopening it) reachable once dates are set. */}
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
                    <StageTrack steps={stageSteps(stage)} />
                </div>

                {viewerIsOrganizer && (
                    // Phones already have invite in the top bar; here it would
                    // take a whole row.
                    <Link
                        href={`/trips/${trip.id}/invite`}
                        className="q-btn q-btn-secondary max-sm:hidden"
                    >
                        <UserPlus size={17} strokeWidth={1.75} aria-hidden="true" />
                        Invite
                    </Link>
                )}
            </div>

            {!trip.startDate && <PickDatesCard tripId={trip.id} />}
            <OnboardingSection
                trip={trip}
                members={members}
                journeys={journeys}
                lodging={lodgingRows}
                viewerUserId={user.id}
            />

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

            {/* ===== Where the trip is, and where you are in it ===== */}
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1.7fr)_minmax(300px,1fr)] items-start mb-6">
                <StageCard model={stageCard} />
                <YouCard model={you} />
            </div>

            {/* ===== The timeline, full width ===== */}
            {timeline ? (
                <PresenceTimeline
                    model={timeline}
                    timezoneLabel={`${trip.destination} · ${zoneLabel}`}
                    plans={plans}
                    unplacedPlans={live.length - plans.length}
                    plansHref={`/trips/${trip.id}/activities`}
                    nowPct={stage === "on-the-ground" ? axisPct(timeline, now) : null}
                    action={
                        <Link
                            href={`/trips/${trip.id}/journeys`}
                            className="text-[13px] font-medium text-[var(--primary)] hover:underline underline-offset-4"
                        >
                            Journeys
                        </Link>
                    }
                />
            ) : (
                <EmptyTimeline tripId={trip.id} memberCount={members.length} />
            )}

            {/* ===== What this stage needs underneath ===== */}
            {statCards[stage].length > 0 && (
                <div className="mt-6">
                    <TripStats
                        tripId={trip.id}
                        timeline={timeline}
                        quorum={quorum.view}
                        shortfallIsAttributable={quorum.shortfallIsAttributable}
                        cost={cost}
                        currency={trip.currency}
                        memberCount={members.length}
                        windowRange={windowRange}
                        deadline={deadline}
                        cards={statCards[stage]}
                    />
                </div>
            )}

            {stage !== "forming" && (
                <div className="grid gap-6 lg:grid-cols-2 items-start mt-6">
                    <CostPerPersonCard tripId={trip.id} cost={cost} currency={trip.currency} />
                    {stage !== "wrap-up" ? (
                        <UpcomingCard tripId={trip.id} activities={upcoming} />
                    ) : (
                        <WhoPaysWhom tripId={trip.id} rows={transferRows} />
                    )}
                </div>
            )}

            {stage !== "wrap-up" && <TripMapSection tripId={trip.id} />}

            {members.length === 1 && (
                <div className="q-dashed mt-6 p-6 text-center">
                    <p className="text-[14px] font-medium">Just you so far</p>
                    <p className="q-caption mt-1.5">
                        {viewerIsOrganizer
                            ? "Send the invite link to get the group in."
                            : "The others will show up here as they join."}
                    </p>
                    {viewerIsOrganizer && (
                        <Link href={`/trips/${trip.id}/invite`} className="q-btn q-btn-primary mt-4">
                            <UserPlus size={18} strokeWidth={1.75} aria-hidden="true" />
                            Invite people
                        </Link>
                    )}
                </div>
            )}
        </>
    );
}

/* --- Stage card copy ------------------------------------------------------- */

/**
 * The stage card's words. The app reports, it does not editorialize
 * (PRODUCT.md, voice): every line is a count, a time or a name, and the one
 * action is the next useful step for this reader at this stage.
 */
function buildStageCard(d: {
    stage: TripStage;
    tripId: string;
    total: number;
    committed: number;
    pledged: number;
    out: number;
    met: boolean;
    viewerState: "interested" | "pledged" | "committed" | "out";
    hasDates: boolean;
    startDate: string | null;
    endDate: string | null;
    today: string;
    deadline: { short: string; state: "upcoming" | "today" | "passed"; days: number } | null;
    memberCount: number;
    windowHours: number | null;
    windowRange: string | null;
    spread: string | null;
    hasJourney: boolean;
    journeys: JourneyRow[];
    now: number;
    zone: string;
    todaysPlans: { title: string; atMs: number; time: string }[];
    myMoney: { text: string; kind: "owe" | "owed" | "square" | "none" };
    transferCount: number;
    totalTrip: string;
}): StageCardModel {
    const t = `/trips/${d.tripId}`;
    const undecided = Math.max(0, d.total - d.committed - d.pledged - d.out);
    const base: StageCardModel = {
        stage: d.stage,
        headline: "",
        detail: null,
        facts: [],
        action: null,
        secondary: null,
        people: [],
        peopleLabel: null,
    };

    if (d.stage === "forming") {
        const deadlineLine = d.deadline
            ? d.deadline.state === "upcoming"
                ? `The group decides by ${d.deadline.short}, ${d.deadline.days} days from now.`
                : d.deadline.state === "today"
                  ? `The group decides today.`
                  : `The decision deadline, ${d.deadline.short}, has passed.`
            : "No decision deadline is set.";
        return {
            ...base,
            headline: d.met
                ? "Enough people are in. Next, the dates."
                : `${d.committed + d.pledged} of ${d.total} ${d.total === 1 ? "is" : "are"} in or pledged.`,
            detail: d.hasDates ? deadlineLine : `${deadlineLine} Dates are still open.`,
            facts: [
                { label: "Booked", value: String(d.committed) },
                { label: "Pledged", value: String(d.pledged) },
                { label: "Undecided", value: String(undecided) },
                ...(d.out > 0 ? [{ label: "Out", value: String(d.out) }] : []),
            ],
            action:
                d.viewerState === "interested"
                    ? { href: "#quorum", label: "Say whether you're in" }
                    : !d.hasDates
                      ? { href: `${t}/dates`, label: "Open the date poll" }
                      : d.memberCount < 3
                        ? { href: `${t}/invite`, label: "Invite people" }
                        : null,
            secondary:
                d.viewerState === "interested" && !d.hasDates
                    ? { href: `${t}/dates`, label: "Date poll" }
                    : null,
        };
    }

    if (d.stage === "booking") {
        const startsIn = d.startDate ? daysBetween(d.today, d.startDate) : null;
        return {
            ...base,
            headline: `${d.committed} of ${d.total} have booked.`,
            detail:
                d.windowHours !== null && d.windowRange
                    ? `Everyone is together for ${duration(d.windowHours)}, ${d.windowRange}.`
                    : "The window appears once everyone has added both legs of their journey.",
            facts: [
                ...(startsIn !== null
                    ? [{ label: "Trip starts", value: startsIn === 1 ? "Tomorrow" : `In ${startsIn} days` }]
                    : []),
                ...(d.spread ? [{ label: "Cost spread", value: d.spread, href: `${t}/balance` }] : []),
            ],
            action:
                d.viewerState !== "committed" && d.viewerState !== "out"
                    ? { href: "#quorum", label: "Mark yourself booked" }
                    : !d.hasJourney
                      ? { href: `${t}/journeys`, label: "Add your journey" }
                      : { href: `${t}/activities`, label: "Plan what to do" },
            secondary: d.hasJourney ? null : { href: `${t}/journeys`, label: "Paste a confirmation" },
        };
    }

    if (d.stage === "on-the-ground") {
        const first = (n: string) => n.trim().split(/\s+/)[0] || n;
        const here = d.journeys.filter(
            (j) =>
                j.arrival &&
                j.arrival.datetimeUtc.getTime() <= d.now &&
                (!j.departure || j.departure.datetimeUtc.getTime() > d.now),
        );
        const onDay = (s: JourneyRow["arrival"]) =>
            s !== null && inZone(s.datetimeUtc, d.zone, "yyyy-MM-dd") === d.today;
        const arriving = d.journeys.filter(
            (j) => onDay(j.arrival) && j.arrival!.datetimeUtc.getTime() > d.now,
        );
        const leaving = d.journeys.filter((j) => onDay(j.departure));
        const next = d.todaysPlans.find((p) => p.atMs >= d.now);
        const dayNumber = d.startDate ? daysBetween(d.startDate, d.today) + 1 : null;
        const dayCount =
            d.startDate && d.endDate ? daysBetween(d.startDate, d.endDate) + 1 : null;

        return {
            ...base,
            headline:
                dayNumber && dayCount && dayNumber >= 1 && dayNumber <= dayCount
                    ? `Day ${dayNumber} of ${dayCount}. ${here.length} of ${d.total} are here.`
                    : `${here.length} of ${d.total} are here.`,
            detail: next
                ? `Next today: ${next.title} at ${next.time}.`
                : d.todaysPlans.length > 0
                  ? "Nothing else is scheduled for today."
                  : "Nothing is scheduled for today.",
            // Who arrives and leaves today is the people row below, by
            // name; a count here would say it twice.
            facts: [
                { label: "Plans today", value: String(d.todaysPlans.length), href: `${t}/activities` },
            ],
            people: [
                ...arriving.map((j) => ({
                    name: first(j.displayName),
                    colorIndex: j.colorIndex,
                    note: `lands ${inZone(j.arrival!.datetimeUtc, d.zone, "h:mmaaa")}`,
                })),
                ...leaving.map((j) => ({
                    name: first(j.displayName),
                    colorIndex: j.colorIndex,
                    note: `leaves ${inZone(j.departure!.datetimeUtc, d.zone, "h:mmaaa")}`,
                })),
            ],
            peopleLabel: arriving.length || leaving.length ? "Today" : null,
            action: { href: `${t}/activities`, label: "Today's plan" },
            secondary: arriving.length ? { href: `${t}/journeys`, label: "Airport pickups" } : null,
        };
    }

    // Wrap-up.
    return {
        ...base,
        headline:
            d.myMoney.kind === "none"
                ? "The trip is over. No shared expenses were logged."
                : d.myMoney.kind === "square"
                  ? "The trip is over and you're all square."
                  : `The trip is over. ${d.myMoney.text}.`,
        detail:
            d.transferCount > 0
                ? `${d.transferCount} ${d.transferCount === 1 ? "payment settles" : "payments settle"} the whole trip.`
                : d.myMoney.kind === "none"
                  ? null
                  : "Every balance is settled.",
        // The payment count is already in the sentence above.
        facts: [{ label: "Whole trip cost", value: d.totalTrip, href: `${t}/balance` }],
        action: d.transferCount > 0 ? { href: `${t}/balance`, label: "Settle up" } : null,
        secondary: { href: `${t}/expenses`, label: "All expenses" },
    };
}

/** Whole days from one calendar date to another, "yyyy-MM-dd". No zones involved. */
function daysBetween(from: string, to: string): number {
    const ms = (s: string) => {
        const [y, m, d] = s.split("-").map(Number);
        return Date.UTC(y, m - 1, d);
    };
    return Math.round((ms(to) - ms(from)) / DAY_MS);
}

function commitmentWords(state: "interested" | "pledged" | "committed" | "out") {
    if (state === "committed") return "Booked";
    if (state === "pledged") return "Pledged, booking if enough others do";
    if (state === "out") return "Not coming";
    return "Undecided";
}

/**
 * Wrap-up: the simplified transfers that settle the trip, straight from
 * `simplifyDebts` (the same call settle-up makes, invariant 3). The reader's
 * own rows are marked in words, not only weight.
 */
function WhoPaysWhom({
    tripId,
    rows,
}: {
    tripId: string;
    rows: {
        from: { displayName: string; colorIndex: number } | undefined;
        to: { displayName: string; colorIndex: number } | undefined;
        amount: string;
        mine: boolean;
    }[];
}) {
    const first = (n?: string) => (n ? n.trim().split(/\s+/)[0] || n : "A former member");
    return (
        <section className="q-card p-5 sm:p-6" aria-labelledby="who-pays-heading">
            <div className="flex items-center justify-between gap-4 mb-4">
                <h2 id="who-pays-heading" className="q-card-title">
                    Who pays whom
                </h2>
                <Link
                    href={`/trips/${tripId}/balance`}
                    className="text-[13px] font-medium text-[var(--primary)] hover:underline underline-offset-4"
                >
                    Settle up
                </Link>
            </div>
            {rows.length === 0 ? (
                <p className="q-caption">Nobody owes anybody. Every balance is settled.</p>
            ) : (
                <ul className="flex flex-col divide-y divide-[var(--border)]">
                    {rows.map((r, i) => (
                        <li key={i} className="flex items-center gap-3 py-2.5 text-[14px]">
                            {r.from && <Avatar name={r.from.displayName} colorIndex={r.from.colorIndex} size="sm" decorative />}
                            <span className="min-w-0 flex-1">
                                <span className="font-medium">{first(r.from?.displayName)}</span>
                                <span className="text-[var(--text-muted)]"> pays </span>
                                <span className="font-medium">{first(r.to?.displayName)}</span>
                                {r.mine && <span className="q-tag q-tag-parsed ml-2">You</span>}
                            </span>
                            <span className="font-semibold tabular">{r.amount}</span>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}

/**
 * The timeline's place before anyone has entered a journey. Holds the same
 * full-width slot so the page does not reflow when the first flight lands.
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
