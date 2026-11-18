/**
 * The example trip the landing page computes on.
 *
 * Six friends, five cities, one con. Every figure the landing page shows is an
 * output of the real solvers run on these inputs, never a number typed into
 * JSX: `buildTimeline` and `solveOverlap` for the window, `computeBurden`
 * through `buildCostModel` for what it cost, `buildQuorumModel` for pledges.
 * If a solver changes, the landing page changes with it.
 *
 * The trip exists in two versions that differ in one fact: Maya rebooked her
 * return flight from Sunday evening to Saturday night, for a higher fare. The
 * hero's toggle switches between them, which is the shrink warning and the
 * burden spread both moving because of one real-world change.
 *
 * Pure: no database, no clock. `scripts/seed-demo.ts` seeds the same people
 * so the screenshots of the real app and this page agree.
 *
 * Invariant 1: cents throughout. Invariant 2: instants are UTC and rendered
 * in the destination zone, passed explicitly.
 */

import { buildBurdenChart, firstNameOf, type BalancePerson, type BurdenChartModel } from "./balance";
import { computeBurden, type ExpenseInput } from "./burden";
import { duration, inZone, money } from "./format";
import type { MemberLodging } from "./lodging-kinds";
import { buildCostModel, type CostModel } from "./overview";
import { buildQuorumModel, publicQuorumView, type CommitmentState, type PublicQuorumView } from "./quorum";
import {
    buildTimeline,
    dropOneRows,
    pickupSuggestions,
    type DropOneRow,
    type JourneyRow,
    type PickupSuggestion,
    type SegmentRow,
    type TimelineModel,
} from "./timeline";
import type { TripMember } from "./trips";

export const EXAMPLE_TRIP = {
    name: "Kumoricon 2026",
    destination: "Portland",
    timezone: "America/Los_Angeles",
    zoneLabel: "Portland · PST",
} as const;

export type ExampleVariant = "original" | "rebooked";

export interface ExamplePerson {
    id: string;
    name: string;
    /** How they would describe where they come from. */
    from: string;
    carrier: string;
    arrive: string;
    arriveAt: string;
    leave: Record<ExampleVariant, string>;
    fareCents: Record<ExampleVariant, number>;
    hotelCents: number | null;
    commitment: CommitmentState;
    pledge: number | null;
}

/*
 * Portland is on PST (UTC-8) by mid-November: every instant is local time plus
 * eight hours. Liz arrives last, Fri 1:00pm. Jae leaves first on the original
 * plan (Sun 2:00pm, a 49h window); Maya's rebooked flight leaves Sat 9:00pm,
 * which cuts it to 32h.
 */
const PEOPLE: ExamplePerson[] = [
    {
        id: "ex-sam",
        name: "Sam Ortiz",
        from: "Seattle",
        carrier: "Amtrak Cascades",
        arrive: "2026-11-13T00:00:00Z",
        arriveAt: "Union Station",
        leave: { original: "2026-11-16T02:00:00Z", rebooked: "2026-11-16T02:00:00Z" },
        fareCents: { original: 6800, rebooked: 6800 },
        hotelCents: null,
        commitment: "committed",
        pledge: null,
    },
    {
        id: "ex-maya",
        name: "Maya Chen",
        from: "Manila",
        carrier: "Philippine Airlines",
        arrive: "2026-11-13T07:40:00Z",
        arriveAt: "PDX",
        leave: { original: "2026-11-16T03:00:00Z", rebooked: "2026-11-15T05:00:00Z" },
        fareCents: { original: 106000, rebooked: 114000 },
        hotelCents: 38400,
        commitment: "interested",
        pledge: null,
    },
    {
        id: "ex-alex",
        name: "Alex Lee",
        from: "Chicago",
        carrier: "United",
        arrive: "2026-11-13T17:15:00Z",
        arriveAt: "PDX",
        leave: { original: "2026-11-16T00:00:00Z", rebooked: "2026-11-16T00:00:00Z" },
        fareCents: { original: 41200, rebooked: 41200 },
        hotelCents: null,
        commitment: "pledged",
        pledge: 3,
    },
    {
        id: "ex-jae",
        name: "Jae Park",
        from: "Toronto",
        carrier: "Air Canada",
        arrive: "2026-11-13T18:05:00Z",
        arriveAt: "PDX",
        leave: { original: "2026-11-15T22:00:00Z", rebooked: "2026-11-15T22:00:00Z" },
        fareCents: { original: 52000, rebooked: 52000 },
        hotelCents: null,
        commitment: "pledged",
        pledge: 3,
    },
    {
        id: "ex-noah",
        name: "Noah Walsh",
        from: "Vancouver",
        carrier: "FlixBus",
        arrive: "2026-11-13T19:00:00Z",
        arriveAt: "Union Station",
        leave: { original: "2026-11-16T00:00:00Z", rebooked: "2026-11-16T00:00:00Z" },
        fareCents: { original: 5400, rebooked: 5400 },
        hotelCents: null,
        commitment: "pledged",
        pledge: 4,
    },
    {
        id: "ex-liz",
        name: "Liz Brooks",
        from: "San Francisco",
        carrier: "Driving",
        arrive: "2026-11-13T21:00:00Z",
        arriveAt: "Portland",
        leave: { original: "2026-11-16T01:00:00Z", rebooked: "2026-11-16T01:00:00Z" },
        fareCents: { original: 9600, rebooked: 9600 },
        hotelCents: null,
        commitment: "committed",
        pledge: null,
    },
];

