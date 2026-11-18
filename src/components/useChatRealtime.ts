"use client";

/**
 * Keep the chat thread fresh.
 *
 * Subscribes to a per-trip Supabase Broadcast channel used purely as a change
 * signal: the server broadcasts a content-free "changed" event after a
 * message is written, and this calls `router.refresh()` (debounced), which
 * re-runs the server component and its membership guard. No data is read
 * through the realtime connection (invariant 7).
 *
 * If Supabase env is missing or the subscription fails or drops, it falls back
 * to polling every 60 seconds.
 */

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createBrowserSupabase } from "@/lib/supabase-browser";

const FALLBACK_POLL_MS = 60_000;
const DEBOUNCE_MS = 300;

export function useChatRealtime(topic: string) {
    const router = useRouter();

    useEffect(() => {
        let poll: ReturnType<typeof setInterval> | null = null;
        let debounce: ReturnType<typeof setTimeout> | null = null;

        const startPolling = () => {
            if (poll === null) poll = setInterval(() => router.refresh(), FALLBACK_POLL_MS);
        };
        const stopPolling = () => {
            if (poll !== null) {
                clearInterval(poll);
                poll = null;
            }
        };

        const supabase = createBrowserSupabase();
        if (!supabase) {
            startPolling();
            return stopPolling;
        }

        const channel = supabase
            .channel(topic)
            .on("broadcast", { event: "changed" }, () => {
                if (debounce) clearTimeout(debounce);
                debounce = setTimeout(() => router.refresh(), DEBOUNCE_MS);
            })
            .subscribe((status) => {
                if (status === "SUBSCRIBED") {
                    stopPolling();
                    // A change may have landed while the socket was down.
                    router.refresh();
                } else if (
                    status === "CHANNEL_ERROR" ||
                    status === "TIMED_OUT" ||
                    status === "CLOSED"
                ) {
                    startPolling();
                }
            });

        return () => {
            if (debounce) clearTimeout(debounce);
            stopPolling();
            void supabase.removeChannel(channel);
        };
    }, [router, topic]);
}
