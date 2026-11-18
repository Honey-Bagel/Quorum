/**
 * What-if flight preview, pure.
 *
 * Before someone books or saves a leg, show what it does to the group: the
 * everyone-here window and the cost spread. This is composition of the tested
 * solvers (`solveOverlap`, `compareWindows`, `computeBurden`), not new maths.
 * No I/O and no db import, so a client component can run it on every keystroke.
 *
 * Inputs are plain serializable values the server computes from the same rows
 * the Journeys and Balance pages read. Times are epoch milliseconds (invariant
 * 2: the caller converts a wall-clock time with an explicit zone), money is
 * integer minor units (invariant 1), and nothing here formats a currency.
 */

import {
    computeBurden,
    type ExpenseInput,
    type MemberCostInput,
} from "./burden";
import { compareWindows, solveOverlap, type Presence } from "./overlap";

export type LegKind = "arrival" | "departure";

/** One member as the preview sees them today. */
export interface WhatIfMember {
    memberId: string;
    name: string;
    arrivalMs: number | null;
    departureMs: number | null;
    arrivalCostCents: number | null;
    departureCostCents: number | null;
    /** Ids of the saved legs, so an edit can vacate the slot it replaces. */
    arrivalSegmentId: string | null;
    departureSegmentId: string | null;
    lodgingCents: number;
}

/** What the person is typing into the dialog. */
export interface WhatIfEdit {
    /** The leg being edited, when it is already saved. */
    segmentId: string | null;
    memberId: string;
    kind: LegKind;
    /** The new instant, or null while the date/time is incomplete. */
    atMs: number | null;
    /** The new cost in minor units. Null means "not entered". */
    costCents: number | null;
}

export interface WindowDelta {
    beforeHours: number;
    afterHours: number;
    deltaHours: number;
    direction: "grows" | "shrinks" | "same" | "opens" | "closes" | "none";
    /** "Everyone-here window: 32h → 41h (+9h)" */
    headline: string;
    /** Who gates the change, or what is missing. Null when there is nothing to add. */
    detail: string | null;
}

export interface CostDelta {
    memberId: string;
    name: string;
    beforeCents: number;
    afterCents: number;
    spreadBeforeCents: number;
    spreadAfterCents: number;
}

export interface WhatIfResult {
    window: WindowDelta;
    cost: CostDelta | null;
    /** Sentences about members the window cannot count, e.g. a missing leg. */
    notes: string[];
    /** Set when the edited member would leave before they arrive. */
    inverted: boolean;
}

/* --- Applying the edit --------------------------------------------------- */

function applyEdit(members: WhatIfMember[], edit: WhatIfEdit): WhatIfMember[] {
    // 1. Editing a saved leg vacates the slot it occupied, wherever it was.
    const vacated = members.map((m) => {
        if (!edit.segmentId) return m;
        let next = m;
        if (m.arrivalSegmentId === edit.segmentId) {
            next = { ...next, arrivalMs: null, arrivalCostCents: null, arrivalSegmentId: null };
        }
        if (m.departureSegmentId === edit.segmentId) {
            next = {
                ...next,
                departureMs: null,
                departureCostCents: null,
                departureSegmentId: null,
            };
        }
        return next;
    });

    if (edit.atMs === null) return vacated;
    const atMs = edit.atMs;

    // 2. Place the leg. The app keeps the latest leg of each kind per member
    //    (`listJourneys`), so a new leg earlier than an existing one changes
    //    nothing and the preview says so by leaving the member untouched.
    return vacated.map((m) => {
        if (m.memberId !== edit.memberId) return m;

        if (edit.kind === "arrival") {
            if (m.arrivalMs !== null && m.arrivalMs > atMs) return m;
            return {
                ...m,
                arrivalMs: atMs,
                arrivalCostCents: edit.costCents,
                arrivalSegmentId: edit.segmentId,
            };
        }

        if (m.departureMs !== null && m.departureMs > atMs) return m;
        return {
            ...m,
            departureMs: atMs,
            departureCostCents: edit.costCents,
            departureSegmentId: edit.segmentId,
        };
    });
}

/** Members with both legs in order, as the overlap solver wants them. */
export function presencesOfMembers(members: WhatIfMember[]): Presence[] {
    const out: Presence[] = [];
    for (const m of members) {
        if (m.arrivalMs === null || m.departureMs === null) continue;
        out.push({ memberId: m.memberId, arrival: m.arrivalMs, departure: m.departureMs });
    }
    return out;
}

function inputsOf(members: WhatIfMember[]): MemberCostInput[] {
    return members.map((m) => ({
        memberId: m.memberId,
        travelCents: (m.arrivalCostCents ?? 0) + (m.departureCostCents ?? 0),
        lodgingCents: m.lodgingCents,
    }));
}

/* --- Wording ------------------------------------------------------------- */

const MINUS = "−";

function hours(h: number) {
    return `${h}h`;
}

function signed(h: number) {
    if (h > 0) return `+${h}h`;
    if (h < 0) return `${MINUS}${Math.abs(h)}h`;
    return "0h";
}

