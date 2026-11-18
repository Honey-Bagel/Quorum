"use client";

/**
 * The account page's forms. Client component; imports only server actions and
 * pure constants, never a db-backed module.
 *
 * Invariant 6: saved/error states carry an icon and words.
 */

import { useActionState, useState } from "react";
import { Check, CircleAlert, Download, TriangleAlert } from "lucide-react";
import {
    deleteAccount,
    saveNotifications,
    saveProfile,
    type AccountFormState,
} from "./actions";
import { DELETE_PHRASE } from "@/lib/account-constants";

const EMPTY: AccountFormState = {};

interface Profile {
    displayName: string;
    homeTimezone: string;
    venmoHandle: string;
    paypalHandle: string;
}

export function AccountForms({
    profile,
    notifications,
    timezones,
}: {
    profile: Profile;
    notifications: { mentions: boolean; expenses: boolean; tripUpdates: boolean };
    timezones: { value: string; label: string }[];
}) {
    return (
        <div className="flex flex-col gap-6">
            <ProfileForm profile={profile} timezones={timezones} />
            <NotificationsForm notifications={notifications} />
            <DataSection />
            <DeleteSection />
        </div>
    );
}

function Saved({ children = "Saved." }: { children?: React.ReactNode }) {
    return (
        <p className="q-banner-info" role="status">
            <Check
                size={18}
                strokeWidth={2}
                className="text-[var(--success)] shrink-0 mt-0.5"
                aria-hidden="true"
            />
            <span className="text-[14px]">{children}</span>
        </p>
    );
}

function FieldError({ id, children }: { id: string; children: React.ReactNode }) {
    return (
        <p id={id} className="q-form-error mt-1.5">
            <CircleAlert size={15} strokeWidth={1.75} className="shrink-0 mt-px" aria-hidden="true" />
            {children}
        </p>
    );
}

function ProfileForm({
    profile,
    timezones,
}: {
    profile: Profile;
    timezones: { value: string; label: string }[];
}) {
    const [state, formAction, pending] = useActionState(saveProfile, EMPTY);
    const errors = state.fieldErrors ?? {};
    const v = state.values ?? {};

    const zone = v.homeTimezone ?? profile.homeTimezone;
    const hasZone = timezones.some((t) => t.value === zone);

    return (
        <section className="q-card p-5 sm:p-6" aria-labelledby="profile-heading">
            <h2 id="profile-heading" className="q-card-title">
                Profile
            </h2>

            <form action={formAction} className="flex flex-col gap-5 mt-5">
                {state.ok && <Saved />}

                <div>
                    <label htmlFor="displayName" className="q-label">
                        Display name
                    </label>
                    <input
                        id="displayName"
                        name="displayName"
                        defaultValue={v.displayName ?? profile.displayName}
                        required
                        maxLength={80}
                        className={`q-input mt-1.5 ${errors.displayName ? "q-input-error" : ""}`}
                        aria-describedby={errors.displayName ? "displayName-error" : undefined}
                    />
                    {errors.displayName && (
                        <FieldError id="displayName-error">{errors.displayName}</FieldError>
                    )}
                </div>

                <div>
                    <label htmlFor="homeTimezone" className="q-label">
                        Home timezone
                    </label>
                    <select
                        id="homeTimezone"
                        name="homeTimezone"
                        defaultValue={zone}
                        className={`q-input mt-1.5 ${errors.homeTimezone ? "q-input-error" : ""}`}
                        aria-describedby="homeTimezone-hint"
                    >
                        {!hasZone && <option value={zone}>{zone}</option>}
                        {timezones.map((tz) => (
                            <option key={tz.value} value={tz.value}>
                                {tz.label}
                            </option>
                        ))}
                    </select>
                    <span id="homeTimezone-hint" className="q-hint">
                        Your own flights are shown in this zone. The trip timeline always uses
                        the destination&apos;s.
                    </span>
                    {errors.homeTimezone && (
                        <FieldError id="homeTimezone-error">{errors.homeTimezone}</FieldError>
                    )}
                </div>

                <fieldset className="rounded-lg border border-[var(--border-strong)] p-4">
                    <legend className="q-label px-1">Payment handles</legend>
                    <p className="q-hint !mt-0">
                        Shown to the people who owe you, as pay links on the settle-up screen.
                        Both are optional.
                    </p>
                    <div className="grid gap-4 sm:grid-cols-2 mt-3">
                        <div>
                            <label htmlFor="venmoHandle" className="q-label">
                                Venmo username
                            </label>
                            <input
                                id="venmoHandle"
                                name="venmoHandle"
                                defaultValue={v.venmoHandle ?? profile.venmoHandle}
                                placeholder="maya-chen"
                                autoCapitalize="none"
                                autoCorrect="off"
                                spellCheck={false}
                                className={`q-input mt-1.5 ${errors.venmoHandle ? "q-input-error" : ""}`}
                                aria-describedby={errors.venmoHandle ? "venmoHandle-error" : undefined}
                            />
                            {errors.venmoHandle && (
                                <FieldError id="venmoHandle-error">{errors.venmoHandle}</FieldError>
                            )}
                        </div>
                        <div>
                            <label htmlFor="paypalHandle" className="q-label">
                                PayPal.me username
                            </label>
                            <input
                                id="paypalHandle"
                                name="paypalHandle"
                                defaultValue={v.paypalHandle ?? profile.paypalHandle}
                                placeholder="mayachen"
                                autoCapitalize="none"
                                autoCorrect="off"
                                spellCheck={false}
                                className={`q-input mt-1.5 ${errors.paypalHandle ? "q-input-error" : ""}`}
                                aria-describedby={errors.paypalHandle ? "paypalHandle-error" : undefined}
                            />
                            {errors.paypalHandle && (
                                <FieldError id="paypalHandle-error">{errors.paypalHandle}</FieldError>
                            )}
                        </div>
                    </div>
                </fieldset>

                <div className="flex justify-end">
                    <button type="submit" className="q-btn q-btn-primary" disabled={pending}>
                        {pending ? "Saving…" : "Save profile"}
                    </button>
                </div>
            </form>
        </section>
    );
}

