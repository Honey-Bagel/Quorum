/**
 * Where a trip is in its life, derived. Pure: no database, no clock (`now`
 * and `today` are passed in, read in a data function, never during render).
 *
 * A trip moves through four stages, and the overview shows a different page
 * for each, because what a member needs from it changes:
 *
 *   forming        Is this happening? Commitment and dates are open.
 *   booking        It is happening. Who has booked, when everyone overlaps,
 *                  what it is costing each person.
 *   on-the-ground  The trip is now. Who has landed, today's plan, pickups.
 *   wrap-up        It is over. Settle up.
 *
 * Nobody sets the stage; it follows from the data. That keeps it honest (a
 * stale manual switch would lie) and keeps the group from arguing about it.
 * Every input is something the overview already loads.
 */

export type TripStage = "forming" | "booking" | "on-the-ground" | "wrap-up";

export const STAGES: { id: TripStage; label: string }[] = [
    { id: "forming", label: "Forming" },
    { id: "booking", label: "Booking" },
    { id: "on-the-ground", label: "On the ground" },
    { id: "wrap-up", label: "Wrap-up" },
];

export interface StageInput {
    /** Trip dates, "yyyy-MM-dd" in the destination zone; null when unset. */
    startDate: string | null;
    endDate: string | null;
    /** Today in the destination zone, "yyyy-MM-dd". */
    today: string;
    /** Now, epoch ms. */
    nowMs: number;
    /** Whether the pledge threshold is met (the quorum solver's `met`). */
    quorumMet: boolean;
    /** Members who have booked. */
    committedCount: number;
    /** Earliest arrival and latest departure entered, epoch ms. */
    firstArrivalMs: number | null;
    lastDepartureMs: number | null;
}

export function deriveStage(input: StageInput): TripStage {
    const { startDate, endDate, today, nowMs, firstArrivalMs, lastDepartureMs } = input;

    // Over: the last day has passed, or everyone who said when they leave
    // has left. Dates win when both exist; journeys stand in when dates
    // were never set.
    const pastEnd = endDate ? today > endDate : false;
    const everyoneGone =
        !endDate && lastDepartureMs !== null && firstArrivalMs !== null && nowMs > lastDepartureMs;
    if (pastEnd || everyoneGone) return "wrap-up";

    // Now: inside the trip dates, or someone has arrived and not everyone
    // has left yet.
    const inDates = startDate ? today >= startDate && (!endDate || today <= endDate) : false;
    const inJourneys =
        firstArrivalMs !== null &&
        nowMs >= firstArrivalMs &&
        (lastDepartureMs === null || nowMs <= lastDepartureMs);
    if (inDates || inJourneys) return "on-the-ground";

    // Happening: quorum is met (the mechanic says so) or people are already
    // booking without pledging, which says the same thing in practice.
    const happening = input.quorumMet || input.committedCount >= 2;
    if (happening && startDate) return "booking";

    return "forming";
}

export interface StageStep {
    id: TripStage;
    label: string;
    state: "done" | "current" | "upcoming";
}

/** The four steps for the stage track, each marked done, current or upcoming. */
export function stageSteps(current: TripStage): StageStep[] {
    const at = STAGES.findIndex((s) => s.id === current);
    return STAGES.map((s, i) => ({
        ...s,
        state: i < at ? "done" : i === at ? "current" : "upcoming",
    }));
}

/* --- The viewer's own to-dos -------------------------------------------- */

export interface MyTodoInput {
    stage: TripStage;
    hasJourney: boolean;
    /** Has an arrival and a departure, not just one leg. */
    journeyComplete: boolean;
    journeyMissingCost: boolean;
    hasLodging: boolean;
    commitment: "interested" | "pledged" | "committed" | "out";
    /** What the viewer still owes, in minor units. */
    owesCents: number;
}

export interface MyTodo {
    id: "commit" | "journey" | "journey-leg" | "journey-cost" | "lodging" | "settle";
    label: string;
    /** Path under /trips/[tripId], "" for the overview. */
    segment: string;
}

/**
 * What the viewer personally still has to do, most important first, for the
 * stage the trip is in. Someone who is out has nothing to do.
 */
export function myTodos(input: MyTodoInput): MyTodo[] {
    if (input.commitment === "out") return [];

    const todos: MyTodo[] = [];
    const planning = input.stage === "forming" || input.stage === "booking";

    if (planning && input.commitment === "interested") {
        todos.push({ id: "commit", label: "Say whether you're in", segment: "" });
    }
    if (input.stage !== "wrap-up") {
        if (!input.hasJourney) {
            todos.push({ id: "journey", label: "Add your journey", segment: "journeys" });
        } else if (!input.journeyComplete) {
            todos.push({ id: "journey-leg", label: "Add your other leg", segment: "journeys" });
        }
        if (input.hasJourney && input.journeyMissingCost) {
            todos.push({ id: "journey-cost", label: "Add what your travel cost", segment: "journeys" });
        }
        if (!input.hasLodging) {
            todos.push({ id: "lodging", label: "Say where you're staying", segment: "lodging" });
        }
    }
    if (input.owesCents > 0 && (input.stage === "wrap-up" || input.stage === "on-the-ground")) {
        todos.push({ id: "settle", label: "Settle up", segment: "balance" });
    }
    return todos;
}
