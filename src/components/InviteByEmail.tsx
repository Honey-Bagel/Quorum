"use client";

import { useActionState } from "react";
import { Check, CircleAlert, Mail } from "lucide-react";
import { inviteByEmail, type InviteEmailState } from "@/app/trips/[tripId]/invite/actions";

const EMPTY: InviteEmailState = {};

export function InviteByEmail({ tripId }: { tripId: string }) {
    const [state, action, pending] = useActionState(inviteByEmail.bind(null, tripId), EMPTY);

    return (
        <form action={action} className="flex flex-col gap-2">
            <label htmlFor="invite-emails" className="q-label">
                Email addresses
            </label>
            <textarea
                id="invite-emails"
                name="emails"
                rows={3}
                placeholder="maya@example.com, sam@example.com"
                className="q-input"
                required
            />
            <p className="q-hint">
                Up to 10 at a time, separated by commas or new lines. Each person gets their
                own email with the invite link; nobody sees anyone else&apos;s address.
            </p>
            <div>
                <button type="submit" className="q-btn q-btn-secondary" disabled={pending}>
                    <Mail size={16} strokeWidth={1.75} aria-hidden="true" />
                    <span>{pending ? "Sending…" : "Send invitations"}</span>
                </button>
            </div>
            <div aria-live="polite">
                {state.error && (
                    <p className="q-form-error">
                        <CircleAlert size={15} strokeWidth={1.75} aria-hidden="true" />
                        {state.error}
                    </p>
                )}
                {state.ok && state.message && (
                    <p className="q-caption flex items-center gap-1.5">
                        <Check size={15} strokeWidth={2} aria-hidden="true" />
                        {state.message}
                    </p>
                )}
            </div>
        </form>
    );
}
