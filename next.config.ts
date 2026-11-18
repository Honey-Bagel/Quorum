import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

/*
 * Content-Security-Policy.
 *
 * A static, header-based policy (no per-request nonce). Next.js emits inline
 * bootstrap scripts, and a nonce would force every page to render dynamically,
 * so script-src allows 'unsafe-inline' instead. The policy's value is in the
 * rest: it pins where scripts may load from, where the page may connect,
 * what may frame it (nothing), and where forms may post.
 *
 *  - script-src:   self + Google Maps JS. 'unsafe-eval' in dev only (React
 *                  debugging and HMR need it).
 *  - style-src:    'unsafe-inline' because Google Maps and React inject style
 *                  attributes at runtime; Google Fonts stylesheets allowed.
 *  - img-src:      Maps tiles/Places photos (gstatic, googleusercontent),
 *                  Discord avatars, data:/blob: for inline and generated images.
 *  - connect-src:  Supabase auth + Realtime (https and wss), Google Maps and
 *                  Places, Sentry ingest, PostHog. Database access is
 *                  server-side only (invariant 7), so no other origins.
 *  - worker-src:   blob: for Maps' web workers.
 *  - frame-ancestors 'none': nobody may embed Quorum (clickjacking).
 */
const csp = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} https://maps.googleapis.com https://maps.gstatic.com https://*.posthog.com`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "img-src 'self' data: blob: https://maps.googleapis.com https://maps.gstatic.com https://*.googleusercontent.com https://*.ggpht.com https://cdn.discordapp.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    [
        "connect-src 'self'",
        "https://*.supabase.co wss://*.supabase.co",
        "https://maps.googleapis.com https://maps.gstatic.com https://places.googleapis.com",
        "https://*.ingest.sentry.io https://*.ingest.us.sentry.io https://*.ingest.de.sentry.io",
        "https://*.posthog.com",
        ...(isDev ? ["ws://localhost:*", "http://localhost:*"] : []),
    ].join(" "),
    "worker-src 'self' blob:",
    "child-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
    { key: "Content-Security-Policy", value: csp },
    { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    {
        key: "Permissions-Policy",
        value: "camera=(), microphone=(), geolocation=(self)",
    },
];

const nextConfig: NextConfig = {
    async headers() {
        return [{ source: "/:path*", headers: securityHeaders }];
    },
};

export default nextConfig;
