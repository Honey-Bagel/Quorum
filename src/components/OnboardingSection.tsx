/**
 * Server half of the onboarding checklist: derives the steps from data the
 * overview already loaded, adds the one count it does not have (date-poll
 * options), and hands the result to the client card. Renders nothing once
 * every step is done.
 */

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { datePollOptions } from "@/db/schema";
import { deriveChecklist } from "@/lib/checklist";
import type { JourneyRow } from "@/lib/timeline";
import type { MemberLodging } from "@/lib/lodging-kinds";
import type { TripMember } from "@/lib/trips";
import { OnboardingCard } from "./OnboardingCard";

export async function OnboardingSection({
    trip,
    members,
    journeys,
    lodging,
    viewerUserId,
}: {
    trip: {
        id: string;
        startDate: string | null;
        decisionDeadline: Date | null;
        discordWebhookUrl: string | null;
    };
    members: TripMember[];
    journeys: JourneyRow[];
    lodging: MemberLodging[];
    viewerUserId: string;
}) {
    const me = members.find((m) => m.userId === viewerUserId);
    if (!me) return null;

    const journey = journeys.find((j) => j.userId === viewerUserId);
    const mine = lodging.find((l) => l.userId === viewerUserId);
    const pollOptions = await db.$count(datePollOptions, eq(datePollOptions.tripId, trip.id));

    const checklist = deriveChecklist({
        tripId: trip.id,
        isOrganizer: me.role === "organizer",
        memberCount: members.length,
        hasJourney: Boolean(journey?.arrival || journey?.departure),
        hasLodging: Boolean(mine?.lodging),
        hasCommitment: me.commitmentState !== "interested",
        hasDeadline: trip.decisionDeadline !== null,
        hasDates: trip.startDate !== null,
        hasDatePoll: pollOptions > 0,
        hasDiscord: Boolean(trip.discordWebhookUrl),
    });

    if (checklist.complete) return null;

    return <OnboardingCard tripId={trip.id} userId={viewerUserId} checklist={checklist} />;
}