function windowDelta(
    before: Presence[],
    after: Presence[],
    nameOf: (id: string) => string,
): WindowDelta {
    const cmp = compareWindows(before, after);
    const b = solveOverlap(before);
    const a = solveOverlap(after);

    const base = {
        beforeHours: cmp.beforeHours,
        afterHours: cmp.afterHours,
        deltaHours: cmp.deltaHours,
    };

    if (!b.window && !a.window) {
        return {
            ...base,
            direction: "none",
            headline: "Everyone-here window: none yet",
            detail: null,
        };
    }

    if (!b.window && a.window) {
        return {
            ...base,
            direction: "opens",
            headline: `Everyone-here window: none ${"→"} ${hours(cmp.afterHours)}`,
            detail: "This leg gives the group its first shared window.",
        };
    }

    if (b.window && !a.window) {
        return {
            ...base,
            direction: "closes",
            headline: `Everyone-here window: ${hours(cmp.beforeHours)} ${"→"} none`,
            detail: "With this leg there would be no time when everyone is here.",
        };
    }

    const headline = `Everyone-here window: ${hours(cmp.beforeHours)} ${"→"} ${hours(
        cmp.afterHours,
    )} (${signed(cmp.deltaHours)})`;

    if (cmp.deltaHours === 0) {
        return { ...base, direction: "same", headline: `${headline}`, detail: "No change." };
    }

    if (cmp.deltaHours > 0) {
        return { ...base, direction: "grows", headline, detail: null };
    }

    // A shrink: name whoever now gates the window.
    const parts: string[] = [];
    if (a.window && b.window) {
        if (a.window.start > b.window.start && a.lastToArrive) {
            parts.push(`${nameOf(a.lastToArrive)} is then the last to arrive`);
        }
        if (a.window.end < b.window.end && a.firstToLeave) {
            parts.push(`${nameOf(a.firstToLeave)} is then the first to leave`);
        }
    }

    return {
        ...base,
        direction: "shrinks",
        headline: `Would shrink to ${hours(cmp.afterHours)} (${signed(cmp.deltaHours)}), from ${hours(
            cmp.beforeHours,
        )}`,
        detail: parts.length > 0 ? `${parts.join(". ")}.` : null,
    };
}

/* --- The preview --------------------------------------------------------- */

/**
 * Compare the trip as it stands with the trip after `edit`.
 *
 * A member counts toward the window only with both legs, in order. A leg that
 * would put someone's departure at or before their arrival leaves them out of
 * the window (the solver's own rule), so the result says that in `notes` and
 * sets `inverted` rather than showing a figure that quietly dropped them.
 */
export function previewFlight(
    members: WhatIfMember[],
    expenses: ExpenseInput[],
    edit: WhatIfEdit,
): WhatIfResult {
    const nameOf = (id: string) => members.find((m) => m.memberId === id)?.name ?? "Someone";

    const after = applyEdit(members, edit);
    const window = windowDelta(presencesOfMembers(members), presencesOfMembers(after), nameOf);

    const notes: string[] = [];

    const edited = after.find((m) => m.memberId === edit.memberId);
    const inverted = Boolean(
        edited &&
            edited.arrivalMs !== null &&
            edited.departureMs !== null &&
            edited.departureMs <= edited.arrivalMs,
    );

    if (inverted && edited) {
        notes.push(
            `${edited.name} would leave before arriving, so they are not counted in the window.`,
        );
    } else if (edited) {
        if (edited.arrivalMs === null && edited.departureMs === null) {
            notes.push(`${edited.name} has no arrival or departure yet, so they are not counted.`);
        } else if (edited.arrivalMs === null) {
            notes.push(`${edited.name} has no arrival yet, so they are not counted in the window.`);
        } else if (edited.departureMs === null) {
            notes.push(`${edited.name} has no departure yet, so they are not counted in the window.`);
        }
    }

    // Others missing a leg are why the window may not be "everyone".
    const missingOthers = after.filter(
        (m) =>
            m.memberId !== edit.memberId && (m.arrivalMs === null || m.departureMs === null),
    );
    if (missingOthers.length > 0) {
        notes.push(
            `Not counted yet, missing a leg: ${missingOthers.map((m) => m.name).join(", ")}.`,
        );
    }

    // Cost: the edited member's total and the group spread, before and after.
    const burdenBefore = computeBurden(inputsOf(members), expenses);
    const burdenAfter = computeBurden(inputsOf(after), expenses);
    const rowBefore = burdenBefore.rows.find((r) => r.memberId === edit.memberId);
    const rowAfter = burdenAfter.rows.find((r) => r.memberId === edit.memberId);

    const cost: CostDelta | null =
        rowBefore && rowAfter
            ? {
                  memberId: edit.memberId,
                  name: nameOf(edit.memberId),
                  beforeCents: rowBefore.totalCents,
                  afterCents: rowAfter.totalCents,
                  spreadBeforeCents: burdenBefore.spreadCents,
                  spreadAfterCents: burdenAfter.spreadCents,
              }
            : null;

    return { window, cost, notes, inverted };
}
