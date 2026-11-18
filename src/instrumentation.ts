/**
 * Server and edge instrumentation: Sentry error reporting.
 *
 * Active only when SENTRY_DSN is set; otherwise nothing is initialised and
 * `captureRequestError` is a no-op. Only the user id is ever attached to an
 * event — never an email or a name —.
 *
 * Uses `Sentry.init` directly rather than `withSentryConfig`, so the build is
 * untouched (no source-map upload, no webpack/Turbopack plugin).
 */

import * as Sentry from "@sentry/nextjs";

export function register() {
    const dsn = process.env.SENTRY_DSN;
    if (!dsn) {
        console.info("[sentry] SENTRY_DSN is not set; server error reporting is off.");
        return;
    }

    Sentry.init({
        dsn,
        tracesSampleRate: 0,
        environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV,
    });
}

export const onRequestError = Sentry.captureRequestError;
