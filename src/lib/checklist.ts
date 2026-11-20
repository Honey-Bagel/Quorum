/**
 * The overview's onboarding checklist, derived. Pure: no database, no clock.
 *
 * Personal steps apply to every member; organizer steps only to the organizer.
 * `next` is the single most important incomplete step, which is what a phone
 * shows first under the trip header. Order of importance is the order of
 * `PRIORITY`, not the order steps are listed in.
 */

export type ChecklistStepId =
    | "journey"
    | "lodging"
    | "commitment"
    | "invite"
    | "deadline"
    | "dates"
    | "discord";

export interface ChecklistInput {
    tripId: string;
    isOrganizer: boolean;
    memberCount: number;
    /** The viewer has an arrival or departure on file. */
    hasJourney: boolean;
    /** The viewer has said where they are staying (any kind). */
    hasLodging: boolean;
    /** The viewer has pledged, booked or said they are out. */
    hasCommitment: boolean;
    hasDeadline: boolean;
    /** Trip dates are set. */
    hasDates: boolean;
    /** A date poll has candidate options. */
    hasDatePoll: boolean;
    hasDiscord: boolean;
}

export interface ChecklistStep {
    id: ChecklistStepId;
    scope: "personal" | "organizer";
    label: string;
    /** One line on why it matters. */
    hint: string;
    href: string;
    done: boolean;
}

export interface Checklist {
    steps: ChecklistStep[];
    doneCount: number;
    total: number;
    complete: boolean;
    next: ChecklistStep | null;
}

/** Most important first. */
const PRIORITY: ChecklistStepId[] = [
    "journey",
    "invite",
    "lodging",
    "commitment",
    "deadline",
    "dates",
    "discord",
];

/** The organizer plus two others make a group worth planning. */
export const MIN_GROUP_SIZE = 3;

export function deriveChecklist(input: ChecklistInput): Checklist {
    const t = `/trips/${input.tripId}`;

    const personal: ChecklistStep[] = [
        {
            id: "journey",
            scope: "personal",
            label: "Add your journey",
            hint: "Your arrival and departure are what the overlap window is built from.",
            href: `${t}/journeys`,
            done: input.hasJourney,
        },
        {
            id: "lodging",
            scope: "personal",
            label: "Set your lodging",
            hint: "Where you are staying, and what it costs if you pay separately.",
            href: `${t}/lodging`,
            done: input.hasLodging,
        },
        {
            id: "commitment",
            scope: "personal",
            label: "Pledge or mark booked",
            hint: "Quorum counts pledges and bookings. Pledges show as counts, never as names.",
            // The pledge controls live on the overview's Quorum card; a bare
            // link to the overview was a no-op from the overview itself.
            href: `${t}#quorum`,
            done: input.hasCommitment,
        },
    ];

    const organizer: ChecklistStep[] = input.isOrganizer
        ? [
              {
                  id: "invite",
                  scope: "organizer",
                  label: "Invite at least 2 people",
                  hint: "Share the invite link in your group chat.",
                  href: `${t}/invite`,
                  done: input.memberCount >= MIN_GROUP_SIZE,
              },
              {
                  id: "deadline",
                  scope: "organizer",
                  label: "Set a decision deadline",
                  hint: "The date the group decides by.",
                  href: `${t}/settings`,
                  done: input.hasDeadline,
              },
              {
                  id: "dates",
                  scope: "organizer",
                  label: "Set dates or open the date poll",
                  hint: "Fix the trip dates, or let the group vote on candidates.",
                  href: `${t}/dates`,
                  done: input.hasDates || input.hasDatePoll,
              },
              {
                  id: "discord",
                  scope: "organizer",
                  label: "Connect Discord",
                  hint: "Post quorum-met to your server automatically.",
                  href: `${t}/settings`,
                  done: input.hasDiscord,
              },
          ]
        : [];

    const steps = [...personal, ...organizer];
    const rank = (s: ChecklistStep) => PRIORITY.indexOf(s.id);
    const next =
        steps
            .filter((s) => !s.done)
            .sort((a, b) => rank(a) - rank(b))[0] ?? null;
    const doneCount = steps.filter((s) => s.done).length;

    return { steps, doneCount, total: steps.length, complete: next === null, next };
}
