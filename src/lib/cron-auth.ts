/**
 * Shared CRON_SECRET check for `/api/cron/*` routes.
 *
 * Vercel sends `Authorization: Bearer <CRON_SECRET>`; a manual run may use
 * `?secret=`. A blank secret must never mean "open to everyone", and the 401
 * is identical whether the secret was absent or wrong.
 */

/** Constant-time string comparison (lengths compared first, loop runs full). */
export function timingSafeEqual(provided: string, expected: string): boolean {
    if (provided.length !== expected.length) return false;

    let mismatch = 0;
    for (let i = 0; i < expected.length; i++) {
        mismatch |= provided.charCodeAt(i) ^ expected.charCodeAt(i);
    }

    return mismatch === 0;
}

/** Returns a Response to send back when the request is not allowed, else null. */
export function cronGuard(request: Request): Response | null {
    const secret = process.env.CRON_SECRET;

    if (!secret) {
        console.error("[cron] CRON_SECRET is not set; refusing to run.");
        return Response.json({ ok: false, error: "Not configured." }, { status: 503 });
    }

    const url = new URL(request.url);
    const header = request.headers.get("authorization") ?? "";
    const provided = header.startsWith("Bearer ")
        ? header.slice("Bearer ".length)
        : (url.searchParams.get("secret") ?? "");

    if (!timingSafeEqual(provided, secret)) {
        return Response.json({ ok: false, error: "Unauthorized." }, { status: 401 });
    }

    return null;
}
