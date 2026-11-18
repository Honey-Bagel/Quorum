/**
 * Date poll reads.
 *
 * Starts with `requireMembership` (invariant 5) and queries server-side
 * through Drizzle (invariant 7). The result is plain serializable data for the
 * client component; scoring and tallying run through the pure `date-poll.ts`.
 */

import { asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { datePollOptions, datePollVotes, trips } from "@/db/schema";
import { requireMembership } from "./auth";
import { listMembers } from "./trips";
import {
    leadingOptionId,
    lockedOptionId,
    scoreOf,
    tallyOption,
    type OptionTally,
    type PollVote,
} from "./date-poll";

export interface PollOptionView {
    optionId: string;
    startDate: string;
    endDate: string;
    createdByUserId: string;
    proposerName: string;
    tally: OptionTally;
    score: number;
    /** The viewer's own vote, or null when they have not voted. */
    myVote: PollVote | null;
    /** True when the viewer may remove it: proposer or organizer. */
    canRemove: boolean;
}

export interface DatePollView {
    tripId: string;
    options: PollOptionView[];
    leadingOptionId: string | null;
    lockedOptionId: string | null;
    tripStartDate: string | null;
    tripEndDate: string | null;
    viewerIsOrganizer: boolean;
    memberCount: number;
}

export async function loadDatePoll(tripId: string): Promise<DatePollView> {
    const { user, membership } = await requireMembership(tripId);

    const [[trip], members, options] = await Promise.all([
        db
            .select({ startDate: trips.startDate, endDate: trips.endDate })
            .from(trips)
            .where(eq(trips.id, tripId)),
        listMembers(tripId),
        db
            .select()
            .from(datePollOptions)
            .where(eq(datePollOptions.tripId, tripId))
            .orderBy(asc(datePollOptions.startDate), asc(datePollOptions.endDate)),
    ]);

    const votes =
        options.length > 0
            ? await db
                  .select()
                  .from(datePollVotes)
                  .where(
                      inArray(
                          datePollVotes.optionId,
                          options.map((o) => o.id),
                      ),
                  )
            : [];

    const roster = members.map((m) => ({ userId: m.userId, displayName: m.displayName }));
    const nameOf = new Map(roster.map((m) => [m.userId, m.displayName]));
    const viewerIsOrganizer = membership.role === "organizer";

    const views: PollOptionView[] = options.map((o) => {
        const optionVotes = votes.filter((v) => v.optionId === o.id);
        const tally = tallyOption(
            roster,
            optionVotes.map((v) => ({ userId: v.userId, vote: v.vote })),
        );
        return {
            optionId: o.id,
            startDate: o.startDate,
            endDate: o.endDate,
            createdByUserId: o.createdBy,
            proposerName: nameOf.get(o.createdBy) ?? "A former member",
            tally,
            score: scoreOf({ yes: tally.yes.length, maybe: tally.maybe.length }),
            myVote: optionVotes.find((v) => v.userId === user.id)?.vote ?? null,
            canRemove: viewerIsOrganizer || o.createdBy === user.id,
        };
    });

    const counts = views.map((v) => ({
        optionId: v.optionId,
        startDate: v.startDate,
        endDate: v.endDate,
        yes: v.tally.yes.length,
        maybe: v.tally.maybe.length,
        no: v.tally.no.length,
    }));

    return {
        tripId,
        options: views,
        leadingOptionId: leadingOptionId(counts),
        lockedOptionId: lockedOptionId(trip, counts),
        tripStartDate: trip.startDate,
        tripEndDate: trip.endDate,
        viewerIsOrganizer,
        memberCount: members.length,
    };
}
