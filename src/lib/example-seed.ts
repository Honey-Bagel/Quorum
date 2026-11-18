/**
 * The example trip a new user can create and poke at.
 *
 * Built from the same six people and expenses the landing page computes on
 * (`example-trip.ts`), shifted into the future so the dates, the deadline and
 * the "decide in N days" copy are all live. Pure: `now` is passed in, because
 * reading the clock belongs to the server action that calls this.
 *
 * HOW AN EXAMPLE TRIP IS RECOGNISED (there is no schema column for it):
 *   - its invite code starts with `ex-`. Real codes come from an alphabet with
 *     no hyphen, so no real trip can collide;
 *   - its placeholder members are `users` rows whose email is
 *     `example+<uuid>@quorum.invalid`. `.invalid` is reserved (RFC 2606) and
 *     can never receive mail; `sendEmail` drops such addresses anyway.
 *
 * Deleting an example trip also deletes its placeholder users.
 *
 * Invariant 1: cents. Invariant 2: instants are UTC; whole-day shifts mean the
 * destination wall-clock can move an hour if the shift crosses a DST change.
 */

import { addCalendarDays } from "./format";
import { EXAMPLE_EXPENSES, EXAMPLE_PEOPLE, EXAMPLE_TRIP } from "./example-trip";
import type { CommitmentState } from "./quorum";
import type { LodgingKind } from "./lodging-kinds";

export const EXAMPLE_CODE_PREFIX = "ex-";
export const EXAMPLE_EMAIL_DOMAIN = "quorum.invalid";
export const EXAMPLE_TRIP_NAME = `Example · ${EXAMPLE_TRIP.name}`;

export function isExampleCode(code: string): boolean {
    return code.startsWith(EXAMPLE_CODE_PREFIX);
}

export function exampleEmail(userId: string): string {
    return `example+${userId}@${EXAMPLE_EMAIL_DOMAIN}`;
}

export function isExampleEmail(email: string): boolean {
    return email.trim().toLowerCase().endsWith(`@${EXAMPLE_EMAIL_DOMAIN}`);
}

const DAY = 86_400_000;

/** The landing data's first arrival, which anchors the shift. */
const BASE_ARRIVAL_MS = Date.parse("2026-11-13T00:00:00Z");
/** Local date of that first arrival and of the last departure at the destination. */
const BASE_START = "2026-11-12";
const BASE_END = "2026-11-15";

/** How far ahead the first arrival lands, and when the group has to decide by. */
const ARRIVE_IN_DAYS = 21;
const DEADLINE_IN_DAYS = 7;

/** The key of the real person who creates the trip. */
export const VIEWER_KEY = "viewer";

export interface SeedSegment {
    kind: "arrival" | "departure";
    at: Date;
    origin: string;
    destination: string;
    carrier: string;
    costCents: number | null;
}

export interface SeedPerson {
    key: string;
    /** Null for the viewer, who is a real user. */
    name: string | null;
    role: "organizer" | "member";
    colorIndex: number;
    commitment: CommitmentState;
    pledgeThreshold: number | null;
    segments: SeedSegment[];
    lodging: { kind: LodgingKind; costCents: number | null; nights: number | null } | null;
}

export interface SeedExpense {
    key: string;
    description: string;
    category: string;
    payerKey: string;
    amountCents: number;
    /** Equal split between these people. */
    sharerKeys: string[];
    occurredAt: Date;
}

export interface ExampleSeed {
    name: string;
    destination: string;
    destinationTimezone: string;
    startDate: string;
    endDate: string;
    decisionDeadline: Date;
    people: SeedPerson[];
    expenses: SeedExpense[];
}

const EXPENSE_META: Record<string, { description: string; category: string }> = {
    "ex-airbnb": { description: "Airbnb, three nights", category: "Lodging" },
    "ex-groceries": { description: "Groceries", category: "Food" },
    "ex-dinner": { description: "Group dinner", category: "Food" },
    "ex-uber": { description: "Airport ride", category: "Transport" },
};

export function buildExampleSeed(now: Date): ExampleSeed {
    const target = now.getTime() + ARRIVE_IN_DAYS * DAY;
    const shiftDays = Math.max(0, Math.ceil((target - BASE_ARRIVAL_MS) / DAY));
    const shift = (iso: string) => new Date(Date.parse(iso) + shiftDays * DAY);

    const startDate = addCalendarDays(BASE_START, shiftDays) ?? BASE_START;
    const endDate = addCalendarDays(BASE_END, shiftDays) ?? BASE_END;

    // The viewer organizes and has not added anything yet, so the checklist and
    // the trip list both have something real to ask for.
    const viewer: SeedPerson = {
        key: VIEWER_KEY,
        name: null,
        role: "organizer",
        colorIndex: 1,
        commitment: "interested",
        pledgeThreshold: null,
        segments: [],
        lodging: null,
    };

    const others: SeedPerson[] = EXAMPLE_PEOPLE.map((p, i) => ({
        key: p.id,
        name: p.name,
        role: "member",
        colorIndex: i + 2,
        commitment: p.commitment,
        pledgeThreshold: p.pledge,
        segments: [
            {
                kind: "arrival",
                at: shift(p.arrive),
                origin: p.from,
                destination: p.arriveAt,
                carrier: p.carrier,
                costCents: p.fareCents.original,
            },
            {
                kind: "departure",
                at: shift(p.leave.original),
                origin: p.arriveAt,
                destination: p.from,
                carrier: p.carrier,
                costCents: null,
            },
        ],
        lodging:
            p.hotelCents === null
                ? { kind: "shared", costCents: null, nights: null }
                : { kind: "hotel", costCents: p.hotelCents, nights: 2 },
    }));

    // The viewer splits the food with everyone; the Airbnb and the airport
    // ride stay as the landing page has them.
    const expenses: SeedExpense[] = EXAMPLE_EXPENSES.map((e) => {
        const meta = EXPENSE_META[e.id] ?? { description: "Shared expense", category: "Other" };
        const sharers = e.shares.map((s) => s.userId);
        return {
            key: e.id,
            description: meta.description,
            category: meta.category,
            payerKey: e.payerId,
            amountCents: e.amountCents,
            sharerKeys: meta.category === "Food" ? [VIEWER_KEY, ...sharers] : sharers,
            occurredAt: new Date(now.getTime()),
        };
    });

    return {
        name: EXAMPLE_TRIP_NAME,
        destination: EXAMPLE_TRIP.destination,
        destinationTimezone: EXAMPLE_TRIP.timezone,
        startDate,
        endDate,
        decisionDeadline: new Date(now.getTime() + DEADLINE_IN_DAYS * DAY),
        people: [viewer, ...others],
        expenses,
    };
}
