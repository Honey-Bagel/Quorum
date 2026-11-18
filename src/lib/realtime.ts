/**
 * Realtime chat signal — Supabase Broadcast used purely as "something changed".
 *
 * Invariant 7 stays intact: the browser never reads data from Supabase. After
 * a message or system card is written, the SERVER posts a content-free
 * `changed` event to a per-trip channel through the Realtime REST broadcast
 * endpoint; subscribed clients respond by calling `router.refresh()`, which
 * re-runs the server component and its membership guard. The payload is empty:
 * no message text, no names.
 *
 * Channel names. If a server secret exists the topic is an HMAC of the trip
 * id, so a client that only knows a trip id cannot listen; the server hands
 * the topic to members through the chat page. With no secret it falls back to
 * the trip id (the signal still carries nothing worth stealing).
 *
 * Best-effort: missing env, a timeout or an error is logged and ignored.
 * Clients fall back to slow polling when the subscription is unavailable.
 */

import { createHmac } from "node:crypto";

export function chatTopic(tripId: string): string {
    const secret = process.env.REALTIME_TOPIC_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!secret) return `chat:${tripId}`;
    return `chat:${createHmac("sha256", secret).update(tripId).digest("base64url").slice(0, 32)}`;
}

let warned = false;

export async function broadcastChatChanged(tripId: string): Promise<void> {
    const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    if (!base || !key) {
        if (!warned) {
            warned = true;
            console.info("[realtime] Supabase env not set; chat falls back to polling.");
        }
        return;
    }

    try {
        const res = await fetch(`${base.replace(/\/$/, "")}/realtime/v1/api/broadcast`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                apikey: key,
                Authorization: `Bearer ${key}`,
            },
            body: JSON.stringify({
                messages: [
                    { topic: chatTopic(tripId), event: "changed", payload: {}, private: false },
                ],
            }),
            signal: AbortSignal.timeout(3000),
        });
        if (!res.ok) console.error(`[realtime] broadcast answered ${res.status}`);
    } catch (err) {
        console.error("[realtime] broadcast failed", err instanceof Error ? err.message : err);
    }
}
