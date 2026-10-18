"use client";

/**
 * The per-card activity controls: RSVP, confirm, delete.
 *
 * Split from `ActivitiesScreen` because each one owns its own
 * `useActionState`, and a card holding three of them inline made the card
 * component hard to read. These are the leaves.
 *
 * Invariant 6: the RSVP control marks the chosen state with a check icon and
 * the pressed state, not a colour swap alone. "Going" and "Not going" are
 * distinguishable without colour.
 */

import { useActionState, useState } from "react";
import { Check, CircleAlert, Trash2, X } from "lucide-react";
import {
    deleteActivity,
    setActivityStatus,
    setRsvp,
    type ActivityFormState,
} from "@/app/trips/[tripId]/activities/actions";
import type { ActivityStatus, RsvpState } from "@/lib/activity-kinds";

const EMPTY: ActivityFormState = {};

/**
 * Going / Not going, as two submit buttons in one form.
 *
 * Clicking the state you are already in clears it back to undecided, which is
 * how someone un-answers. "Not going" and "has not answered" are genuinely
 * different facts — the card counts the second as who the proposer still has
 * to chase — so there are three states, not a toggle.
 */
export function RsvpControl({
    tripId,
    activityId,
    myRsvp,
}: {
    tripId: string;
    activityId: string;
    myRsvp: RsvpState | null;
}) {
    const action = setRsvp.bind(null, tripId);
    const [state, formAction, pending] = useActionState(action, EMPTY);

    const going = myRsvp === "going";
    const notGoing = myRsvp === "not_going";

    return (
        <form action={formAction} className="flex items-center gap-2">
            <input type="hidden" name="activityId" value={activityId} />

            <button
                type="submit"
                name="state"
                value={going ? "undecided" : "going"}
                className={`q-btn ${going ? "q-btn-secondary" : "q-btn-primary"} !py-2 !px-3 text-[13px]`}
                disabled={pending}
                aria-pressed={going}
            >
                {going && <Check size={15} strokeWidth={2} aria-hidden="true" />}
                {going ? "You're in" : "I'm in"}
            </button>

            <button
                type="submit"
                name="state"
                value={notGoing ? "undecided" : "not_going"}
                className="q-btn q-btn-quiet !py-2 !px-2.5 text-[13px]"
                disabled={pending}
                aria-pressed={notGoing}
            >
                <X size={15} strokeWidth={notGoing ? 2 : 1.75} aria-hidden="true" />
                {notGoing ? "Out" : <span className="q-sr-only">Mark yourself as not going</span>}
            </button>

            {state.error && (
                <span className="q-form-error !mt-0 text-[12px]">{state.error}</span>
            )}
        </form>
    );
}

/** Confirm / un-confirm. Organizer only — the parent gates rendering. */
export function StatusControl({
    tripId,
    activityId,
    status,
}: {
    tripId: string;
    activityId: string;
    status: ActivityStatus;
}) {
    const action = setActivityStatus.bind(null, tripId);
    const [state, formAction, pending] = useActionState(action, EMPTY);

    const next: ActivityStatus = status === "confirmed" ? "proposed" : "confirmed";

    return (
        <form action={formAction} className="contents">
            <input type="hidden" name="activityId" value={activityId} />
            <input type="hidden" name="status" value={next} />
            <button
                type="submit"
                className="q-btn q-btn-quiet !py-2 !px-2.5 text-[13px]"
                disabled={pending}
            >
                {status === "confirmed" ? "Un-confirm" : "Confirm"}
            </button>
            {state.error && (
                <span className="q-form-error !mt-0 text-[12px]">{state.error}</span>
            )}
        </form>
    );
}

/** Delete, behind a two-step confirmation. */
export function DeleteActivityButton({
    tripId,
    activityId,
    title,
}: {
    tripId: string;
    activityId: string;
    title: string;
}) {
    const action = deleteActivity.bind(null, tripId);
    const [state, formAction, pending] = useActionState(action, EMPTY);
    const [confirming, setConfirming] = useState(false);

    if (!confirming) {
        return (
            <button
                type="button"
                className="q-btn q-btn-quiet !py-2 !px-2 text-[13px] ml-auto"
                onClick={() => setConfirming(true)}
            >
                <Trash2 size={15} strokeWidth={1.75} aria-hidden="true" />
                <span className="q-sr-only">Remove {title}</span>
            </button>
        );
    }

    return (
        <form action={formAction} className="flex items-center gap-2 ml-auto">
            <input type="hidden" name="activityId" value={activityId} />
            <input type="hidden" name="confirm" value="delete" />
            <span className="q-caption">Remove?</span>
            <button
                type="submit"
                className="q-btn q-btn-secondary !py-1.5 !px-3 text-[13px]"
                disabled={pending}
            >
                {pending ? "Removing…" : "Yes"}
            </button>
            <button
                type="button"
                className="q-btn q-btn-quiet !py-1.5 !px-2 text-[13px]"
                onClick={() => setConfirming(false)}
            >
                No
            </button>
            {state.error && (
                <span className="q-form-error !mt-0 text-[12px] inline-flex items-center gap-1">
                    <CircleAlert size={13} strokeWidth={1.75} aria-hidden="true" />
                    {state.error}
                </span>
            )}
        </form>
    );
}
