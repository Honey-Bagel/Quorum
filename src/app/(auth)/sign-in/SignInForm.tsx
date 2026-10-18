"use client";

/**
 * Sign-in form.
 *
 * Two paths: Discord OAuth (one click, the group's existing identity) and an
 * email magic link (no password to forget). Errors and the sent-confirmation
 * both render as text with an icon, never as color alone (invariant 6).
 */

import { useActionState } from "react";
import { CircleAlert, Mail, MailCheck } from "lucide-react";
import {
    signInWithDiscord,
    signInWithEmail,
    type AuthFormState,
} from "../actions";

const EMPTY: AuthFormState = {};

export function SignInForm({ next }: { next?: string }) {
    const [emailState, emailAction, emailPending] = useActionState(signInWithEmail, EMPTY);
    const [discordState, discordAction, discordPending] = useActionState(
        signInWithDiscord,
        EMPTY,
    );

    if (emailState.sent) {
        return (
            <div className="q-banner-info" role="status">
                <MailCheck size={22} strokeWidth={1.75} className="shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                    <p className="font-semibold">Check your email</p>
                    <p className="q-caption mt-1">
                        We sent a sign-in link to <strong>{emailState.sent}</strong>. It opens
                        Quorum and signs you in — no password needed.
                    </p>
                </div>
            </div>
        );
    }

    return (
        <div className="flex flex-col gap-5">
            <form action={discordAction}>
                {next && <input type="hidden" name="next" value={next} />}
                <button
                    type="submit"
                    className="q-btn q-btn-secondary w-full"
                    disabled={discordPending}
                >
                    <DiscordMark />
                    <span>{discordPending ? "Opening Discord…" : "Continue with Discord"}</span>
                </button>
            </form>

            {discordState.error && <FormError message={discordState.error} />}

            <div className="flex items-center gap-3" aria-hidden="true">
                <span className="h-px flex-1 bg-[var(--border)]" />
                <span className="q-caption">or</span>
                <span className="h-px flex-1 bg-[var(--border)]" />
            </div>

            <form action={emailAction} className="flex flex-col gap-3">
                {next && <input type="hidden" name="next" value={next} />}
                <div>
                    <label htmlFor="email" className="q-label">
                        Email
                    </label>
                    <input
                        id="email"
                        name="email"
                        type="email"
                        autoComplete="email"
                        required
                        placeholder="you@example.com"
                        className="q-input mt-1.5"
                        aria-describedby={emailState.error ? "email-error" : undefined}
                    />
                </div>

                {emailState.error && <FormError message={emailState.error} id="email-error" />}

                <button type="submit" className="q-btn q-btn-primary w-full" disabled={emailPending}>
                    <Mail size={18} strokeWidth={1.75} aria-hidden="true" />
                    <span>{emailPending ? "Sending…" : "Email me a sign-in link"}</span>
                </button>
            </form>
        </div>
    );
}

function FormError({ message, id }: { message: string; id?: string }) {
    return (
        <p id={id} role="alert" className="q-form-error">
            <CircleAlert size={16} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
            <span>{message}</span>
        </p>
    );
}

/** Discord's mark. Inline so the CSP does not need a remote image host. */
function DiscordMark() {
    return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M20.3 4.4A19.8 19.8 0 0 0 15.4 3l-.3.5a14 14 0 0 1 4.3 2.2 17.7 17.7 0 0 0-14.8 0A14 14 0 0 1 8.9 3.5L8.6 3a19.8 19.8 0 0 0-4.9 1.4C.6 9 0 13.4.3 17.8A19.9 19.9 0 0 0 6.3 21l1.3-2a13 13 0 0 1-2-1l.5-.4a14.2 14.2 0 0 0 11.8 0l.5.4a13 13 0 0 1-2 1l1.3 2a19.9 19.9 0 0 0 6-3.2c.4-5.1-.6-9.5-3.4-13.4ZM8.3 15.2c-1.2 0-2.1-1.1-2.1-2.4S7.1 10.4 8.3 10.4s2.2 1.1 2.2 2.4-1 2.4-2.2 2.4Zm7.4 0c-1.2 0-2.1-1.1-2.1-2.4s.9-2.4 2.1-2.4 2.2 1.1 2.2 2.4-1 2.4-2.2 2.4Z" />
        </svg>
    );
}
