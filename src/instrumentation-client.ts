/**
 * Browser instrumentation: Sentry errors and PostHog pageviews.
 *
 * Both are off unless their NEXT_PUBLIC_ key is set. PostHog honours Do Not
 * Track, captures pageviews only (no autocapture, so no input values are ever
 * read), and records no sessions. Nothing here imports server or db modules.
 */

import * as Sentry from "@sentry/nextjs";

const sentryDsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
if (sentryDsn) {
    Sentry.init({
        dsn: sentryDsn,
        tracesSampleRate: 0,
        environment: process.env.NEXT_PUBLIC_VERCEL_ENV ?? process.env.NODE_ENV,
    });
}

const posthogKey = process.env.NEXT_PUBLIC_POSTHOG_KEY;
if (posthogKey && typeof navigator !== "undefined" && navigator.doNotTrack !== "1") {
    void import("posthog-js").then(({ default: posthog }) => {
        posthog.init(posthogKey, {
            api_host: process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com",
            autocapture: false,
            capture_pageview: "history_change",
            capture_pageleave: false,
            disable_session_recording: true,
            respect_dnt: true,
            person_profiles: "identified_only",
        });
    });
}

export function onRouterTransitionStart(
    ...args: Parameters<typeof Sentry.captureRouterTransitionStart>
) {
    if (sentryDsn) Sentry.captureRouterTransitionStart(...args);
}
