"use client";

/**
 * Settle up — the simplified transfers, from mockups/balance.html, plus the
 * ledger of payments people have recorded against them.
 *
 * Every figure here comes from `simplifyDebts` in `burden.ts`, which nets each
 * member to a single balance through the same `splitCents` the burden chart
 * reads, then subtracts recorded payments. That shared dependency is
 * invariant 3, and it is the reason this component does no arithmetic of its
 * own: a "total you owe" computed here from the rendered rows would be a
 * second source of truth, so it arrives already summed in `SettleModel`.
 *
 * Recording a payment ("Mark as paid", or the form below the list) writes a
 * `settlements` row and nothing else. The burden never reads those rows, so a
 * repayment can change who still owes whom but never what the trip cost
 * anyone. Undo deletes the row.
 *
 * Payment links open the payee's own Venmo or PayPal page with the amount
 * filled in. The app never moves money; a payment counts here only once
 * someone records it.
 *
 * Invariant 6: direction is carried by an arrow glyph and the words "pays",
 * never by the colour of a row.
 */

import { useActionState, useId, useState } from "react";
import {
    ArrowRight,
    Check,
    CircleAlert,
    ExternalLink,
    HandCoins,
    Plus,
    Undo2,
    X,
} from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { money } from "@/lib/format";
import { minorToInput } from "@/lib/money";
import { amountPlaceholder } from "@/lib/currency-entry";
import type { BalancePerson, PaymentRow, SettleModel, TransferRow } from "@/lib/balance";
import {
    deleteSettlement,
    recordSettlement,
    type SettlementState,
} from "@/app/trips/[tripId]/balance/actions";

const EMPTY: SettlementState = {};

/**
 * The header's disclosure button.
 *
 * The comp puts this in the page header and the panel it controls at the
 * bottom of the page, so the open state cannot live in either one — it belongs
 * to `BalanceScreen`, which renders both. That is also why these are two
 * exports rather than one component with a trigger inside it.
 */
export function SettleUpButton({
    open,
    onToggle,
    panelId,
    count,
}: {
    open: boolean;
    onToggle: () => void;
    panelId: string;
    count: number;
}) {
    return (
        <button
            type="button"
            className="q-btn q-btn-primary"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={onToggle}
        >
            Settle up
            {count > 0 && (
                <span className="q-btn-count tabular">
                    {count}
                    <span className="q-sr-only"> payments</span>
                </span>
            )}
        </button>
    );
}

export function SettleUpPanel({
    id,
    tripId,
    settle,
    people,
    currency,
    hasExpenses,
    onClose,
}: {
    id: string;
    tripId: string;
    settle: SettleModel;
    /** The roster, for the record-a-payment form. */
    people: BalancePerson[];
    currency: string;
    hasExpenses: boolean;
    onClose: () => void;
}) {
    // `formKey` remounts the form after each use so it opens empty next time.
    const [recording, setRecording] = useState(false);
    const [formKey, setFormKey] = useState(0);
    const formId = useId();

    return (
        <section className="q-card p-5 sm:p-6 mt-6" id={id} aria-labelledby={`${id}-heading`}>
            <div className="flex items-start justify-between gap-4">
                <div>
                    <h2 id={`${id}-heading`} className="q-card-title">
                        Settle up
                    </h2>
                    <p className="q-caption mt-1.5">{settleCaption(settle, hasExpenses)}</p>
                </div>
                <button type="button" className="q-btn q-btn-quiet -mt-1 -mr-1" onClick={onClose}>
                    <X size={18} strokeWidth={1.75} aria-hidden="true" />
                    <span className="q-sr-only">Close settle up</span>
                </button>
            </div>

            {settle.transfers.length > 0 ? (
                <>
                    <ul className="mt-5 divide-y divide-[var(--border)]">
                        {settle.transfers.map((t) => (
                            <TransferItem
                                // Keyed on the amount too: once a payment is
                                // recorded the row's figure changes, and a
                                // fresh mount clears the last action state.
                                key={`${t.from.membershipId}-${t.to.membershipId}-${t.amountCents}`}
                                tripId={tripId}
                                transfer={t}
                                currency={currency}
                            />
                        ))}
                    </ul>

                    {(settle.viewerOwesCents > 0 || settle.viewerOwedCents > 0) && (
                        <p className="q-caption mt-4 tabular">{viewerLine(settle, currency)}</p>
                    )}
                </>
            ) : (
                <div className="mt-5 flex items-start gap-2.5">
                    {settle.allSquare && (
                        <Check
                            size={18}
                            strokeWidth={2}
                            className="text-[var(--primary)] shrink-0 mt-0.5"
                            aria-hidden="true"
                        />
                    )}
                    <p className="text-[14px]">{emptyLine(settle)}</p>
                </div>
            )}

            {/* --- Record a payment --- */}
            <div className="mt-6 pt-5 border-t border-[var(--border)]">
                {recording ? (
                    <RecordPaymentForm
                        key={formKey}
                        id={formId}
                        tripId={tripId}
                        people={people}
                        currency={currency}
                        onDone={() => {
                            setRecording(false);
                            setFormKey((k) => k + 1);
                        }}
                    />
                ) : (
                    <button
                        type="button"
                        className="q-btn q-btn-secondary"
                        onClick={() => setRecording(true)}
                    >
                        <Plus size={16} strokeWidth={1.75} aria-hidden="true" />
                        Record a payment
                    </button>
                )}
            </div>

            {/* --- The ledger --- */}
            {settle.payments.length > 0 && (
                <div className="mt-6">
                    <h3 className="q-stat-label mb-2">Recorded payments</h3>
                    <ul className="divide-y divide-[var(--border)]">
                        {settle.payments.map((p) => (
                            <PaymentItem
                                key={p.id}
                                tripId={tripId}
                                payment={p}
                                currency={currency}
                            />
                        ))}
                    </ul>
                </div>
            )}
        </section>
    );
}

