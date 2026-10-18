"use client";

/**
 * Accept-invite button.
 *
 * Joining is a mutation, so it is a POST the user makes deliberately — never
 * something that happens just because a link was opened or prefetched.
 */

import { useActionState } from "react";
import { CircleAlert, UserPlus } from "lucide-react";
import { joinTrip, type JoinState } from "@/app/trips/actions";

const EMPTY: JoinState = {};

export function JoinForm({ code, tripName }: { code: string; tripName: string }) {
    const [state, formAction, pending] = useActionState(joinTrip, EMPTY);

    return (
        <form action={formAction} className="flex flex-col gap-4">
            <input type="hidden" name="code" value={code} />

            {state.error && (
                <p role="alert" className="q-form-error">
                    <CircleAlert size={16} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
                    <span>{state.error}</span>
                </p>
            )}

            <button type="submit" className="q-btn q-btn-primary w-full" disabled={pending}>
                <UserPlus size={18} strokeWidth={1.75} aria-hidden="true" />
                <span>{pending ? "Joining…" : `Join ${tripName}`}</span>
            </button>
        </form>
    );
}
