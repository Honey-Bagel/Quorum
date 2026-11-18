/**
 * Calendar feed tokens — pure, so the route and the settings screen share them.
 *
 * The token IS the credential for the feed: a calendar app polls the URL with
 * no session, so whoever holds the link can read the trip's calendar. 32 random
 * bytes (256 bits) makes it unguessable; resetting it replaces the column and
 * the old link stops resolving.
 */

import { randomBytes, timingSafeEqual } from "node:crypto";

/** 32 bytes as base64url is 43 characters. */
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function generateCalendarToken(): string {
    return randomBytes(32).toString("base64url");
}

/** Cheap shape check, so junk never reaches the database. */
export function isWellFormedToken(value: string): boolean {
    return TOKEN_PATTERN.test(value);
}

/** Constant-time comparison; false on any length mismatch. */
export function tokensMatch(provided: string, stored: string | null): boolean {
    if (!stored) return false;
    const a = Buffer.from(provided);
    const b = Buffer.from(stored);
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
}

/** The two forms of the feed URL: webcal:// to subscribe, https:// to copy. */
export function calendarFeedUrls(token: string, appUrl?: string) {
    const base = appUrl ?? process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
    const https = new URL(`/api/calendar/${token}`, base).toString();
    return { https, webcal: https.replace(/^https?:/, "webcal:") };
}
