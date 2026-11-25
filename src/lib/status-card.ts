/**
 * The trip status card: an image Discord shows under every Quorum post,
 * redrawn each time ("4 of 6 booked · 1 pledged"), so the channel always has
 * the current state of the trip without anyone opening the app.
 *
 * The image URL is public by necessity (Discord fetches it with no session),
 * so it must not carry the invite code: anyone in a large server could join
 * the trip with it. It carries the trip id and an HMAC of it instead, which
 * proves the server issued the link and grants nothing else.
 *
 * What the card shows is the invite preview's public set (design decision
 * 2026-10-17): trip name, destination, dates, member count and commitment
 * counts. Never a name, an avatar or a pledge threshold.
 */

import { createHmac, timingSafeEqual } from "node:crypto";
import type { TripStage } from "./stage";

function secret(): string | null {
    return (
        process.env.STATUS_CARD_SECRET ||
        process.env.CRON_SECRET ||
        process.env.SUPABASE_SERVICE_ROLE_KEY ||
        null
    );
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function mac(tripId: string, key: string): string {
    return createHmac("sha256", key).update(`status-card:${tripId}`).digest("base64url").slice(0, 32);
}

/** "<tripId>.<mac>", or null when no server secret is configured. */
export function statusCardToken(tripId: string, key: string | null = secret()): string | null {
    if (!key || !UUID.test(tripId)) return null;
    return `${tripId}.${mac(tripId, key)}`;
}

/** The trip id a token was issued for, or null when it does not verify. */
export function verifyStatusCardToken(
    token: string,
    key: string | null = secret(),
): string | null {
    if (!key) return null;
    const dot = token.indexOf(".");
    if (dot < 0) return null;
    const tripId = token.slice(0, dot);
    if (!UUID.test(tripId)) return null;
    const given = Buffer.from(token.slice(dot + 1));
    const expected = Buffer.from(mac(tripId, key));
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
    return tripId;
}

/**
 * Absolute URL for the card. `version` changes per post so Discord does not
 * show a cached image from the last one.
 */
export function statusCardUrl(tripId: string, version: number | string): string | null {
    const token = statusCardToken(tripId);
    if (!token) return null;
    const base = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
    return new URL(`/api/status-card/${token}?v=${encodeURIComponent(String(version))}`, base).toString();
}

/** Same-origin path for the card, for previewing it inside the app. */
export function statusCardPath(tripId: string): string | null {
    const token = statusCardToken(tripId);
    return token ? `/api/status-card/${token}` : null;
}

export interface StatusCounts {
    total: number;
    committed: number;
    pledged: number;
    out: number;
}

/** "4 of 6 booked · 1 pledged · 1 undecided". Words, never colour alone. */
export function statusLine(c: StatusCounts): string {
    const undecided = Math.max(0, c.total - c.committed - c.pledged - c.out);
    const parts = [`${c.committed} of ${c.total} booked`];
    if (c.pledged) parts.push(`${c.pledged} pledged`);
    if (undecided) parts.push(`${undecided} undecided`);
    if (c.out) parts.push(`${c.out} out`);
    return parts.join(" · ");
}

/**
 * The card's main line for the trip's stage. Commitment counts only matter
 * while the group is deciding and booking; once the trip is on or over, the
 * card says that instead of a booking tally nobody needs any more.
 */
export function stageLine(
    stage: TripStage,
    c: StatusCounts,
    day?: { number: number; count: number } | null,
): string {
    if (stage === "on-the-ground") {
        return day && day.number >= 1 && day.number <= day.count
            ? `Happening now · day ${day.number} of ${day.count}`
            : "Happening now";
    }
    if (stage === "wrap-up") return "The trip is over · time to settle up";
    return statusLine(c);
}

export const STAGE_NAME: Record<TripStage, string> = {
    forming: "Getting together",
    booking: "Booking",
    "on-the-ground": "On the ground",
    "wrap-up": "Wrap-up",
};
