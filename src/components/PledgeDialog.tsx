"use client";

/**
 * The pledge dialog — where a member says "I book if N others do" (week 8).
 *
 * There is no approved comp for this: the mockups draw the Quorum card and
 * nothing behind it. So it is built as the project's other dialogs are
 * (`SegmentDialog`, `LodgingDialog`) — same `q-scrim`/`q-modal` chrome, same
 * focus trap, same Escape handling — rather than inventing a new interaction
 * for one screen.
 *
 * It carries all three verbs, because they are one decision from the member's
 * point of view: am I in, in-if, or out. Splitting them across controls would
 * make "change my mind" a puzzle about which widget owns the current state.
 *
 * Invariant 6: each option is a radio with a label and a description, and the
 * selected one is marked by border and tint *and* the radio itself. Nothing
 * here is distinguished by colour alone.
 *
 * PRIVACY. This component knows exactly one threshold — the reader's own,
 * which the server sent in `viewer`. It has no prop that could hold anyone
 * else's, by construction.
 */

import { useActionState, useEffect, useId, useRef, useState } from "react";
import { Check, CircleAlert, X } from "lucide-react";
import {
    savePledge,
    setCommitmentState,
    withdrawPledge,
    type PledgeFormState,
} from "@/app/trips/[tripId]/commitment/actions";
import { maxThreshold, type PublicMemberCommitment } from "@/lib/quorum";

const EMPTY: PledgeFormState = {};

/** Which of the three verbs the member is choosing. */
type Choice = "pledge" | "committed" | "interested" | "out";

export function PledgeDialog({
    tripId,
    viewer,
    rosterSize,
    onClose,
}: {
    tripId: string;
    viewer: PublicMemberCommitment | null;
    rosterSize: number;
    onClose: () => void;
}) {
    const titleId = useId();
    const dialogRef = useRef<HTMLDivElement>(null);
    const lastFocused = useRef<HTMLElement | null>(null);

    const cap = maxThreshold(rosterSize);
    const canPledge = rosterSize > 1;

    // Seeded once from the reader's current standing. The parent keys this
    // component so reopening remounts it rather than syncing props into state
    // in an effect, which the React Compiler lint rules reject.
    const [choice, setChoice] = useState<Choice>(() => {
        if (viewer?.state === "pledged") return "pledge";
        if (viewer?.state === "committed") return "committed";
        if (viewer?.state === "out") return "out";
        return canPledge ? "pledge" : "committed";
    });

    const [threshold, setThreshold] = useState<number>(() => {
        const current = viewer?.thresholdCount;
        if (typeof current === "number" && current >= 1) return Math.min(current, cap);
        // Default to half the roster, rounded up: "about half the group" is the
        // condition people actually reach for, and it is always within cap.
        return Math.max(1, Math.min(cap, Math.ceil((rosterSize - 1) / 2)));
    });

    useEffect(() => {
        lastFocused.current = document.activeElement as HTMLElement | null;
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";

        return () => {
            document.body.style.overflow = previousOverflow;
            lastFocused.current?.focus();
        };
    }, []);

    useEffect(() => {
        function onKeyDown(e: KeyboardEvent) {
            if (e.key === "Escape") {
                onClose();
                return;
            }

            if (e.key !== "Tab" || !dialogRef.current) return;

            const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
                'a[href], button:not([disabled]), textarea, input:not([disabled]), select, [tabindex]:not([tabindex="-1"])',
            );
            if (focusable.length === 0) return;

            const first = focusable[0];
            const last = focusable[focusable.length - 1];

            if (e.shiftKey && document.activeElement === first) {
                e.preventDefault();
                last.focus();
            } else if (!e.shiftKey && document.activeElement === last) {
                e.preventDefault();
                first.focus();
            }
        }

        document.addEventListener("keydown", onKeyDown);
        return () => document.removeEventListener("keydown", onKeyDown);
    }, [onClose]);

    return (
        <div className="q-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
            <div
                className="q-modal !max-w-[520px]"
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                ref={dialogRef}
            >
                <div className="flex items-start justify-between gap-4 p-6 pb-4">
                    <div>
                        <h2 id={titleId} className="text-[20px] font-semibold">
                            Are you in?
                        </h2>
                        <p className="q-caption mt-1">
                            A pledge is a condition, not a maybe. Nobody has to go first.
                        </p>
                    </div>
                    <button
                        type="button"
                        className="q-btn q-btn-quiet !p-2 -mt-1 -mr-1"
                        onClick={onClose}
                    >
                        <X size={20} strokeWidth={1.75} aria-hidden="true" />
                        <span className="q-sr-only">Close dialog</span>
                    </button>
                </div>

                <div className="px-6 pb-2 overflow-y-auto flex flex-col gap-4">
                    <fieldset>
                        <legend className="q-sr-only">Your commitment</legend>
                        <div className="flex flex-col gap-2">
                            <ChoiceOption
                                value="pledge"
                                checked={choice === "pledge"}
                                onSelect={setChoice}
                                disabled={!canPledge}
                                label="I'll book if others do"
                                hint={
                                    canPledge
                                        ? "Counts toward everyone else's condition. You are not committed until it closes."
                                        : "Invite someone first — there is nobody for the condition to count."
                                }
                            />
                            <ChoiceOption
                                value="committed"
                                checked={choice === "committed"}
                                onSelect={setChoice}
                                label="I'm in — booked"
                                hint="No condition. Satisfies everyone else's pledge straight away."
                            />
                            <ChoiceOption
                                value="interested"
                                checked={choice === "interested"}
                                onSelect={setChoice}
                                label="Just interested"
                                hint="Watching the trip. Does not count toward anyone's threshold."
                            />
                            <ChoiceOption
                                value="out"
                                checked={choice === "out"}
                                onSelect={setChoice}
                                label="I'm out"
                                hint="Removes you from the quorum count. This can un-meet it for others."
                            />
                        </div>
                    </fieldset>

                    {choice === "pledge" && canPledge && (
                        <ThresholdPicker
                            value={threshold}
                            cap={cap}
                            onChange={setThreshold}
                            rosterSize={rosterSize}
                        />
                    )}

                    {choice === "out" && viewer?.state !== "out" && (
                        <p className="q-banner-warning !mt-0" role="status">
                            <CircleAlert
                                size={18}
                                strokeWidth={1.75}
                                className="text-[var(--warning)] shrink-0 mt-0.5"
                                aria-hidden="true"
                            />
                            <span className="text-[14px]">
                                If anyone pledged counting on you, their condition may stop being
                                met.
                            </span>
                        </p>
                    )}
                </div>

                <Submit
                    tripId={tripId}
                    choice={choice}
                    threshold={threshold}
                    viewer={viewer}
                    onClose={onClose}
                />
            </div>
        </div>
    );
}

