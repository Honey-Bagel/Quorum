"use server";

/**
 * Date poll writes: propose, vote, remove, lock, reopen.
 *
 * Invariant 5: each action is a POST endpoint reachable without loading the
 * page, so each starts with `requireMembership` / `requireOrganizer` on the
 * tripId itself. Every option id taken from a form is re-checked against this
 * trip before anything is written, so an id from another trip's poll cannot
 * be voted on, removed or locked through here.
 *
 * Dates are calendar dates end to end: strings in, `date` columns out, never
 * a Date object and never a timezone.
 */

import { revalidatePath } from "next/cache";
import { and, count, eq } from "drizzle-orm";
import { db } from "@/db";
import { datePollOptions, datePollVotes, trips } from "@/db/schema";
import { requireMembership, requireOrganizer } from "@/lib/auth";
import { calendarDayLabel } from "@/lib/format";
import { writeSystemCard } from "@/lib/messages";
import { notifyTrip } from "@/lib/notify";
import { isPollVote, lockedOptionId, validateRange } from "@/lib/date-poll";

export interface PollFormState {
    error?: string;
    ok?: boolean;
}

function refresh(tripId: string) {
    revalidatePath(`/trips/${tripId}/dates`);
    revalidatePath(`/trips/${tripId}`);
}

/** This trip's options, with the trip's current dates, for the lock checks. */
async function poll(tripId: string) {
    const [[trip], options] = await Promise.all([
        db
            .select({ startDate: trips.startDate, endDate: trips.endDate })
            .from(trips)
            .where(eq(trips.id, tripId)),
        db.select().from(datePollOptions).where(eq(datePollOptions.tripId, tripId)),
    ]);
    const locked = lockedOptionId(
        trip,
        options.map((o) => ({ optionId: o.id, startDate: o.startDate, endDate: o.endDate })),
    );
    return { trip, options, locked };
}

const LOCKED = "The dates are locked. Reopen the poll to change it.";

export async function proposeDates(
    tripId: string,
    _prev: PollFormState,
    formData: FormData,
): Promise<PollFormState> {
    const { user } = await requireMembership(tripId);

    const start = String(formData.get("startDate") ?? "");
    const end = String(formData.get("endDate") ?? "") || start;

    const { options, locked } = await poll(tripId);
    if (locked) return { error: LOCKED };

    const problem = validateRange(start, end, options);
    if (problem) return { error: problem };

    await db.insert(datePollOptions).values({
        tripId,
        startDate: start,
        endDate: end,
        createdBy: user.id,
    });

    refresh(tripId);
    return { ok: true };
}

export async function castVote(
    tripId: string,
    _prev: PollFormState,
    formData: FormData,
): Promise<PollFormState> {
    const { user } = await requireMembership(tripId);

    const optionId = String(formData.get("optionId") ?? "");
    const vote = formData.get("vote");
    if (!isPollVote(vote)) return { error: "Pick yes, maybe or no." };

    const { options, locked } = await poll(tripId);
    if (locked) return { error: LOCKED };
    if (!options.some((o) => o.id === optionId)) {
        return { error: "That option is no longer in the poll." };
    }

    // One row per option and person: a changed vote replaces the old one.
    await db
        .insert(datePollVotes)
        .values({ optionId, userId: user.id, vote })
        .onConflictDoUpdate({
            target: [datePollVotes.optionId, datePollVotes.userId],
            set: { vote },
        });

    refresh(tripId);
    return { ok: true };
}

export async function removeOption(
    tripId: string,
    _prev: PollFormState,
    formData: FormData,
): Promise<PollFormState> {
    const { user, membership } = await requireMembership(tripId);

    const optionId = String(formData.get("optionId") ?? "");

    const { options, locked } = await poll(tripId);
    if (locked === optionId) return { error: "Reopen the poll before removing the chosen dates." };

    const option = options.find((o) => o.id === optionId);
    if (!option) return { error: "That option is already gone." };

    if (option.createdBy !== user.id && membership.role !== "organizer") {
        return { error: "Only the person who proposed it, or the organizer, can remove it." };
    }

    await db
        .delete(datePollOptions)
        .where(and(eq(datePollOptions.id, optionId), eq(datePollOptions.tripId, tripId)));

    refresh(tripId);
    return { ok: true };
}

/** Organizer only: write the chosen range onto the trip and tell the chat. */
export async function lockDates(
    tripId: string,
    _prev: PollFormState,
    formData: FormData,
): Promise<PollFormState> {
    await requireOrganizer(tripId);

    const optionId = String(formData.get("optionId") ?? "");
    const [option] = await db
        .select()
        .from(datePollOptions)
        .where(and(eq(datePollOptions.id, optionId), eq(datePollOptions.tripId, tripId)));

    if (!option) return { error: "That option is no longer in the poll." };

    // Already locked to exactly this range (a double submit): nothing changed,
    // so nothing to announce. Any *different* range is a real change and is
    // always announced — see the dedupe note on the card below.
    const [current] = await db
        .select({ startDate: trips.startDate, endDate: trips.endDate })
        .from(trips)
        .where(eq(trips.id, tripId));
    if (current?.startDate === option.startDate && current?.endDate === option.endDate) {
        return { ok: true };
    }

    await db
        .update(trips)
        .set({ startDate: option.startDate, endDate: option.endDate })
        .where(eq(trips.id, tripId));

    const range =
        option.startDate === option.endDate
            ? calendarDayLabel(option.startDate)
            : `${calendarDayLabel(option.startDate)} to ${calendarDayLabel(option.endDate)}`;

    const [{ total }] = await db
        .select({ total: count() })
        .from(datePollVotes)
        .where(eq(datePollVotes.optionId, option.id));

    const written = await writeSystemCard({
        tripId,
        kind: "dates_set",
        body: `Trip dates set: ${range}. ${total} ${total === 1 ? "vote" : "votes"} were cast for this option.`,
        // No time-window dedupe: it keys on kind alone, so re-locking to a
        // corrected range within a minute would be silently swallowed and the
        // group would keep the wrong dates. Repeats of the same range are
        // already stopped by the equality check above.
        dedupeWithinMs: 0,
    });

    // Email + Discord only when the card was actually written.
    if (written) {
        notifyTrip(tripId, {
            type: "dates_set",
            startDate: option.startDate,
            endDate: option.endDate,
        });
    }

    refresh(tripId);
    return { ok: true };
}

/** Organizer only: clear the trip dates so the poll is open again. */
export async function reopenPoll(tripId: string): Promise<PollFormState> {
    await requireOrganizer(tripId);

    const { locked } = await poll(tripId);
    // Only a poll-set date is cleared; dates set elsewhere are left alone.
    if (!locked) return { error: "The trip dates were not set from this poll." };

    await db.update(trips).set({ startDate: null, endDate: null }).where(eq(trips.id, tripId));

    refresh(tripId);
    return { ok: true };
}
