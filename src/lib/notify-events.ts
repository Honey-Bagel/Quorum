/**
 * Notification events — pure: who hears about what, and how it reads.
 *
 * `notify.ts` loads the trip and roster, calls these, and sends. Nothing here
 * touches the database or the network, so recipient selection and wording are
 * unit-tested.
 *
 * PRIVACY. Every notification crosses the same boundary the screen does:
 * pledges are counts, never who pledged or anyone's threshold. No event below
 * carries a pledge identity, and `quorum_met` carries only the set size.
 * Amounts and names of expenses are fine: they are visible to the group.
 *
 * VOICE. The app reports; it does not editorialize.
 */

import { money } from "@/lib/format";

export type NotifyEvent =
    | { type: "quorum_met"; setSize: number }
    | { type: "overlap_shrink"; beforeHours: number; afterHours: number }
    | { type: "deadline"; daysLeft: number; quorumMet: boolean }
    | { type: "member_joined"; userId: string; displayName: string }
    | { type: "activity_confirmed"; title: string; when: string | null }
    | {
          type: "expense_added";
          actorUserId: string;
          description: string;
          /** Trip-currency cents. */
          amountCents: number;
          payerName: string;
          /** Everyone the expense is split across, payer included if they are. */
          shareUserIds: string[];
      }
    | {
          type: "settlement_recorded";
          actorUserId: string;
          fromUserId: string;
          toUserId: string;
          fromName: string;
          toName: string;
          /** Trip-currency cents. */
          amountCents: number;
      }
    | { type: "dates_set"; startDate: string | null; endDate: string | null }
    | {
          type: "mention";
          authorUserId: string;
          authorName: string;
          mentionedUserIds: string[];
          excerpt: string;
      };

export interface NotifyMember {
    userId: string;
    email: string;
    commitmentState: string;
    notifyMentions: boolean;
    notifyExpenses: boolean;
    notifyTripUpdates: boolean;
}

export interface NotifyContext {
    tripId: string;
    tripName: string;
    currency: string;
    /** Absolute link to the trip's overview. */
    tripUrl: string;
}

/**
 * Who gets the email. Preferences are honoured per category; the person whose
 * action caused the event is never told about their own action; and members
 * who are "out" are left out of trip-wide updates (they stepped back, and
 * "quorum met, time to book" is not for them). A mention or an expense that
 * names someone reaches them regardless of state.
 */
export function selectRecipients(event: NotifyEvent, members: NotifyMember[]): NotifyMember[] {
    const tripWide = (exclude?: string) =>
        members.filter(
            (m) => m.notifyTripUpdates && m.commitmentState !== "out" && m.userId !== exclude,
        );

    switch (event.type) {
        case "quorum_met":
        case "overlap_shrink":
        case "deadline":
        case "activity_confirmed":
        case "dates_set":
            return tripWide();
        case "member_joined":
            return tripWide(event.userId);
        case "expense_added": {
            const named = new Set(event.shareUserIds);
            return members.filter(
                (m) => m.notifyExpenses && named.has(m.userId) && m.userId !== event.actorUserId,
            );
        }
        case "settlement_recorded":
            return members.filter(
                (m) =>
                    m.notifyExpenses &&
                    (m.userId === event.fromUserId || m.userId === event.toUserId) &&
                    m.userId !== event.actorUserId,
            );
        case "mention": {
            const named = new Set(event.mentionedUserIds);
            return members.filter(
                (m) => m.notifyMentions && named.has(m.userId) && m.userId !== event.authorUserId,
            );
        }
    }
}

export interface RenderedNotice {
    /** Email subject, and the Discord embed title. */
    title: string;
    paragraphs: string[];
    /** Path under the trip the notice links to; "" is the overview. */
    path: string;
    ctaLabel: string;
    /** Why this email was sent, for the footer. */
    reason: string;
    /** Whether the event is posted to the trip's Discord channel. */
    discord: boolean;
}

function hours(n: number): string {
    return `${Math.round(n * 10) / 10}h`;
}