/* --- One transfer ---------------------------------------------------------- */

function TransferItem({
    tripId,
    transfer,
    currency,
}: {
    tripId: string;
    transfer: TransferRow;
    currency: string;
}) {
    const { from, to } = transfer;
    const action = recordSettlement.bind(null, tripId);
    const [state, formAction, pending] = useActionState(action, EMPTY);

    // Both ends must be current members for the server to accept a payment.
    // A former member's debt is still shown, but it is settled by hand.
    const canMark = Boolean(from.userId && to.userId && !from.isFormer && !to.isFormer);
    const { venmo, paypal } = transfer.payLinks;
    const amountLabel = money(transfer.amountCents, { currency });

    return (
        <li className="py-3.5">
            <div className="flex flex-wrap items-center gap-3">
                <PersonChip person={from} />

                {/* The arrow says which way the money moves. Screen readers get the
                    word "pays" instead, since a glyph is not a direction to them. */}
                <span className="text-[var(--text-muted)]" aria-hidden="true">
                    <ArrowRight size={18} strokeWidth={1.75} />
                </span>
                <span className="q-sr-only">pays</span>

                <PersonChip person={to} />

                <span className="ml-auto text-[15px] font-semibold tabular">{amountLabel}</span>
            </div>

            {(canMark || venmo || paypal) && (
                <div className="flex flex-wrap items-center gap-2 mt-2.5">
                    {venmo && <PayLink href={venmo} label="Pay with Venmo" />}
                    {paypal && <PayLink href={paypal} label="Pay with PayPal" />}
                    {canMark && (
                        <form action={formAction}>
                            <input type="hidden" name="fromUserId" value={from.userId} />
                            <input type="hidden" name="toUserId" value={to.userId} />
                            <input
                                type="hidden"
                                name="amount"
                                value={minorToInput(transfer.amountCents, currency)}
                            />
                            <button
                                type="submit"
                                className="q-btn q-btn-quiet !py-1.5 !px-3 text-[13px]"
                                disabled={pending}
                            >
                                <Check size={15} strokeWidth={2} aria-hidden="true" />
                                {pending ? "Recording…" : "Mark as paid"}
                                <span className="q-sr-only">
                                    : {from.firstName} paid {to.firstName} {amountLabel}
                                </span>
                            </button>
                        </form>
                    )}
                </div>
            )}

            {state.error && <FieldError message={state.error} />}
        </li>
    );
}

function PayLink({ href, label }: { href: string; label: string }) {
    return (
        <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="q-btn q-btn-secondary !py-1.5 !px-3 text-[13px]"
        >
            {label}
            <ExternalLink size={14} strokeWidth={1.75} aria-hidden="true" />
            <span className="q-sr-only"> (opens in a new tab)</span>
        </a>
    );
}

