/**
 * Fixed-window rate limiting, backed by the `rate_limits` table.
 *
 * Used on anything a signed-in user can trigger that costs money or fans out
 * to other people: the LLM parser, chat, invites, magic links. Postgres
 * rather than Redis because the app already has exactly one stateful service
 * and the volumes here are tiny.
 *
 *     const rl = await rateLimit(`parse:${user.id}`, { limit: 20, windowMs: HOUR });
 *     if (!rl.ok) return { error: rateLimitMessage(rl) };
 *
 * FAILS OPEN. If the counter cannot be written the action proceeds and the
 * failure is logged: a rate limiter that takes the app down when the
 * database hiccups is worse than one that briefly lets a burst through.
 */

import { sql } from "drizzle-orm";
import { db } from "@/db";
import { rateLimits } from "@/db/schema";

export interface RateLimitResult {
    ok: boolean;
    /** Calls made in the current window, including this one. */
    count: number;
    limit: number;
    /** Milliseconds until the window resets. */
    retryAfterMs: number;
}

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

export async function rateLimit(
    key: string,
    { limit, windowMs }: { limit: number; windowMs: number },
    now: number = Date.now(),
): Promise<RateLimitResult> {
    const windowStart = new Date(Math.floor(now / windowMs) * windowMs);
    const retryAfterMs = windowStart.getTime() + windowMs - now;

    try {
        const [row] = await db
            .insert(rateLimits)
            .values({ key, windowStart, count: 1 })
            .onConflictDoUpdate({
                target: [rateLimits.key, rateLimits.windowStart],
                set: { count: sql`${rateLimits.count} + 1` },
            })
            .returning({ count: rateLimits.count });

        // Opportunistic cleanup: roughly 1 call in 200 sweeps expired windows.
        if (Math.random() < 0.005) {
            void db
                .delete(rateLimits)
                .where(sql`${rateLimits.windowStart} < now() - interval '2 days'`)
                .catch(() => {});
        }

        const count = row?.count ?? 1;
        return { ok: count <= limit, count, limit, retryAfterMs };
    } catch (err) {
        console.error(`[rate-limit] could not record ${key}; allowing`, err);
        return { ok: true, count: 0, limit, retryAfterMs: 0 };
    }
}

/** "Too many attempts. Try again in 12 minutes." */
export function rateLimitMessage(result: RateLimitResult): string {
    const minutes = Math.max(1, Math.ceil(result.retryAfterMs / MINUTE));
    const when =
        minutes >= 90
            ? `${Math.ceil(minutes / 60)} hours`
            : `${minutes} minute${minutes === 1 ? "" : "s"}`;
    return `Too many attempts. Try again in ${when}.`;
}