/* --- The options --------------------------------------------------------- */

function ChoiceOption({
    value,
    checked,
    onSelect,
    label,
    hint,
    disabled,
}: {
    value: Choice;
    checked: boolean;
    onSelect: (c: Choice) => void;
    label: string;
    hint: string;
    disabled?: boolean;
}) {
    return (
        <label
            className={`flex items-start gap-3 p-3 rounded-lg border transition-colors ${
                disabled
                    ? "border-[var(--border)] opacity-60 cursor-not-allowed"
                    : checked
                      ? "border-[var(--primary)] bg-[var(--primary-tint)] cursor-pointer"
                      : "border-[var(--border-strong)] hover:bg-[var(--sidebar)] cursor-pointer"
            }`}
        >
            <input
                type="radio"
                name="commitment-choice"
                value={value}
                checked={checked}
                disabled={disabled}
                onChange={() => onSelect(value)}
                className="mt-0.5"
            />
            <span className="min-w-0">
                <span className="block text-[14px] font-medium">{label}</span>
                <span className="q-hint !mt-0.5">{hint}</span>
            </span>
        </label>
    );
}

/**
 * The threshold picker.
 *
 * A range input with the number beside it, capped at the roster minus one —
 * offering "if 9 others do" on a five-person trip would be offering a pledge
 * that can never resolve. The server re-checks the cap; this just does not ask
 * for something it would refuse.
 */
function ThresholdPicker({
    value,
    cap,
    onChange,
    rosterSize,
}: {
    value: number;
    cap: number;
    onChange: (n: number) => void;
    rosterSize: number;
}) {
    const id = useId();

    return (
        <div className="rounded-lg border border-[var(--border-strong)] p-4">
            <label htmlFor={id} className="q-label">
                I&apos;ll book if{" "}
                <span className="tabular font-semibold text-[var(--text)]">{value}</span>{" "}
                {value === 1 ? "other person" : "others"} do
            </label>

            <input
                id={id}
                type="range"
                min={1}
                max={cap}
                step={1}
                value={value}
                onChange={(e) => onChange(Number(e.target.value))}
                className="w-full mt-3"
                aria-describedby={`${id}-hint`}
            />

            <div className="flex items-center justify-between q-caption tabular mt-1">
                <span>1</span>
                <span>{cap}</span>
            </div>

            <p id={`${id}-hint`} className="q-hint">
                {cap === rosterSize - 1
                    ? `Everyone else on the trip is ${cap}.`
                    : "Counts other people, not you."}
            </p>
        </div>
    );
}

