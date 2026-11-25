/**
 * The single fan-out for trip notifications.
 *
 *     notifyTrip(tripId, { type: "quorum_met", setSize: 4 });
 *
 * Decides recipients from each member's preferences, renders an email and a
 * Discord embed, and sends them. Delivery runs in `after()`, so the user's
 * action neither waits on a notification nor can fail because of one. Best
 * effort throughout: every failure is logged and swallowed.
 *
 * CALLER RULES.
 *  - Call it only for an event that really just happened once. Where a system
 *    card marks the event, call it only when `writeSystemCard` returned true;
 *    that is what stops a retried cron or two simultaneous pledges from
 *    announcing twice.
 *  - Call it after the write has committed.
 *
 * Payloads for events wired outside this module (see `NotifyEvent`):
 *  - expense_added: { type, actorUserId, description, amountCents (trip cents),
 *    payerName, shareUserIds } , after the expense and its shares commit.
 *  - settlement_recorded: { type, actorUserId, fromUserId, toUserId, fromName,
 *    toName, amountCents }.
 *  - dates_set: { type, startDate: "yyyy-MM-dd" | null, endDate }, when the
 *    organizer saves new dates.
 *
 * Server-only: imports the database. Never import this from a "use client"
 * file.
 */

import { after } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { memberships, trips, users } from "@/db/schema";
import { renderNotice, sendEmail, tripLink } from "@/lib/email";
import {
    buildEmbed,
    markWebhookInvalid,
    postDiscordEmbed,
    storedWebhook,
} from "@/lib/discord";
import { statusCardUrl } from "@/lib/status-card";
import {
    renderEvent,
    selectRecipients,
    type NotifyContext,
    type NotifyEvent,
    type NotifyMember,
} from "@/lib/notify-events";

export type { NotifyEvent } from "@/lib/notify-events";

/** Schedule delivery and return immediately. Never throws. */
export function notifyTrip(tripId: string, event: NotifyEvent): void {
    const run = () =>
        deliver(tripId, event).catch((err) => {
            console.error(`[notify] ${event.type} failed for ${tripId}`, err);
        });

    try {
        after(run);
    } catch {
        // Called outside a request scope (a script or test): just run it.
        void run();
    }
}

async function deliver(tripId: string, event: NotifyEvent): Promise<void> {
    const [trip] = await db
        .select({
            name: trips.name,
            currency: trips.currency,
            discordWebhookUrl: trips.discordWebhookUrl,
        })
        .from(trips)
        .where(eq(trips.id, tripId));

    if (!trip) return;

    const roster: NotifyMember[] = await db
        .select({
            userId: users.id,
            email: users.email,
            commitmentState: memberships.commitmentState,
            notifyMentions: users.notifyMentions,
            notifyExpenses: users.notifyExpenses,
            notifyTripUpdates: users.notifyTripUpdates,
        })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .where(eq(memberships.tripId, tripId));

    const ctx: NotifyContext = {
        tripId,
        tripName: trip.name,
        currency: trip.currency,
        tripUrl: tripLink(tripId),
    };

    const notice = renderEvent(event, ctx);
    const url = tripLink(tripId, notice.path);

    // Email and Discord are independent: one failing must not stop the other.
    const jobs: Promise<unknown>[] = [];

    const recipients = selectRecipients(event, roster)
        .map((m) => m.email)
        .filter(Boolean);

    if (recipients.length > 0) {
        const { text, html } = renderNotice({
            heading: notice.title,
            paragraphs: notice.paragraphs,
            cta: { label: notice.ctaLabel, url },
            footerNote: `You are getting this because ${notice.reason}.`,
        });
        jobs.push(sendEmail({ to: recipients, subject: notice.title, text, html }));
    }

    const hook = storedWebhook(trip.discordWebhookUrl);
    if (notice.discord && hook.url && !hook.invalid) {
        jobs.push(
            postDiscordEmbed(
                hook.url,
                buildEmbed({
                    title: notice.title,
                    description: notice.paragraphs.join("\n"),
                    url,
                    // The live status card: who has booked, as of this post.
                    // Versioned per post so Discord never shows a stale copy.
                    imageUrl: statusCardUrl(tripId, Date.now()),
                }),
            ).then(async (result) => {
                // Discord says the webhook is gone: stop posting and let
                // settings say so, rather than failing on every event forever.
                if (!result.ok && result.invalid) {
                    await db
                        .update(trips)
                        .set({ discordWebhookUrl: markWebhookInvalid(hook.url as string) })
                        .where(eq(trips.id, tripId));
                }
            }),
        );
    }

    await Promise.allSettled(jobs);
}
