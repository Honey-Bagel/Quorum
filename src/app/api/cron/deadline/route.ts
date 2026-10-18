/**
 * The decision-deadline sweep — phase 6.
 *
 * Phase 1 made the deadline resolve on screen; phase 2 made it editable. This
 * is the part that acts without anybody opening the page: once a day it finds
 * trips whose deadline is near or just passed and emits the notice.
 *
 * AUTHORIZATION. This is an unauthenticated route — there is no session on a
 * cron request — so it is gated on `CRON_SECRET`, which is already set in
 * `.env.local` and was previously read by nothing. Without the secret it
 * refuses, and it refuses in a way that does not reveal whether the secret is
 * merely missing or wrong.
 *
 * Vercel sends the secret as `Authorization: Bearer <CRON_SECRET>`. A manual
 * run can use `?secret=` instead, which is accepted because being able to
 * trigger the sweep by hand during a demo is worth more than the marginal
 * secrecy of a query string over TLS.
 *
 * IDEMPOTENCE. A cron that fires twice, or that Vercel retries, must not send
 * two notices. `writeSystemCard` de-duplicates by kind within a window, and
 * this passes a 20-hour window so a daily schedule emits at most one card per
 * trip per day. The sweep is therefore safe to run by hand at any time.
 *
 * Invariant 5 does not apply in its usual form — there is no user to check
 * membership for. The secret IS the guard, and the route reads trips directly
 * rather than going through a member-scoped data function, which is why it
 * lives under `/api/cron/` where that is obvious.
 */

import { and, isNotNull, lt } from "drizzle-orm";
import { db } from "@/db";
import { memberships, trips, users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { deadlineMessage, sendEmail } from "@/lib/email";
import { quorumIsMet } from "@/lib/commitment";
import { writeSystemCard } from "@/lib/messages";
import { deadlineStatus } from "@/lib/format";

/** How far ahead to warn. One day: the deadline is tomorrow or already here. */
const WARN_WITHIN_MS = 36 * 60 * 60 * 1000;

/** Stop nagging about a deadline this long past. */
const STALE_AFTER_MS = 3 * 24 * 60 * 60 * 1000;

export async function GET(request: Request) {
    const secret = process.env.CRON_SECRET;

    // A blank secret must not mean "open to everyone". This is the one place
    // where degrading gracefully would be exactly wrong.
    if (!secret) {
        console.error("[cron] CRON_SECRET is not set; refusing to run the sweep.");
        return Response.json({ ok: false, error: "Not configured." }, { status: 503 });
    }

    const url = new URL(request.url);
    const header = request.headers.get("authorization") ?? "";
    const provided = header.startsWith("Bearer ")
        ? header.slice("Bearer ".length)
        : (url.searchParams.get("secret") ?? "");

    if (!timingSafeEqual(provided, secret)) {
        // Deliberately identical whether the secret was absent or wrong.
        return Response.json({ ok: false, error: "Unauthorized." }, { status: 401 });
    }

    const now = Date.now();

    // Candidate trips: a deadline set, and not so long past that a notice
    // would be noise. Filtered in SQL on the upper bound, then narrowed in JS
    // on the lower — the lower bound is a business rule, not an index concern.
    const candidates = await db
        .select({
            id: trips.id,
            name: trips.name,
            decisionDeadline: trips.decisionDeadline,
        })
        .from(trips)
        .where(
            and(
                isNotNull(trips.decisionDeadline),
                lt(trips.decisionDeadline, new Date(now + WARN_WITHIN_MS)),
            ),
        );

    const results: { tripId: string; state: string; emailed: boolean }[] = [];

    for (const trip of candidates) {
        if (!trip.decisionDeadline) continue;

        const status = deadlineStatus(trip.decisionDeadline, now);

        // Already handled above for the future side; this drops the trips whose
        // deadline passed long enough ago that nobody needs telling again.
        if (status.state === "passed" && now - trip.decisionDeadline.getTime() > STALE_AFTER_MS) {
            continue;
        }

        let met = false;
        try {
            met = await quorumIsMet(trip.id);
        } catch (err) {
            console.error(`[cron] could not solve quorum for ${trip.id}`, err);
        }

        const body =
            status.state === "passed"
                ? met
                    ? "The decision deadline has passed, and quorum was met. If you have not booked yet, now is the moment."
                    : "The decision deadline has passed without quorum. The group needs to decide whether this is still happening."
                : met
                  ? "The decision deadline is here and quorum is met. Time to book."
                  : "The decision deadline is here and quorum is not met yet. A pledge counts toward everyone else's threshold.";

        // Best-effort and de-duplicated: a daily schedule, or a Vercel retry,
        // emits at most one card per trip per day.
        await writeSystemCard({
            tripId: trip.id,
            kind: "deadline",
            body,
            dedupeWithinMs: 20 * 60 * 60 * 1000,
        });

        // Email, which no-ops with a readable log while RESEND_API_KEY is
        // blank (PLAN.md decision 2) and starts working the moment it is set.
        let emailed = false;
        try {
            const recipients = await db
                .select({ email: users.email })
                .from(memberships)
                .innerJoin(users, eq(users.id, memberships.userId))
                .where(eq(memberships.tripId, trip.id));

            const base = process.env.NEXT_PUBLIC_APP_URL ?? "";

            const result = await sendEmail(
                deadlineMessage({
                    tripName: trip.name,
                    daysLeft: status.state === "passed" ? 0 : status.days,
                    quorumMet: met,
                    tripUrl: `${base}/trips/${trip.id}`,
                    recipients: recipients.map((r) => r.email).filter(Boolean),
                }),
            );

            emailed = result.sent;
        } catch (err) {
            console.error(`[cron] could not send the deadline notice for ${trip.id}`, err);
        }

        results.push({ tripId: trip.id, state: status.state, emailed });
    }

    return Response.json({
        ok: true,
        swept: candidates.length,
        notified: results.length,
        results,
    });
}

/**
 * Constant-time string comparison.
 *
 * `===` on a secret leaks its length and, in principle, its prefix through
 * timing. `node:crypto`'s own `timingSafeEqual` throws on a length mismatch,
 * which would reintroduce the leak, so the lengths are compared first and the
 * loop always runs over the full expected length.
 */
function timingSafeEqual(provided: string, expected: string): boolean {
    if (provided.length !== expected.length) return false;

    let mismatch = 0;
    for (let i = 0; i < expected.length; i++) {
        mismatch |= provided.charCodeAt(i) ^ expected.charCodeAt(i);
    }

    return mismatch === 0;
}
