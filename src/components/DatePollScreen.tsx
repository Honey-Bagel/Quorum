"use client";

/**
 * The date poll: propose ranges, vote, and (organizer) lock the winner.
 *
 * Imports only pure modules and the server actions file, never a db module.
 *
 * Invariant 6: every vote state is a count plus a word, and the leading option
 * is labelled "Most available" with an icon. Colour only reinforces.
 * Date votes are not secret (unlike pledges), so names are shown.
 */

import { useActionState } from "react";
import { Check, CircleAlert, CircleHelp, Lock, LockOpen, Star, Trash2, X } from "lucide-react";
import {
    castVote,
    lockDates,
    proposeDates,
    removeOption,
    reopenPoll,
    type PollFormState,
} from "@/app/trips/[tripId]/dates/actions";
import type { DatePollView, PollOptionView } from "@/lib/date-poll-data";
import { MAX_POLL_OPTIONS, MAX_RANGE_DAYS, rangeDays, type PollVote } from "@/lib/date-poll";
import { calendarDayLabel } from "@/lib/format";

const EMPTY: PollFormState = {};

function rangeLabel(start: string, end: string) {
    return start === end
        ? calendarDayLabel(start)
        : `${calendarDayLabel(start)} to ${calendarDayLabel(end)}`;
}

function FormError({ message }: { message?: string }) {
    if (!message) return null;
    return (
        <p role="alert" className="q-form-error mt-2">
            <CircleAlert size={16} strokeWidth={1.75} aria-hidden="true" />
            <span>{message}</span>
        </p>
    );
}

export function DatePollScreen({ poll }: { poll: DatePollView }) {
    const locked = poll.lockedOptionId !== null;
    const lockedOption = poll.options.find((o) => o.optionId === poll.lockedOptionId) ?? null;
    const atCapacity = poll.options.length >= MAX_POLL_OPTIONS;

    return (
        <div className="flex flex-col gap-6">
            <div>
                <h1 className="q-page-title">Dates</h1>
                <p className="q-caption mt-1.5">
                    Propose date ranges, vote on each, and the organizer locks the winner.
                </p>
            </div>

            {lockedOption && (
                <section className="q-banner-info" role="status" aria-label="Poll closed">
                    <Lock size={20} strokeWidth={1.75} className="shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                        <p className="text-[14px] font-semibold">
                            Poll closed: <span className="tabular">{rangeLabel(lockedOption.startDate, lockedOption.endDate)}</span>
                        </p>
                        <p className="q-caption mt-1">
                            The trip dates are set. Voting and proposals are paused.
                        </p>
                        {poll.viewerIsOrganizer && <ReopenForm tripId={poll.tripId} />}
                    </div>
                </section>
            )}

            {!locked && poll.tripStartDate && poll.tripEndDate && (
                <p className="q-caption tabular" role="status">
                    Trip dates are currently {rangeLabel(poll.tripStartDate, poll.tripEndDate)}, set
                    outside this poll. Locking an option replaces them.
                </p>
            )}

            {!locked && (
                <section className="q-card p-5" aria-labelledby="propose-heading">
                    <h2 id="propose-heading" className="q-card-title">
                        Propose dates
                    </h2>
                    {atCapacity ? (
                        <p className="q-caption mt-2">
                            The poll holds {MAX_POLL_OPTIONS} options, which is the most it takes.
                            Remove one to add another.
                        </p>
                    ) : (
                        <ProposeForm key={poll.options.length} tripId={poll.tripId} />
                    )}
                </section>
            )}

            {poll.options.length === 0 ? (
                <div className="q-dashed p-8 text-center">
                    <p className="font-semibold">No dates proposed yet</p>
                    <p className="q-caption mt-1.5 mx-auto max-w-[46ch]">
                        Add a range above. Each member votes yes, maybe or no on every option.
                    </p>
                </div>
            ) : (
                <ul className="flex flex-col gap-4" aria-label="Date options">
                    {poll.options.map((o) => (
                        <OptionCard
                            key={o.optionId}
                            tripId={poll.tripId}
                            option={o}
                            leading={o.optionId === poll.leadingOptionId}
                            chosen={o.optionId === poll.lockedOptionId}
                            pollLocked={locked}
                            canLock={poll.viewerIsOrganizer}
                        />
                    ))}
                </ul>
            )}
        </div>
    );
}

/* --- Propose ------------------------------------------------------------- */

function ProposeForm({ tripId }: { tripId: string }) {
    const [state, action, pending] = useActionState(proposeDates.bind(null, tripId), EMPTY);

    return (
        <form action={action} className="mt-3">
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-3.5 items-end">
                <div>
                    <label htmlFor="poll-start" className="q-th block mb-1.5">
                        From
                    </label>
                    <input
                        id="poll-start"
                        name="startDate"
                        type="date"
                        required
                        className="q-input tabular"
                    />
                </div>
                <div>
                    <label htmlFor="poll-end" className="q-th block mb-1.5">
                        To
                    </label>
                    <input
                        id="poll-end"
                        name="endDate"
                        type="date"
                        required
                        className="q-input tabular"
                        aria-describedby="poll-end-hint"
                    />
                </div>
                <button type="submit" className="q-btn q-btn-primary" disabled={pending}>
                    {pending ? "Adding…" : "Add option"}
                </button>
            </div>
            <span id="poll-end-hint" className="q-hint">
                Up to {MAX_RANGE_DAYS} days. Use the same day twice for a single day.
            </span>
            <FormError message={state.error} />
        </form>
    );
}

/* --- Option card --------------------------------------------------------- */