function dateRange(start: string | null, end: string | null): string {
    if (start && end) return `${start} to ${end}`;
    return start ?? end ?? "no dates";
}

export function renderEvent(event: NotifyEvent, ctx: NotifyContext): RenderedNotice {
    const cur = { currency: ctx.currency };

    switch (event.type) {
        case "quorum_met":
            return {
                title: `${ctx.tripName}: quorum met`,
                paragraphs: [
                    `${event.setSize} ${event.setSize === 1 ? "person is" : "people are"} in, and every ` +
                        "pledge in that group is satisfied. Time to book.",
                ],
                path: "",
                ctaLabel: "Open the trip",
                reason: "quorum was met on a trip you are in",
                discord: true,
            };
        case "overlap_shrink":
            return {
                title: `${ctx.tripName}: the shared window got shorter`,
                paragraphs: [
                    `The everyone-here window went from ${hours(event.beforeHours)} to ` +
                        `${hours(event.afterHours)} after a journey change.`,
                ],
                path: "/journeys",
                ctaLabel: "See journeys",
                reason: "the group's shared window changed",
                discord: true,
            };
        case "deadline": {
            const when =
                event.daysLeft <= 0
                    ? "today"
                    : `in ${event.daysLeft} ${event.daysLeft === 1 ? "day" : "days"}`;
            return {
                title: `${ctx.tripName}: decide by ${when}`,
                paragraphs: [
                    `The decision deadline is ${when}.`,
                    event.quorumMet
                        ? "Quorum is met."
                        : "Quorum is not met yet. A pledge counts toward everyone else's threshold.",
                ],
                path: "",
                ctaLabel: "Open the trip",
                reason: "a decision deadline is near on a trip you are in",
                discord: true,
            };
        }
        case "member_joined":
            return {
                title: `${ctx.tripName}: ${event.displayName} joined`,
                paragraphs: [`${event.displayName} joined the trip.`],
                path: "",
                ctaLabel: "Open the trip",
                reason: "someone joined a trip you are on",
                discord: true,
            };
        case "activity_confirmed":
            return {
                title: `${ctx.tripName}: ${event.title} is confirmed`,
                paragraphs: [
                    event.when
                        ? `${event.title} is confirmed for ${event.when}.`
                        : `${event.title} is confirmed.`,
                ],
                path: "/activities",
                ctaLabel: "See activities",
                reason: "an activity was confirmed on a trip you are on",
                discord: true,
            };
        case "expense_added":
            return {
                title: `${ctx.tripName}: expense added`,
                paragraphs: [
                    `${event.payerName} paid ${money(event.amountCents, cur)} for ${event.description}. ` +
                        "You are part of the split.",
                ],
                path: "/expenses",
                ctaLabel: "See expenses",
                reason: "an expense that includes you was added",
                discord: true,
            };
        case "settlement_recorded":
            return {
                title: `${ctx.tripName}: payment recorded`,
                paragraphs: [
                    `${event.fromName} paid ${event.toName} ${money(event.amountCents, cur)}.`,
                ],
                path: "/balance",
                ctaLabel: "See the balance",
                reason: "a payment involving you was recorded",
                discord: true,
            };
        case "dates_set":
            return {
                title: `${ctx.tripName}: dates set`,
                paragraphs: [`The trip dates are ${dateRange(event.startDate, event.endDate)}.`],
                path: "",
                ctaLabel: "Open the trip",
                reason: "the dates changed on a trip you are on",
                discord: true,
            };
        case "mention":
            return {
                title: `${event.authorName} mentioned you in ${ctx.tripName}`,
                paragraphs: [event.excerpt],
                path: "/chat",
                ctaLabel: "Open the chat",
                reason: "someone mentioned you in a trip chat",
                // Chat is the group's room, not the channel's: never mirrored.
                discord: false,
            };
    }
}

/** First `max` characters of a message, on a word boundary where possible. */
export function excerptOf(body: string, max = 240): string {
    const flat = body.replace(/\s+/g, " ").trim();
    if (flat.length <= max) return flat;
    const cut = flat.slice(0, max);
    const space = cut.lastIndexOf(" ");
    return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}