/* --- Submission ---------------------------------------------------------- */

/**
 * The footer, which submits to whichever of the three actions the choice maps
 * to.
 *
 * Three separate forms rather than one dispatching action: each action has its
 * own validation and its own state shape, and a single endpoint branching on a
 * hidden field would be one place where a malformed choice could fall through
 * to the wrong write.
 */
function Submit({
    tripId,
    choice,
    threshold,
    viewer,
    onClose,
}: {
    tripId: string;
    choice: Choice;
    threshold: number;
    viewer: PublicMemberCommitment | null;
    onClose: () => void;
}) {
    if (choice === "pledge") {
        return (
            <PledgeForm
                tripId={tripId}
                threshold={threshold}
                isChange={viewer?.state === "pledged"}
                onClose={onClose}
            />
        );
    }

    // Withdrawing is its own verb: a member who pledged and now wants to be
    // merely interested is removing something other people's conditions depend
    // on, and the action says so explicitly.
    if (choice === "interested" && viewer?.state === "pledged") {
        return <WithdrawForm tripId={tripId} onClose={onClose} />;
    }

    return <StateForm tripId={tripId} state={choice} onClose={onClose} />;
}

function PledgeForm({
    tripId,
    threshold,
    isChange,
    onClose,
}: {
    tripId: string;
    threshold: number;
    isChange: boolean;
    onClose: () => void;
}) {
    const action = savePledge.bind(null, tripId);
    const [state, formAction, pending] = useActionState(action, EMPTY);

    useEffect(() => {
        if (state.ok) onClose();
    }, [state.ok, onClose]);

    return (
        <form action={formAction}>
            <input type="hidden" name="threshold" value={threshold} />
            <Footer
                error={state.error ?? state.fieldErrors?.threshold}
                pending={pending}
                label={isChange ? "Update pledge" : "Pledge"}
                onClose={onClose}
            />
        </form>
    );
}

function WithdrawForm({ tripId, onClose }: { tripId: string; onClose: () => void }) {
    const action = withdrawPledge.bind(null, tripId);
    const [state, formAction, pending] = useActionState(action, EMPTY);

    useEffect(() => {
        if (state.ok) onClose();
    }, [state.ok, onClose]);

    return (
        <form action={formAction}>
            <input type="hidden" name="confirm" value="withdraw" />
            <Footer
                error={state.error}
                pending={pending}
                label="Withdraw pledge"
                onClose={onClose}
            />
        </form>
    );
}

function StateForm({
    tripId,
    state: next,
    onClose,
}: {
    tripId: string;
    state: Exclude<Choice, "pledge">;
    onClose: () => void;
}) {
    const action = setCommitmentState.bind(null, tripId);
    const [state, formAction, pending] = useActionState(action, EMPTY);

    useEffect(() => {
        if (state.ok) onClose();
    }, [state.ok, onClose]);

    const label =
        next === "committed" ? "I'm booked" : next === "out" ? "I'm out" : "Just interested";

    return (
        <form action={formAction}>
            <input type="hidden" name="state" value={next} />
            <Footer error={state.error} pending={pending} label={label} onClose={onClose} />
        </form>
    );
}

function Footer({
    error,
    pending,
    label,
    onClose,
}: {
    error?: string;
    pending: boolean;
    label: string;
    onClose: () => void;
}) {
    return (
        <>
            {error && (
                <p className="q-form-error px-6 pt-2">
                    <CircleAlert
                        size={15}
                        strokeWidth={1.75}
                        className="shrink-0 mt-px"
                        aria-hidden="true"
                    />
                    {error}
                </p>
            )}
            <div className="flex items-center justify-end gap-3 p-6 pt-5">
                <button type="button" className="q-btn q-btn-secondary" onClick={onClose}>
                    Cancel
                </button>
                <button type="submit" className="q-btn q-btn-primary" disabled={pending}>
                    {pending ? (
                        "Saving…"
                    ) : (
                        <>
                            <Check size={18} strokeWidth={2} aria-hidden="true" />
                            {label}
                        </>
                    )}
                </button>
            </div>
        </>
    );
}
