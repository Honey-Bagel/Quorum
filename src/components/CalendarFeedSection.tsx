"use client";

/**
 * "Subscribe in your calendar" — any member can enable the feed.
 *
 * The page passes the feed URLs only to signed-in members; the token in them
 * is the credential, so Reset issues a new one and the old link stops working.
 */

import { useActionState, useState } from "react";
import { Calendar, Check, CircleAlert, Copy } from "lucide-react";
import {
    enableCalendarFeed,
    resetCalendarFeed,
    type IntegrationFormState,
} from "@/app/trips/[tripId]/settings/integrations-actions";

const EMPTY: IntegrationFormState = {};

export function CalendarFeedSection({
    tripId,
    urls,
}: {
    tripId: string;
    /** Null until the feed is enabled. */
    urls: { webcal: string; https: string } | null;
}) {
    const [enableState, enable, enabling] = useActionState(
        enableCalendarFeed.bind(null, tripId),
        EMPTY,
    );
    const [resetState, reset, resetting] = useActionState(
        resetCalendarFeed.bind(null, tripId),
        EMPTY,
    );
    const [copied, setCopied] = useState(false);

    async function copy() {
        if (!urls) return;
        try {
            await navigator.clipboard.writeText(urls.https);
            setCopied(true);
        } catch {
            setCopied(false);
        }
    }

    const error = enableState.error ?? resetState.error;

    return (
        <section className="q-card p-5 sm:p-6" aria-labelledby="calendar-heading">
            <h2 id="calendar-heading" className="q-card-title">
                Subscribe in your calendar
            </h2>
            <p className="q-caption mt-1.5">
                A live feed of the trip&apos;s shared dates: the everyone-here window,
                activities and the decision deadline. It updates as the trip does, and it
                contains no names, emails or travel details.
            </p>

            {urls ? (
                <div className="mt-4 flex flex-col gap-3">
                    <a href={urls.webcal} className="q-btn q-btn-secondary !py-2 !px-3 self-start">
                        <Calendar size={16} strokeWidth={1.75} aria-hidden="true" />
                        <span className="text-[13px]">Open in your calendar app</span>
                    </a>
                    <div className="flex flex-wrap items-center gap-2">
                        <input
                            readOnly
                            value={urls.https}
                            aria-label="Calendar feed link"
                            onFocus={(e) => e.currentTarget.select()}
                            className="q-input flex-1 min-w-0 font-mono text-[13px]"
                        />
                        <button
                            type="button"
                            onClick={copy}
                            className="q-btn q-btn-secondary !py-2 !px-3"
                        >
                            {copied ? (
                                <Check size={16} strokeWidth={2} aria-hidden="true" />
                            ) : (
                                <Copy size={16} strokeWidth={1.75} aria-hidden="true" />
                            )}
                            <span className="text-[13px]">{copied ? "Copied" : "Copy link"}</span>
                        </button>
                    </div>
                    <p className="q-hint" aria-live="polite">
                        Anyone with this link can read the feed. For Google Calendar, use
                        Other calendars, From URL, and paste the copied link.
                    </p>
                    <form action={reset} className="pt-3 border-t border-[var(--border)]">
                        <button
                            type="submit"
                            className="q-btn q-btn-quiet !py-2 !px-3 text-[13px]"
                            disabled={resetting}
                        >
                            {resetting ? "Resetting…" : "Reset link"}
                        </button>
                        <span className="q-caption ml-2">
                            Stops the current link working and issues a new one.
                        </span>
                    </form>
                    {resetState.message && (
                        <p className="q-caption" role="status">
                            {resetState.message}
                        </p>
                    )}
                </div>
            ) : (
                <form action={enable} className="mt-4">
                    <button
                        type="submit"
                        className="q-btn q-btn-secondary !py-2 !px-3"
                        disabled={enabling}
                    >
                        <Calendar size={16} strokeWidth={1.75} aria-hidden="true" />
                        <span className="text-[13px]">
                            {enabling ? "Enabling…" : "Create calendar link"}
                        </span>
                    </button>
                </form>
            )}

            {error && (
                <p className="q-form-error mt-4">
                    <CircleAlert size={15} strokeWidth={1.75} aria-hidden="true" />
                    {error}
                </p>
            )}
        </section>
    );
}
