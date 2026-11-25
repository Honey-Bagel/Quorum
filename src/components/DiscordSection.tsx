"use client";

/**
 * Organizer-only Discord channel webhook settings.
 *
 * The page sends only a masked form of the webhook, never the URL. Status is
 * text plus an icon (invariant 6).
 */

import { useActionState } from "react";
import { Check, CircleAlert, MessageSquare, Trash2 } from "lucide-react";
import {
    removeDiscordWebhook,
    saveDiscordWebhook,
    sendDiscordTest,
    type IntegrationFormState,
} from "@/app/trips/[tripId]/settings/integrations-actions";

const EMPTY: IntegrationFormState = {};

export function DiscordSection({
    tripId,
    masked,
    invalid,
    cardUrl = null,
}: {
    /** The trip's live status card, previewed here; null without a server secret. */
    cardUrl?: string | null;
    tripId: string;
    /** Masked webhook, or null when none is connected. */
    masked: string | null;
    /** Discord has rejected the saved webhook. */
    invalid: boolean;
}) {
    const [saveState, save, saving] = useActionState(saveDiscordWebhook.bind(null, tripId), EMPTY);
    const [testState, test, testing] = useActionState(sendDiscordTest.bind(null, tripId), EMPTY);
    const [removeState, remove, removing] = useActionState(
        removeDiscordWebhook.bind(null, tripId),
        EMPTY,
    );

    const feedback = [saveState, testState, removeState].find((s) => s.error || s.message);

    return (
        <section className="q-card p-5 sm:p-6" aria-labelledby="discord-heading">
            <h2 id="discord-heading" className="q-card-title">
                Discord channel
            </h2>
            <p className="q-caption mt-1.5">
                Post trip updates to a Discord channel: quorum met, the shared window
                shrinking, deadlines, new members, confirmed activities, expenses,
                payments and dates. Pledges are never named.
            </p>

            {cardUrl && (
                <figure className="mt-4">
                    {/* eslint-disable-next-line @next/next/no-img-element -- a generated route image, not a static asset */}
                    <img
                        src={cardUrl}
                        alt="The trip status card: trip name, dates, and how many people have booked, pledged or not decided yet."
                        width={600}
                        height={315}
                        className="w-full max-w-[420px] h-auto rounded-lg border border-[var(--border)]"
                    />
                    <figcaption className="q-caption mt-2">
                        Every post carries this card, redrawn with the trip as it stands. It shows
                        counts only, never names.
                    </figcaption>
                </figure>
            )}

            {masked && (
                <p className="mt-4 flex items-start gap-2 text-[14px]" role="status">
                    {invalid ? (
                        <CircleAlert
                            size={18}
                            strokeWidth={1.75}
                            className="text-[var(--danger)] shrink-0 mt-0.5"
                            aria-hidden="true"
                        />
                    ) : (
                        <MessageSquare
                            size={18}
                            strokeWidth={1.75}
                            className="text-[var(--text-muted)] shrink-0 mt-0.5"
                            aria-hidden="true"
                        />
                    )}
                    <span className="min-w-0">
                        <span className="block font-medium">
                            {invalid ? "Webhook no longer valid" : "Connected"}
                        </span>
                        <span className="block tabular font-mono text-[13px] text-[var(--text-muted)] break-all">
                            {masked}
                        </span>
                        {invalid && (
                            <span className="block q-caption mt-1">
                                Discord rejected it, so nothing is being posted. Paste a new
                                webhook below.
                            </span>
                        )}
                    </span>
                </p>
            )}

            <form action={save} className="mt-4 flex flex-col gap-2">
                <label htmlFor="discord-webhook" className="q-label">
                    {masked ? "Replace webhook URL" : "Webhook URL"}
                </label>
                <div className="flex flex-wrap items-center gap-2">
                    <input
                        id="discord-webhook"
                        name="webhookUrl"
                        type="password"
                        autoComplete="off"
                        spellCheck={false}
                        placeholder="https://discord.com/api/webhooks/…"
                        className="q-input flex-1 min-w-0 text-[13px]"
                        required
                    />
                    <button type="submit" className="q-btn q-btn-secondary !py-2 !px-3" disabled={saving}>
                        {saving ? "Saving…" : "Save"}
                    </button>
                </div>
                <p className="q-hint">
                    In Discord: channel settings, Integrations, Webhooks, copy the URL.
                    Anyone with it can post to that channel, so it is stored on the server
                    and shown masked.
                </p>
            </form>

            {masked && (
                <div className="flex flex-wrap items-center gap-2 mt-4 pt-4 border-t border-[var(--border)]">
                    <form action={test}>
                        <button
                            type="submit"
                            className="q-btn q-btn-secondary !py-2 !px-3 text-[13px]"
                            disabled={testing}
                        >
                            {testing ? "Sending…" : "Send test message"}
                        </button>
                    </form>
                    <form action={remove}>
                        <button
                            type="submit"
                            className="q-btn q-btn-quiet !py-2 !px-3 text-[13px]"
                            disabled={removing}
                        >
                            <Trash2 size={15} strokeWidth={1.75} aria-hidden="true" />
                            Remove
                        </button>
                    </form>
                </div>
            )}

            <div aria-live="polite">
                {feedback?.error && (
                    <p className="q-form-error mt-4">
                        <CircleAlert size={15} strokeWidth={1.75} aria-hidden="true" />
                        {feedback.error}
                    </p>
                )}
                {!feedback?.error && feedback?.message && (
                    <p className="q-banner-info mt-4" role="status">
                        <Check
                            size={18}
                            strokeWidth={2}
                            className="text-[var(--success)] shrink-0 mt-0.5"
                            aria-hidden="true"
                        />
                        <span className="text-[14px]">{feedback.message}</span>
                    </p>
                )}
            </div>
        </section>
    );
}
