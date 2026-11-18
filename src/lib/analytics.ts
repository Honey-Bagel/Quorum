/**
 * Server-side product analytics (PostHog).
 *
 *     track(user.id, "trip_created", { members: 1 });
 *
 * No-ops without NEXT_PUBLIC_POSTHOG_KEY. Never throws and never delays a
 * response: delivery is scheduled with `after()`. Send ids and counts only —
 * never emails, names, or pasted text.
 */

import { after } from "next/server";
import { PostHog } from "posthog-node";

let client: PostHog | null | undefined;

function getClient(): PostHog | null {
    if (client !== undefined) return client;

    const key = process.env.NEXT_PUBLIC_POSTHOG_KEY;
    if (!key) {
        console.info("[analytics] NEXT_PUBLIC_POSTHOG_KEY is not set; server events are off.");
        client = null;
        return client;
    }

    // Serverless: flush every event immediately rather than batching.
    client = new PostHog(key, {
        host: process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com",
        flushAt: 1,
        flushInterval: 0,
    });
    return client;
}

export function track(
    userId: string,
    event: string,
    props: Record<string, string | number | boolean | null> = {},
): void {
    try {
        const ph = getClient();
        if (!ph) return;

        after(async () => {
            try {
                ph.capture({ distinctId: userId, event, properties: props });
                await ph.flush();
            } catch (err) {
                console.error("[analytics] could not send event", err);
            }
        });
    } catch (err) {
        // `after` throws outside a request scope; analytics must never matter.
        console.error("[analytics] could not schedule event", err);
    }
}