function NotificationsForm({
    notifications,
}: {
    notifications: { mentions: boolean; expenses: boolean; tripUpdates: boolean };
}) {
    const [state, formAction, pending] = useActionState(saveNotifications, EMPTY);

    const rows: { name: string; label: string; hint: string; checked: boolean }[] = [
        {
            name: "notifyMentions",
            label: "Mentions",
            hint: "Someone @mentions you in trip chat.",
            checked: notifications.mentions,
        },
        {
            name: "notifyExpenses",
            label: "Expenses",
            hint: "An expense is added that includes you, or someone records a repayment.",
            checked: notifications.expenses,
        },
        {
            name: "notifyTripUpdates",
            label: "Trip updates",
            hint: "Quorum is met, a deadline is close, or the dates change.",
            checked: notifications.tripUpdates,
        },
    ];

    return (
        <section
            id="notifications"
            className="q-card p-5 sm:p-6 scroll-mt-6"
            aria-labelledby="notifications-heading"
        >
            <h2 id="notifications-heading" className="q-card-title">
                Email notifications
            </h2>
            <p className="q-caption mt-1.5">Choose which emails Quorum sends you.</p>

            <form action={formAction} className="flex flex-col gap-4 mt-5">
                {state.ok && <Saved />}

                {rows.map((r) => (
                    <label key={r.name} className="flex items-start gap-3 cursor-pointer">
                        <input
                            type="checkbox"
                            name={r.name}
                            defaultChecked={r.checked}
                            className="mt-1 h-4 w-4 accent-[var(--primary)]"
                        />
                        <span>
                            <span className="block text-[14px] font-medium">{r.label}</span>
                            <span className="q-caption">{r.hint}</span>
                        </span>
                    </label>
                ))}

                <div className="flex justify-end">
                    <button type="submit" className="q-btn q-btn-primary" disabled={pending}>
                        {pending ? "Saving…" : "Save preferences"}
                    </button>
                </div>
            </form>
        </section>
    );
}

function DataSection() {
    return (
        <section className="q-card p-5 sm:p-6" aria-labelledby="data-heading">
            <h2 id="data-heading" className="q-card-title">
                Your data
            </h2>
            <p className="q-caption mt-1.5">
                A JSON file of everything tied to you: profile, trips, journeys, lodging,
                expenses you paid, your shares, your messages, pledges, RSVPs, date votes and
                settlements.
            </p>
            {/* A plain link: a GET route handler, so the browser downloads it. */}
            <a href="/account/export" download className="q-btn q-btn-secondary mt-4">
                <Download size={17} strokeWidth={1.75} aria-hidden="true" />
                Download my data
            </a>
        </section>
    );
}

function DeleteSection() {
    const [state, formAction, pending] = useActionState(deleteAccount, EMPTY);
    const [open, setOpen] = useState(false);
    const [typed, setTyped] = useState("");
    const ready = typed.trim().toLowerCase() === DELETE_PHRASE;

    return (
        <section className="q-card p-5 sm:p-6" aria-labelledby="delete-heading">
            <h2 id="delete-heading" className="q-card-title">
                Delete account
            </h2>
            <p className="q-caption mt-1.5">
                You leave every trip. Where you are the organizer, the role passes to the
                longest-standing member; trips where you are the only member are deleted.
                Expenses you paid and your shares stay on other people&apos;s trips under
                &ldquo;Former member&rdquo; so their balances still add up, as do your chat
                messages. Your profile, email and payment handles are erased. This cannot be
                undone.
            </p>

            {open ? (
                <form action={formAction} className="mt-4 flex flex-col gap-3">
                    <p className="text-[14px] flex items-start gap-2">
                        <TriangleAlert
                            size={18}
                            strokeWidth={1.75}
                            className="text-[var(--warning)] shrink-0 mt-0.5"
                            aria-hidden="true"
                        />
                        <span>
                            Type <strong className="font-semibold">{DELETE_PHRASE}</strong> to
                            confirm.
                        </span>
                    </p>
                    <input
                        name="confirm"
                        value={typed}
                        onChange={(e) => setTyped(e.target.value)}
                        className="q-input"
                        aria-label={`Type ${DELETE_PHRASE} to confirm`}
                        autoComplete="off"
                        autoCapitalize="none"
                    />
                    <div className="flex flex-wrap gap-3">
                        <button
                            type="submit"
                            className="q-btn q-btn-danger"
                            disabled={!ready || pending}
                        >
                            {pending ? "Deleting…" : "Delete my account"}
                        </button>
                        <button
                            type="button"
                            className="q-btn q-btn-quiet"
                            onClick={() => {
                                setOpen(false);
                                setTyped("");
                            }}
                        >
                            Keep my account
                        </button>
                    </div>
                </form>
            ) : (
                <button
                    type="button"
                    className="q-btn q-btn-danger mt-4"
                    onClick={() => setOpen(true)}
                >
                    Delete account…
                </button>
            )}

            {state.error && (
                <p className="q-form-error mt-3" role="alert">
                    <CircleAlert size={15} strokeWidth={1.75} aria-hidden="true" />
                    {state.error}
                </p>
            )}
        </section>
    );
}
