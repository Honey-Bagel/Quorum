"use server";

/**
 * Discord webhook and calendar feed writes.
 *
 * Invariant 5: every action guards on the tripId itself. The Discord actions
 * are organizer-only (`requireOrganizer`); the calendar feed is any member's.
 *
 * The webhook URL is a secret. It is written here and read back only by the
 * server (`notify.ts`, the settings page, which sends the browser a masked
 * form). No action returns it.
 */

import { revalidatePath } from "next/cache";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { trips } from "@/db/schema";
import { requireMembership, requireOrganizer } from "@/lib/auth";
import {
    buildEmbed,
    markWebhookInvalid,
    parseWebhookUrl,
    postDiscordEmbed,
    storedWebhook,
} from "@/lib/discord";
import { generateCalendarToken } from "@/lib/calendar-token";
import { MINUTE, rateLimit, rateLimitMessage } from "@/lib/rate-limit";
import { tripLink } from "@/lib/email";
import { statusCardUrl } from "@/lib/status-card";

export interface IntegrationFormState {
    error?: string;
    ok?: boolean;
    message?: string;
}

function refresh(tripId: string) {
    revalidatePath(`/trips/${tripId}/settings`);
}

export async function saveDiscordWebhook(
    tripId: string,
    _prev: IntegrationFormState,
    formData: FormData,
): Promise<IntegrationFormState> {
    await requireOrganizer(tripId);

    const parsed = parseWebhookUrl(String(formData.get("webhookUrl") ?? ""));
    if (!parsed) {
        return {
            error: "That is not a Discord webhook URL. It looks like https://discord.com/api/webhooks/<id>/<token>.",
        };
    }

    await db.update(trips).set({ discordWebhookUrl: parsed.url }).where(eq(trips.id, tripId));

    refresh(tripId);
    return { ok: true, message: "Webhook saved. Send a test message to check it." };
}

export async function sendDiscordTest(
    tripId: string,
    _prev: IntegrationFormState,
    _formData: FormData,
): Promise<IntegrationFormState> {
    const { user } = await requireOrganizer(tripId);

    const limit = await rateLimit(`discord-test:${user.id}`, { limit: 5, windowMs: MINUTE });
    if (!limit.ok) return { error: rateLimitMessage(limit) };

    const [trip] = await db
        .select({ name: trips.name, hook: trips.discordWebhookUrl })
        .from(trips)
        .where(eq(trips.id, tripId));

    const hook = storedWebhook(trip?.hook ?? null);
    if (!hook.url) return { error: "Add a webhook first." };

    const result = await postDiscordEmbed(
        hook.url,
        buildEmbed({
            title: `${trip.name}: test message`,
            description:
                "This channel is connected to the trip. Updates will be posted here, each with the trip's current status card.",
            url: tripLink(tripId),
            imageUrl: statusCardUrl(tripId, Date.now()),
        }),
    );

    if (result.ok) {
        // A webhook that works again clears an earlier "no longer valid".
        if (hook.invalid) {
            await db.update(trips).set({ discordWebhookUrl: hook.url }).where(eq(trips.id, tripId));
            refresh(tripId);
        }
        return { ok: true, message: "Test message sent. Check the channel." };
    }

    if (result.invalid) {
        await db
            .update(trips)
            .set({ discordWebhookUrl: markWebhookInvalid(hook.url) })
            .where(eq(trips.id, tripId));
        refresh(tripId);
        return { error: "Discord rejected this webhook. It may have been deleted." };
    }

    return { error: result.detail };
}

export async function removeDiscordWebhook(
    tripId: string,
    _prev: IntegrationFormState,
    _formData: FormData,
): Promise<IntegrationFormState> {
    await requireOrganizer(tripId);
    await db.update(trips).set({ discordWebhookUrl: null }).where(eq(trips.id, tripId));
    refresh(tripId);
    return { ok: true, message: "Discord channel disconnected." };
}

/** Turn the subscription feed on. Any member. Idempotent. */
export async function enableCalendarFeed(
    tripId: string,
    _prev: IntegrationFormState,
    _formData: FormData,
): Promise<IntegrationFormState> {
    await requireMembership(tripId);

    // Only fills an empty token, so two members enabling at once agree on one.
    await db
        .update(trips)
        .set({ calendarToken: generateCalendarToken() })
        .where(and(eq(trips.id, tripId), isNull(trips.calendarToken)));

    refresh(tripId);
    return { ok: true };
}

/** Replace the token; the old link stops working immediately. Any member. */
export async function resetCalendarFeed(
    tripId: string,
    _prev: IntegrationFormState,
    _formData: FormData,
): Promise<IntegrationFormState> {
    await requireMembership(tripId);

    await db
        .update(trips)
        .set({ calendarToken: generateCalendarToken() })
        .where(eq(trips.id, tripId));

    refresh(tripId);
    return { ok: true, message: "New link issued. The old one no longer works." };
}