function PersonChip({ person }: { person: BalancePerson }) {
    return (
        <span className="flex items-center gap-2.5 min-w-0">
            <Avatar
                name={person.displayName}
                colorIndex={person.colorIndex}
                size="sm"
                decorative
            />
            <span className="text-[14px] font-medium">
                {person.firstName}
                {person.isViewer && (
                    <span className="text-[var(--text-muted)] font-normal"> (you)</span>
                )}
            </span>
        </span>
    );
}

/* --- Recorded payments ------------------------------------------------------ */

function PaymentItem({
    tripId,
    payment,
    currency,
}: {
    tripId: string;
    payment: PaymentRow;
    currency: string;
}) {
    const action = deleteSettlement.bind(null, tripId);
    const [state, formAction, pending] = useActionState(action, EMPTY);
    const amountLabel = money(payment.amountCents, { currency });

    return (
        <li className="py-3 flex items-start gap-3">
            <HandCoins
                size={18}
                strokeWidth={1.75}
                className="text-[var(--primary)] shrink-0 mt-0.5"
                aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
                <p className="text-[14px]">
                    <span className="font-medium">{payment.from.firstName}</span> paid{" "}
                    <span className="font-medium">{payment.to.firstName}</span>{" "}
                    <span className="font-semibold tabular">{amountLabel}</span>
                </p>
                <p className="q-caption mt-0.5 tabular break-words">
                    {payment.dateLabel} · recorded by {firstWord(payment.recordedByName)}
                    {payment.note ? ` · ${payment.note}` : ""}
                </p>
                {state.error && <FieldError message={state.error} />}
            </div>
            <form action={formAction} className="shrink-0">
                <input type="hidden" name="settlementId" value={payment.id} />
                <button
                    type="submit"
                    className="q-btn q-btn-quiet !py-1.5 !px-2.5 text-[13px]"
                    disabled={pending}
                >
                    <Undo2 size={15} strokeWidth={1.75} aria-hidden="true" />
                    {pending ? "Removing…" : "Undo"}
                    <span className="q-sr-only">
                        : remove the record of {payment.from.firstName} paying{" "}
                        {payment.to.firstName} {amountLabel}
                    </span>
                </button>
            </form>
        </li>
    );
}

function RecordPaymentForm({
    id,
    tripId,
    people,
    currency,
    onDone,
}: {
    id: string;
    tripId: string;
    people: BalancePerson[];
    currency: string;
    onDone: () => void;
}) {
    const record = recordSettlement.bind(null, tripId);
    const [state, formAction, pending] = useActionState(
        async (prev: SettlementState, formData: FormData) => {
            const next = await record(prev, formData);
            if (next.ok) onDone();
            return next;
        },
        EMPTY,
    );

    const members = people.filter((p) => p.userId && !p.isFormer);
    const viewer = members.find((p) => p.isViewer);
    const someoneElse = members.find((p) => !p.isViewer);
    const v = state.values ?? {};
    const errors = state.fieldErrors ?? {};
    const titleId = `${id}-title`;

    return (
        <form action={formAction} id={id} aria-labelledby={titleId} className="flex flex-col gap-4">
            <div className="flex items-start justify-between gap-3">
                <div>
                    <h3 id={titleId} className="text-[15px] font-semibold">
                        Record a payment
                    </h3>
                    <p className="q-caption mt-0.5">
                        Money that changed hands outside Quorum. It reduces what settle-up shows
                        as owed; it does not change what the trip cost anyone.
                    </p>
                </div>
                <button
                    type="button"
                    className="q-btn q-btn-quiet !p-2 -mt-1 -mr-1"
                    onClick={onDone}
                >
                    <X size={18} strokeWidth={1.75} aria-hidden="true" />
                    <span className="q-sr-only">Cancel recording a payment</span>
                </button>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
                <PersonSelect
                    id={`${id}-from`}
                    name="fromUserId"
                    label="Who paid"
                    members={members}
                    defaultValue={v.fromUserId || viewer?.userId || members[0]?.userId}
                    error={errors.fromUserId}
                />
                <PersonSelect
                    id={`${id}-to`}
                    name="toUserId"
                    label="Who they paid"
                    members={members}
                    defaultValue={v.toUserId || someoneElse?.userId || members[0]?.userId}
                    error={errors.toUserId}
                />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
                <div>
                    <label htmlFor={`${id}-amount`} className="q-label">
                        Amount{" "}
                        <span className="font-normal text-[var(--text-muted)]">({currency})</span>
                    </label>
                    <input
                        id={`${id}-amount`}
                        name="amount"
                        inputMode="decimal"
                        placeholder={amountPlaceholder(currency, 42.5)}
                        defaultValue={v.amount}
                        className={`q-input tabular mt-1.5 ${errors.amount ? "q-input-error" : ""}`}
                        aria-describedby={errors.amount ? `${id}-amount-error` : undefined}
                    />
                    {errors.amount && (
                        <FieldError id={`${id}-amount-error`} message={errors.amount} />
                    )}
                </div>
                <div>
                    <label htmlFor={`${id}-note`} className="q-label">
                        Note{" "}
                        <span className="font-normal text-[var(--text-muted)]">(optional)</span>
                    </label>
                    <input
                        id={`${id}-note`}
                        name="note"
                        maxLength={200}
                        placeholder="Venmo, cash at dinner…"
                        defaultValue={v.note}
                        className={`q-input mt-1.5 ${errors.note ? "q-input-error" : ""}`}
                    />
                    {errors.note && <FieldError message={errors.note} />}
                </div>
            </div>

            {state.error && <FieldError message={state.error} />}

            <div className="flex items-center gap-3">
                <button
                    type="submit"
                    className="q-btn q-btn-primary"
                    disabled={pending || members.length < 2}
                >
                    {pending ? "Recording…" : "Record payment"}
                </button>
                <button type="button" className="q-btn q-btn-secondary" onClick={onDone}>
                    Cancel
                </button>
            </div>
        </form>
    );
}