/** The landing page's people and expenses, for `example-seed.ts` to build a real trip from. */
export const EXAMPLE_PEOPLE: readonly ExamplePerson[] = PEOPLE;

const ALL = PEOPLE.map((p) => p.id);
const EXCEPT_MAYA = ALL.filter((id) => id !== "ex-maya");

/** Maya has her own hotel, so the Airbnb is split five ways, not six. */
const EXPENSES: ExpenseInput[] = [
    expense("ex-airbnb", "ex-sam", 114000, EXCEPT_MAYA),
    expense("ex-groceries", "ex-liz", 14260, ALL),
    expense("ex-dinner", "ex-alex", 23600, ALL),
    expense("ex-uber", "ex-jae", 4840, ["ex-alex", "ex-jae"]),
];

export const EXAMPLE_EXPENSES: readonly ExpenseInput[] = EXPENSES;

/** Whose pledge the landing page reads from. A reader only ever sees their own. */
const VIEWER = "ex-alex";

/* --- Model --------------------------------------------------------------- */

export interface ExampleBoardRow {
    id: string;
    name: string;
    firstName: string;
    colorIndex: number;
    from: string;
    carrier: string;
    lands: string;
    leaves: string;
    /** All-in cost to this person: travel + own lodging + shared share. */
    totalCents: number;
    isLastToArrive: boolean;
    isFirstToLeave: boolean;
}

export interface ExampleEvenRow {
    person: BalancePerson;
    sharedCents: number;
}

export interface ExampleModel {
    variant: ExampleVariant;
    /** Ranked by landing time, as an arrivals board reads. */
    board: ExampleBoardRow[];
    windowHours: number | null;
    windowLabel: string | null;
    windowRange: string | null;
    timeline: TimelineModel;
    cost: CostModel;
    burden: BurdenChartModel;
    /** What a shared-expense app sees: shared costs only, split as entered. */
    evenSplit: ExampleEvenRow[];
    evenSpreadCents: number;
    pickups: PickupSuggestion[];
    dropOne: DropOneRow[];
    quorum: PublicQuorumView;
    viewerPledge: number | null;
}

