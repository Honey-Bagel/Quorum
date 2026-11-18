"use client";

/**
 * Trip settings: the base currency.
 *
 * Every amount on the trip is stored in this currency (see `money.ts`), so it
 * can change only while nothing has been recorded — afterwards a change would
 * reinterpret every stored figure. When it is locked the section says so, and
 * says why, in words with an icon (invariant 6), rather than presenting a
 * select that silently does nothing.
 *
 * Built from the settings screen's existing parts (`q-card`, `q-label`,
 * `q-input`) as its own section, so the settings screen only places it.
 * Imports only the server action and pure modules — nothing db-backed.
 */

import { useActionState } from "react";
import { Check, CircleAlert, Lock } from "lucide-react";
import { CurrencySelect } from "@/components/CurrencySelect";
import { CURRENCIES } from "@/lib/currency-entry";
import {
    updateTripCurrency,
    type CurrencyFormState,
} from "@/app/trips/[tripId]/settings/currency-actions";

const EMPTY: CurrencyFormState = {};

export function TripCurrencySection({
    tripId,
    currency,
    canEdit,
    lockedBy,
}: {
    tripId: string;
    currency: string;
    /** The organizer, who can change trip details. */
    canEdit: boolean;
    /** "3 expenses and 2 journey costs" when amounts are recorded; null when unlocked. */
    lockedBy: string | null;
}) {
    const action = updateTripCurrency.bind(null, tripId);
    const [state, formAction, pending] = useActionState(action, EMPTY);
    const name = CURRENCIES.find((c) => c.code === currency)?.name ?? currency;

    return (
        <section className="q-card p-5 sm:p-6" aria-labelledby="currency-heading">
            <h2 id="currency-heading" className="q-card-title">
                Currency
            </h2>
            <p className="q-caption mt-1.5">
                Every amount on this trip is shown and stored in{" "}
                <span className="tabular">
                    {currency} ({name})
                </span>
                . Costs entered in another currency are converted once, when they are saved.
            </p>

            {lockedBy ? (
                <p className="mt-4 flex items-start gap-2 text-[14px]">
                    <Lock
                        size={16}
                        strokeWidth={1.75}
                        className="text-[var(--text-muted)] shrink-0 mt-0.5"
                        aria-hidden="true"
                    />
                    <span>
                        Locked: this trip already has {lockedBy} recorded in {currency}. Changing
                        the currency now would change what those amounts mean.
                    </span>
                </p>
            ) : canEdit ? (
                <form action={formAction} className="mt-4 flex flex-wrap items-end gap-3">
                    <CurrencySelect
                        id="trip-currency"
                        defaultValue={currency}
                        label="Base currency"
                        className="w-full sm:w-[320px]"
                    />
                    <button type="submit" className="q-btn q-btn-primary" disabled={pending}>
                        {pending ? "Saving…" : "Save currency"}
                    </button>
                </form>
            ) : (
                <p className="q-caption mt-4">Only the organizer can change it.</p>
            )}

            {state.error && (
                <p role="alert" className="q-form-error mt-3">
                    <CircleAlert size={16} strokeWidth={1.75} aria-hidden="true" />
                    <span>{state.error}</span>
                </p>
            )}
            {state.ok && !pending && (
                <p role="status" className="q-caption mt-3 flex items-center gap-1.5">
                    <Check
                        size={15}
                        strokeWidth={2}
                        className="text-[var(--success)]"
                        aria-hidden="true"
                    />
                    Saved.
                </p>
            )}
        </section>
    );
}