function OptionCard({
    tripId,
    option: o,
    leading,
    chosen,
    pollLocked,
    canLock,
}: {
    tripId: string;
    option: PollOptionView;
    leading: boolean;
    chosen: boolean;
    pollLocked: boolean;
    canLock: boolean;
}) {
    const days = rangeDays(o.startDate, o.endDate);
    const t = o.tally;
    const groups: { label: string; people: { userId: string; displayName: string }[] }[] = [
        { label: "Yes", people: t.yes },
        { label: "Maybe", people: t.maybe },
        { label: "No", people: t.no },
        { label: "Not voted", people: t.notVoted },
    ];

    return (
        <li className="q-card p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                    <h3 className="text-[16px] font-semibold tabular">
                        {rangeLabel(o.startDate, o.endDate)}
                    </h3>
                    <p className="q-caption mt-1 tabular">
                        {days} {days === 1 ? "day" : "days"} · proposed by {o.proposerName}
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    {chosen && (
                        <span className="q-tag q-tag-neutral">
                            <Lock size={13} strokeWidth={1.75} aria-hidden="true" /> Chosen
                        </span>
                    )}
                    {leading && (
                        <span className="q-tag q-tag-parsed">
                            <Star size={13} strokeWidth={1.75} aria-hidden="true" /> Most available
                        </span>
                    )}
                </div>
            </div>

            <p className="mt-3 text-[14px] tabular" aria-label="Vote counts">
                <span className="font-semibold">{t.yes.length}</span> yes ·{" "}
                <span className="font-semibold">{t.maybe.length}</span> maybe ·{" "}
                <span className="font-semibold">{t.no.length}</span> no ·{" "}
                <span className="font-semibold">{t.notVoted.length}</span> not voted
            </p>

            <dl className="mt-2.5 grid gap-1.5 text-[13px]">
                {groups
                    .filter((g) => g.people.length > 0)
                    .map((g) => (
                        <div key={g.label} className="flex gap-2">
                            <dt className="text-[var(--text-muted)] shrink-0 w-[74px]">{g.label}</dt>
                            <dd className="min-w-0">
                                {g.people.map((p) => p.displayName).join(", ")}
                            </dd>
                        </div>
                    ))}
            </dl>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <VoteButtons tripId={tripId} optionId={o.optionId} current={o.myVote} disabled={pollLocked} />

                <div className="flex items-center gap-2">
                    {canLock && !pollLocked && <LockForm tripId={tripId} optionId={o.optionId} />}
                    {o.canRemove && !chosen && (
                        <RemoveForm
                            tripId={tripId}
                            optionId={o.optionId}
                            label={rangeLabel(o.startDate, o.endDate)}
                        />
                    )}
                </div>
            </div>
        </li>
    );
}

const VOTES: { value: PollVote; label: string; icon: typeof Check }[] = [
    { value: "yes", label: "Yes", icon: Check },
    { value: "maybe", label: "Maybe", icon: CircleHelp },
    { value: "no", label: "No", icon: X },
];

function VoteButtons({
    tripId,
    optionId,
    current,
    disabled,
}: {
    tripId: string;
    optionId: string;
    current: PollVote | null;
    disabled: boolean;
}) {
    const [state, action, pending] = useActionState(castVote.bind(null, tripId), EMPTY);

    return (
        <form action={action}>
            <input type="hidden" name="optionId" value={optionId} />
            <div role="group" aria-label="Your vote" className="flex flex-wrap items-center gap-2">
                {VOTES.map((v) => {
                    const Icon = v.icon;
                    return (
                        <button
                            key={v.value}
                            type="submit"
                            name="vote"
                            value={v.value}
                            className="q-pill"
                            aria-pressed={current === v.value}
                            disabled={disabled || pending}
                        >
                            <Icon size={15} strokeWidth={1.75} aria-hidden="true" />
                            {v.label}
                        </button>
                    );
                })}
                {current === null && !disabled && (
                    <span className="q-caption">You have not voted</span>
                )}
            </div>
            <FormError message={state.error} />
        </form>
    );
}

function LockForm({ tripId, optionId }: { tripId: string; optionId: string }) {
    const [state, action, pending] = useActionState(lockDates.bind(null, tripId), EMPTY);
    return (
        <form action={action}>
            <input type="hidden" name="optionId" value={optionId} />
            <button type="submit" className="q-btn q-btn-secondary !text-[13px]" disabled={pending}>
                <Lock size={16} strokeWidth={1.75} aria-hidden="true" />
                {pending ? "Locking…" : "Lock these dates"}
            </button>
            <FormError message={state.error} />
        </form>
    );
}

function RemoveForm({
    tripId,
    optionId,
    label,
}: {
    tripId: string;
    optionId: string;
    label: string;
}) {
    const [state, action, pending] = useActionState(removeOption.bind(null, tripId), EMPTY);
    return (
        <form action={action}>
            <input type="hidden" name="optionId" value={optionId} />
            <button
                type="submit"
                className="q-btn q-btn-quiet !p-1.5"
                aria-label={`Remove ${label}`}
                disabled={pending}
            >
                <Trash2 size={18} strokeWidth={1.75} aria-hidden="true" />
            </button>
            <FormError message={state.error} />
        </form>
    );
}

function ReopenForm({ tripId }: { tripId: string }) {
    const [state, action, pending] = useActionState(reopenPoll.bind(null, tripId), EMPTY);
    return (
        <form action={action} className="mt-3">
            <button type="submit" className="q-btn q-btn-secondary !text-[13px]" disabled={pending}>
                <LockOpen size={16} strokeWidth={1.75} aria-hidden="true" />
                {pending ? "Reopening…" : "Reopen poll"}
            </button>
            <p className="q-hint">Reopening clears the trip dates.</p>
            <FormError message={state.error} />
        </form>
    );
}