export function buildExampleModel(variant: ExampleVariant): ExampleModel {
    const members = toMembers();
    const journeys = toJourneys(variant);
    const lodging = toLodging(members);

    const timeline = buildTimeline(journeys, EXAMPLE_TRIP.timezone);
    if (!timeline) throw new Error("The example trip has no journeys");

    const cost = buildCostModel(members, journeys, lodging, EXPENSES);
    const people = new Map<string, BalancePerson>(
        members.map((m) => [
            m.membershipId,
            {
                membershipId: m.membershipId,
                displayName: m.displayName,
                firstName: firstNameOf(m.displayName),
                colorIndex: m.colorIndex,
                isViewer: false,
            },
        ]),
    );
    const burden = buildBurdenChart(cost.burden, people);

    // The same expenses with nobody's travel or lodging: all a shared-expense
    // app can know about.
    const sharedOnly = computeBurden(
        members.map((m) => ({ memberId: m.membershipId, travelCents: 0, lodgingCents: 0 })),
        EXPENSES,
    );
    const evenSplit = sharedOnly.rows.map((r) => ({
        person: people.get(r.memberId)!,
        sharedCents: r.sharedCents,
    }));

    const { overlap } = timeline;
    const totals = new Map(cost.burden.rows.map((r) => [r.memberId, r.totalCents]));
    const zone = EXAMPLE_TRIP.timezone;

    const board: ExampleBoardRow[] = PEOPLE.map((p, i) => ({ p, colorIndex: i + 1 }))
        .sort((a, b) => Date.parse(a.p.arrive) - Date.parse(b.p.arrive))
        .map(({ p, colorIndex }) => ({
            id: p.id,
            name: p.name,
            firstName: firstNameOf(p.name),
            colorIndex,
            from: p.from,
            carrier: p.carrier,
            lands: inZone(new Date(p.arrive), zone, "EEE h:mmaaa"),
            leaves: inZone(new Date(p.leave[variant]), zone, "EEE h:mmaaa"),
            totalCents: totals.get(p.id) ?? 0,
            isLastToArrive: overlap.lastToArrive === p.id,
            isFirstToLeave: overlap.firstToLeave === p.id,
        }));

    const quorumModel = buildQuorumModel(
        PEOPLE.map((p) => ({ memberId: p.id, state: p.commitment, thresholdCount: p.pledge })),
    );

    const window = overlap.window;

    return {
        variant,
        board,
        windowHours: window?.hours ?? null,
        windowLabel: window ? duration(window.hours) : null,
        windowRange: window
            ? `${inZone(window.start, zone, "EEE h:mmaaa")} → ${inZone(window.end, zone, "EEE h:mmaaa")}`
            : null,
        timeline,
        cost,
        burden,
        evenSplit,
        evenSpreadCents: sharedOnly.spreadCents,
        pickups: pickupSuggestions(journeys),
        dropOne: dropOneRows(overlap, journeys),
        quorum: publicQuorumView(quorumModel, VIEWER),
        viewerPledge: PEOPLE.find((p) => p.id === VIEWER)?.pledge ?? null,
    };
}

/** "$1,242.02" — re-exported so landing components format through one place. */
export { money };

/* --- Inputs -------------------------------------------------------------- */

function expense(id: string, payerId: string, amountCents: number, sharers: string[]): ExpenseInput {
    return { id, payerId, amountCents, shares: sharers.map((userId) => ({ userId, weight: 1 })) };
}

function toMembers(): TripMember[] {
    return PEOPLE.map((p, i) => ({
        membershipId: p.id,
        userId: p.id,
        displayName: p.name,
        email: `${p.id}@example.invalid`,
        avatarUrl: null,
        role: i === 0 ? "organizer" : "member",
        commitmentState: p.commitment,
        colorIndex: i + 1,
    }));
}

function toJourneys(variant: ExampleVariant): JourneyRow[] {
    return PEOPLE.map((p, i) => {
        const segment = (kind: "arrival" | "departure", at: string, costCents: number | null): SegmentRow => ({
            id: `${p.id}-${kind}`,
            membershipId: p.id,
            kind,
            datetimeUtc: new Date(at),
            origin: kind === "arrival" ? p.from : p.arriveAt,
            destination: kind === "arrival" ? p.arriveAt : p.from,
            carrier: p.carrier,
            confirmationCode: null,
            costCents,
            parsedFromText: null,
        });

        return {
            membershipId: p.id,
            userId: p.id,
            displayName: p.name,
            colorIndex: i + 1,
            homeTimezone: EXAMPLE_TRIP.timezone,
            arrival: segment("arrival", p.arrive, p.fareCents[variant]),
            departure: segment("departure", p.leave[variant], null),
            totalCostCents: p.fareCents[variant],
            missingCost: false,
        };
    });
}

function toLodging(members: TripMember[]): MemberLodging[] {
    return members.map((m) => {
        const person = PEOPLE.find((p) => p.id === m.membershipId)!;
        return {
            membershipId: m.membershipId,
            userId: m.userId,
            displayName: m.displayName,
            colorIndex: m.colorIndex,
            lodging: {
                id: `${m.membershipId}-lodging`,
                membershipId: m.membershipId,
                displayName: m.displayName,
                colorIndex: m.colorIndex,
                kind: person.hotelCents === null ? "shared" : "hotel",
                costCents: person.hotelCents,
                nights: person.hotelCents === null ? null : 2,
                notes: null,
            },
        };
    });
}
