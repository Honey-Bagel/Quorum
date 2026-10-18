/**
 * Activity kinds and the window-fit check — phase 3. PURE, client-safe.
 *
 * THE SEAM. This split is not stylistic. It has now bitten the project twice
 * (`lodging-kinds.ts`, `expense-categories.ts`): the propose dialog is a client
 * component, and importing kinds from a db-backed module pulls `postgres` into
 * the browser bundle — which typecheck, lint and the tests all pass happily and
 * only `npm run build` catches. So this file imports nothing but types from
 * `overlap.ts`, and `activities.ts` holds everything that queries.
 *
 * WHY THE WINDOW CHECK IS HERE AND NOT IN THE PAGE. An activity scheduled
 * outside the full-group overlap window is the feature that earns this screen
 * (PLAN.md: "the second payoff of the one data model and the reason Activities
 * is not generic CRUD"). The card renders the warning, the propose dialog warns
 * before saving, and the overlap strip positions its pins — three callers, one
 * rule. Put the rule in any one of them and the other two drift.
 */

import type { Window } from "./overlap";

/** The statuses an activity can be in. Mirrors the db enum. */
export const ACTIVITY_STATUSES = [
    { value: "proposed", label: "Proposed", hint: "Floated to the group, not locked in." },
    { value: "confirmed", label: "Confirmed", hint: "Booked or agreed. It is happening." },
    { value: "cancelled", label: "Cancelled", hint: "Called off; kept for the record." },
] as const;

export type ActivityStatus = (typeof ACTIVITY_STATUSES)[number]["value"];

/** The RSVP states. Mirrors the db enum. */
export const RSVP_STATES = [
    { value: "going", label: "Going" },
    { value: "not_going", label: "Not going" },
    { value: "undecided", label: "Undecided" },
] as const;

export type RsvpState = (typeof RSVP_STATES)[number]["value"];

/**
 * The icon name for an activity, inferred from its title.
 *
 * The comp draws a distinct glyph per card and the schema has no category
 * column, so rather than adding one (PLAN.md: no schema change needed for any
 * phase) the icon is derived from words in the title. It is decoration: every
 * card also carries its title, its time and its place as text, so a wrong
 * guess costs nothing and invariant 6 is not leaning on it.
 *
 * Returns a lucide icon name the card maps to a component.
 */
export function activityIconName(title: string): string {
    const t = title.toLowerCase();

    if (/\b(dinner|lunch|brunch|breakfast|eat|food|restaurant|ramen|pizza)\b/.test(t)) {
        return "utensils";
    }
    if (/\b(karaoke|concert|music|show|gig|band)\b/.test(t)) return "music";
    if (/\b(hike|hiking|trail|walk|park|garden|outdoors)\b/.test(t)) return "trees";
    if (/\b(bar|drinks|pub|brewery|beer|cocktail)\b/.test(t)) return "beer";
    if (/\b(museum|gallery|exhibit|art)\b/.test(t)) return "landmark";
    if (/\b(game|arcade|bowling|mini.?golf|alley)\b/.test(t)) return "gamepad";
    if (/\b(coffee|cafe|café|tea)\b/.test(t)) return "coffee";
    if (/\b(shop|shopping|market|mall)\b/.test(t)) return "shoppingBag";
    if (/\b(movie|cinema|film)\b/.test(t)) return "film";

    return "calendar";
}

/* --- The window check ---------------------------------------------------- */

/** How an activity sits relative to the full-group overlap window. */
export type WindowFit =
    /** Starts and ends inside the window. Everyone can actually attend. */
    | "inside"
    /** Overlaps the window but runs past one edge of it. */
    | "partial"
    /** Entirely outside. Somebody is not in town for this. */
    | "outside"
    /** No time set yet, or the trip has no full-group window to compare to. */
    | "unknown";

export interface WindowCheck {
    fit: WindowFit;
    /**
     * The reason, as a sentence fragment the card and the dialog both render.
     * Null when `fit` is "inside" or "unknown" — there is nothing to warn about.
     */
    reason: string | null;
}

/**
 * Check an activity's times against the everyone-here window.
 *
 * Takes epoch milliseconds, not Dates, because that is what `overlap.ts`
 * speaks and converting twice is how a zone bug gets in. Invariant 2 is
 * satisfied upstream: the times are UTC instants, and only the *rendering*
 * needs a zone.
 *
 * An activity with a start but no end is checked as an instant. That is the
 * common case — people propose "dinner Friday at 7" without deciding when it
 * ends — and treating a missing end as "runs forever" would warn on every
 * half-filled proposal.
 */
export function checkWindow(
    activity: { startsAtUtc: number | null; endsAtUtc: number | null },
    window: Window | null,
): WindowCheck {
    if (activity.startsAtUtc === null) {
        return { fit: "unknown", reason: null };
    }

    if (!window) {
        // No full-group window exists — either nobody has entered a journey, or
        // the group genuinely never overlaps. Either way there is no claim to
        // make about this activity, and inventing one would be worse than
        // silence.
        return { fit: "unknown", reason: null };
    }

    const start = activity.startsAtUtc;
    const end = activity.endsAtUtc ?? activity.startsAtUtc;

    const startsInside = start >= window.start && start <= window.end;
    const endsInside = end >= window.start && end <= window.end;

    if (startsInside && endsInside) {
        return { fit: "inside", reason: null };
    }

    // Entirely before or entirely after.
    if (end < window.start) {
        return {
            fit: "outside",
            reason: "before everyone has arrived",
        };
    }
    if (start > window.end) {
        return {
            fit: "outside",
            reason: "after the first person leaves",
        };
    }

    // Straddles an edge. Which edge changes the sentence, because the fix is
    // different: starting later versus finishing earlier.
    if (!startsInside && endsInside) {
        return {
            fit: "partial",
            reason: "starts before everyone has arrived",
        };
    }
    if (startsInside && !endsInside) {
        return {
            fit: "partial",
            reason: "runs past the first departure",
        };
    }

    // Spans the whole window and then some. Everyone can attend part of it.
    return {
        fit: "partial",
        reason: "runs outside the everyone-here window at both ends",
    };
}

/**
 * The full warning sentence, for a card or a dialog.
 *
 * Invariant 6: this is the *text* half of the warning. Every caller pairs it
 * with an icon, so the state never rests on the amber tint alone.
 */
export function windowWarning(check: WindowCheck): string | null {
    if (check.fit === "inside" || check.fit === "unknown") return null;

    return check.fit === "outside"
        ? `Outside everyone-here window — ${check.reason}`
        : `Partly outside everyone-here window — ${check.reason}`;
}

/**
 * Where an activity's pin sits on the overlap strip, as a 0-1 fraction.
 *
 * The comp hard-codes pin positions with a comment saying "a real build
 * derives them from activity.startsAt against the rendered range". This is
 * that derivation. Clamped, because an activity outside the rendered range
 * still has to be drawn somewhere, and the warning explains why it is at the
 * edge.
 */
export function pinFraction(
    startsAtUtc: number,
    range: { start: number; end: number },
): number {
    const span = range.end - range.start;
    if (span <= 0) return 0;

    const raw = (startsAtUtc - range.start) / span;
    return Math.min(1, Math.max(0, raw));
}
