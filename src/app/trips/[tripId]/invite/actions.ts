"use server";

/**
 * Invite by email.
 *
 * Any member may invite (the invite link is already theirs to share).
 * Invariant 5: `requireMembership(tripId)` first. Each address gets its own
 * message containing only the invite link, so no recipient learns another's
 * address. Limited to 20 addresses a day per member.
 */

import { after } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { trips } from "@/db/schema";
import { requireMembership } from "@/lib/auth";
import { emailConfigured, inviteMessage, sendEmail } from "@/lib/email";
import { inviteUrl } from "@/lib/invite";
import { MAX_INVITES_PER_SUBMIT, parseInviteEmails } from "@/lib/invite-emails";
import { DAY, rateLimit, rateLimitMessage } from "@/lib/rate-limit";

export interface InviteEmailState {
    error?: string;
    ok?: boolean;
    message?: string;
}

const DAILY_LIMIT = 20;

export async function inviteByEmail(
    tripId: string,
    _prev: InviteEmailState,
    formData: FormData,
): Promise<InviteEmailState> {
    const { user } = await requireMembership(tripId);

    const parsed = parseInviteEmails(String(formData.get("emails") ?? ""));

    if (parsed.valid.length === 0 && parsed.invalid.length === 0) {
        return { error: "Enter at least one email address." };
    }
    if (parsed.invalid.length > 0) {
        return { error: `Check these addresses: ${parsed.invalid.slice(0, 3).join(", ")}.` };
    }
    if (parsed.overLimit) {
        return { error: `Invite up to ${MAX_INVITES_PER_SUBMIT} people at a time.` };
    }
    if (!emailConfigured()) {
        return { error: "Email is not set up on this server. Share the invite link instead." };
    }

    // One counter tick per address, so the 20/day cap is on addresses.
    for (let i = 0; i < parsed.valid.length; i++) {
        const limit = await rateLimit(`invite-email:${user.id}`, {
            limit: DAILY_LIMIT,
            windowMs: DAY,
        });
        if (!limit.ok) {
            return {
                error: `You can invite ${DAILY_LIMIT} addresses a day. ${rateLimitMessage(limit)}`,
            };
        }
    }

    const [trip] = await db
        .select({ name: trips.name, inviteCode: trips.inviteCode })
        .from(trips)
        .where(eq(trips.id, tripId));
    if (!trip) return { error: "Trip not found." };

    const link = inviteUrl(trip.inviteCode);
    for (const recipient of parsed.valid) {
        const message = inviteMessage({
            tripName: trip.name,
            inviterName: user.displayName,
            inviteUrl: link,
            recipient,
        });
        after(() => sendEmail(message));
    }

    const n = parsed.valid.length;
    return {
        ok: true,
        message: `Invitation${n === 1 ? "" : "s"} sent to ${n} ${n === 1 ? "address" : "addresses"}.`,
    };
}
