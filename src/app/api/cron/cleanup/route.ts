/**
 * Data-retention sweep (daily).
 *
 * - Nulls `segments.parsed_from_text` once it is 30 days old. The privacy
 *   policy promises pasted confirmations are deleted after 30 days.
 * - Deletes rate-limit windows older than 2 days.
 *
 * Gated on CRON_SECRET; see `src/lib/cron-auth.ts`. Idempotent.
 */

import { and, isNotNull, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { rateLimits, segments } from "@/db/schema";
import { cronGuard } from "@/lib/cron-auth";

const RETAIN_PASTED_TEXT_DAYS = 30;

export async function GET(request: Request) {
    const denied = cronGuard(request);
    if (denied) return denied;

    const cutoff = new Date(Date.now() - RETAIN_PASTED_TEXT_DAYS * 24 * 60 * 60 * 1000);

    const scrubbed = await db
        .update(segments)
        .set({ parsedFromText: null })
        .where(and(isNotNull(segments.parsedFromText), lt(segments.createdAt, cutoff)))
        .returning({ id: segments.id });

    const expired = await db
        .delete(rateLimits)
        .where(sql`${rateLimits.windowStart} < now() - interval '2 days'`)
        .returning({ key: rateLimits.key });

    return Response.json({
        ok: true,
        pastedTextCleared: scrubbed.length,
        rateLimitRowsDeleted: expired.length,
    });
}