function PersonSelect({
    id,
    name,
    label,
    members,
    defaultValue,
    error,
}: {
    id: string;
    name: string;
    label: string;
    members: BalancePerson[];
    defaultValue: string | undefined;
    error?: string;
}) {
    return (
        <div>
            <label htmlFor={id} className="q-label">
                {label}
            </label>
            <select
                id={id}
                name={name}
                defaultValue={defaultValue}
                className={`q-input mt-1.5 ${error ? "q-input-error" : ""}`}
            >
                {members.map((p) => (
                    <option key={p.membershipId} value={p.userId}>
                        {p.displayName}
                        {p.isViewer ? " (you)" : ""}
                    </option>
                ))}
            </select>
            {error && <FieldError message={error} />}
        </div>
    );
}

function FieldError({ message, id }: { message: string; id?: string }) {
    return (
        <p id={id} className="q-form-error mt-1.5" role="alert">
            <CircleAlert
                size={15}
                strokeWidth={1.75}
                className="shrink-0 mt-px"
                aria-hidden="true"
            />
            {message}
        </p>
    );
}

function emptyLine(settle: SettleModel) {
    if (settle.allSquare) {
        return settle.payments.length > 0
            ? "Everyone is square. The recorded payments cover every balance."
            : "Everyone is square. Every expense is already paid by the people it is split between.";
    }
    return "Nothing to settle yet — no shared expenses have been logged.";
}

function settleCaption(settle: SettleModel, hasExpenses: boolean) {
    const n = settle.transfers.length;

    if (n === 0) {
        return hasExpenses ? "Every balance already nets to zero." : "No shared expenses yet.";
    }

    const transfers = `${n} ${n === 1 ? "transfer clears" : "transfers clear"} every balance`;

    // "simplified from 9" is only worth saying when it actually simplified
    // something, and only before any payment — afterwards the naive count
    // describes debts that have partly been paid.
    if (settle.payments.length > 0) {
        const p = settle.payments.length;
        return `${transfers}, after ${p} recorded ${p === 1 ? "payment" : "payments"}.`;
    }
    return settle.naiveCount > n
        ? `${transfers}, simplified from ${settle.naiveCount}.`
        : `${transfers}.`;
}

function viewerLine(settle: SettleModel, currency: string) {
    const parts: string[] = [];
    if (settle.viewerOwesCents > 0) {
        parts.push(`You owe ${money(settle.viewerOwesCents, { currency })}`);
    }
    if (settle.viewerOwedCents > 0) {
        parts.push(`you are owed ${money(settle.viewerOwedCents, { currency })}`);
    }
    return `${parts.join(" and ")}.`;
}

function firstWord(name: string) {
    return name.trim().split(/\s+/)[0] || name;
}
