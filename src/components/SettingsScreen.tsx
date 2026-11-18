"use client";

/**
 * The trip settings screen — phase 2.
 *
 * Four sections: trip details (including the decision deadline, which phase 1
 * made meaningful and which was previously only settable at creation), the
 * invite link, the roster, and leaving.
 *
 * Invariant 6: every destructive control states what it does in words before
 * it is available, and each confirmation is a two-step with a sentence, not a
 * red button. The roster's removal warning carries an icon and the actual
 * counts — "2 flights, 7 expenses" — because "this has consequences" is not
 * something an organizer can act on.
 *
 * Phone is a primary scene: the roster rows wrap rather than scroll, and the
 * date fields stack below `sm`.
 */

import { useActionState, useState, type ReactNode } from "react";
import { Check, CircleAlert, Copy, Link2, Trash2, TriangleAlert, UserCog } from "lucide-react";
import { DestinationField } from "@/components/places/DestinationField";
import { Avatar } from "@/components/Avatar";
import {
    leaveTrip,
    regenerateInviteCode,
    removeMember,
    saveTripSettings,
    transferOrganizer,
    type SettingsFormState,
} from "@/app/trips/[tripId]/settings/actions";
import { money } from "@/lib/format";
import type { RemovalImpact } from "@/lib/settings";

const EMPTY: SettingsFormState = {};

export interface SettingsMember {
    membershipId: string;
    displayName: string;
    colorIndex: number;
    role: "organizer" | "member";
    isViewer: boolean;
    /** Null for a non-organizer viewer, who cannot act on the roster. */
    impact: RemovalImpact | null;
    /** The trip's currency, which `impact.paidCents` is in. */
    currency?: string;
}

export function SettingsScreen({
    tripId,
    viewerIsOrganizer,
    viewerMembershipId,
    trip,
    inviteLink,
    timezones,
    members,
    integrations,
    currencySection,
}: {
    /** Self-contained sections (Discord, calendar feed) rendered by the page. */
    integrations?: React.ReactNode;
    tripId: string;
    viewerIsOrganizer: boolean;
    viewerMembershipId: string;
    trip: {
        name: string;
        destination: string;
        destinationTimezone: string;
        destinationPlaceId?: string | null;
        destinationLat?: number | null;
        destinationLng?: number | null;
        startDate: string;
        endDate: string;
        deadlineDate: string;
        deadlineTime: string;
        inviteCode: string;
    };
    inviteLink: string;
    timezones: { value: string; label: string }[];
    members: SettingsMember[];
    /** The base-currency section, built and placed by the page. */
    currencySection?: ReactNode;
}) {
    return (
        <div className="flex flex-col gap-6">
            <div>
                <h1 className="q-page-title">Trip settings</h1>
                <p className="q-caption mt-1.5">
                    {viewerIsOrganizer
                        ? "Change the trip's details, the decision deadline, and who is on it."
                        : "Only the organizer can change these. You can leave the trip below."}
                </p>
            </div>

            {viewerIsOrganizer ? (
                <>
                    <DetailsForm tripId={tripId} trip={trip} timezones={timezones} />
                    <InviteSection tripId={tripId} inviteLink={inviteLink} />
                    <RosterSection
                        tripId={tripId}
                        members={members}
                        viewerMembershipId={viewerMembershipId}
                    />
                </>
            ) : (
                <ReadOnlyDetails trip={trip} />
            )}

            {integrations}
            {currencySection}

            <LeaveSection tripId={tripId} viewerIsOrganizer={viewerIsOrganizer} soloMember={members.length === 1} />
        </div>
    );
}

/* --- Trip details -------------------------------------------------------- */

function DetailsForm({
    tripId,
    trip,
    timezones,
}: {
    tripId: string;
    trip: {
        name: string;
        destination: string;
        destinationTimezone: string;
        destinationPlaceId?: string | null;
        destinationLat?: number | null;
        destinationLng?: number | null;
        startDate: string;
        endDate: string;
        deadlineDate: string;
        deadlineTime: string;
    };
    timezones: { value: string; label: string }[];
}) {
    const action = saveTripSettings.bind(null, tripId);
    const [state, formAction, pending] = useActionState(action, EMPTY);

    // Held in state so the deadline hint can name the zone as it changes —
    // the same reason `NewTripForm` does it.
    const [zone, setZone] = useState(trip.destinationTimezone);

    const errors = state.fieldErrors ?? {};
    const v = state.values ?? {};

    return (
        <section className="q-card p-5 sm:p-6" aria-labelledby="details-heading">
            <h2 id="details-heading" className="q-card-title">
                Trip details
            </h2>

            <form action={formAction} className="flex flex-col gap-5 mt-5">
                {state.error && (
                    <p role="alert" className="q-form-error">
                        <CircleAlert size={16} strokeWidth={1.75} aria-hidden="true" />
                        <span>{state.error}</span>
                    </p>
                )}

                {state.ok && (
                    <p className="q-banner-info" role="status">
                        <Check
                            size={18}
                            strokeWidth={2}
                            className="text-[var(--success)] shrink-0 mt-0.5"
                            aria-hidden="true"
                        />
                        <span className="text-[14px]">
                            {state.notice ?? "Saved."}
                        </span>
                    </p>
                )}

                <Field
                    label="Trip name"
                    name="name"
                    error={errors.name}
                    defaultValue={v.name ?? trip.name}
                    required
                />

                <DestinationField
                    error={errors.destination}
                    defaultValue={{
                        name: v.destination ?? trip.destination,
                        placeId: v.destinationPlaceId ?? trip.destinationPlaceId,
                        lat: v.destinationLat ? Number(v.destinationLat) : trip.destinationLat,
                        lng: v.destinationLng ? Number(v.destinationLng) : trip.destinationLng,
                    }}
                    timezones={timezones}
                    onZone={setZone}
                />

                <div>
                    <label htmlFor="destinationTimezone" className="q-label">
                        Destination timezone
                    </label>
                    <select
                        id="destinationTimezone"
                        name="destinationTimezone"
                        className={`q-input mt-1.5 ${
                            errors.destinationTimezone ? "q-input-error" : ""
                        }`}
                        value={zone}
                        onChange={(e) => setZone(e.target.value)}
                        aria-describedby="settings-tz-hint"
                        required
                    >
                        {timezones.map((tz) => (
                            <option key={tz.value} value={tz.value}>
                                {tz.label}
                            </option>
                        ))}
                    </select>
                    <span id="settings-tz-hint" className="q-hint">
                        Every arrival time, departure and deadline is shown in this zone.
                        Changing it re-reads them all on the new axis.
                    </span>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                    <Field
                        label="Start date"
                        name="startDate"
                        type="date"
                        error={errors.startDate}
                        defaultValue={v.startDate ?? trip.startDate}
                    />
                    <Field
                        label="End date"
                        name="endDate"
                        type="date"
                        error={errors.endDate}
                        defaultValue={v.endDate ?? trip.endDate}
                    />
                </div>

                <fieldset className="rounded-lg border border-[var(--border-strong)] p-4">
                    <legend className="q-label px-1">Decision deadline</legend>
                    <p className="q-hint !mt-0">
                        The date the group has to decide by. The overview counts down to it,
                        and says what happened once it passes.
                    </p>

                    <div className="grid gap-4 sm:grid-cols-2 mt-3">
                        <Field
                            label="Date"
                            name="deadlineDate"
                            type="date"
                            error={errors.deadlineDate}
                            defaultValue={v.deadlineDate ?? trip.deadlineDate}
                        />
                        <Field
                            label="Time"
                            name="deadlineTime"
                            type="time"
                            error={errors.deadlineTime}
                            defaultValue={v.deadlineTime ?? trip.deadlineTime}
                            hint={`Wall clock in ${zone}. Defaults to 11:59pm.`}
                        />
                    </div>

                    <p className="q-hint">Leave the date empty to remove the deadline.</p>
                </fieldset>

                <div className="flex justify-end">
                    <button type="submit" className="q-btn q-btn-primary" disabled={pending}>
                        {pending ? "Saving…" : "Save changes"}
                    </button>
                </div>
            </form>
        </section>
    );
}

/** What a non-organizer sees: the same facts, no controls. */
function ReadOnlyDetails({
    trip,
}: {
    trip: {
        name: string;
        destination: string;
        destinationTimezone: string;
        startDate: string;
        endDate: string;
        deadlineDate: string;
        deadlineTime: string;
    };
}) {
    const rows: [string, string][] = [
        ["Trip name", trip.name],
        ["Destination", trip.destination],
        ["Timezone", trip.destinationTimezone],
        ["Dates", trip.startDate ? `${trip.startDate} — ${trip.endDate || "?"}` : "Not set"],
        [
            "Decision deadline",
            trip.deadlineDate ? `${trip.deadlineDate} ${trip.deadlineTime}` : "Not set",
        ],
    ];

    return (
        <section className="q-card p-5 sm:p-6" aria-labelledby="readonly-heading">
            <h2 id="readonly-heading" className="q-card-title">
                Trip details
            </h2>
            <dl className="mt-4 flex flex-col gap-3">
                {rows.map(([label, value]) => (
                    <div key={label} className="flex flex-wrap gap-x-4 gap-y-1">
                        <dt className="q-caption w-40 shrink-0">{label}</dt>
                        <dd className="text-[14px] font-medium tabular">{value}</dd>
                    </div>
                ))}
            </dl>
        </section>
    );
}

/* --- Invite link --------------------------------------------------------- */

function InviteSection({ tripId, inviteLink }: { tripId: string; inviteLink: string }) {
    const action = regenerateInviteCode.bind(null, tripId);
    const [state, formAction, pending] = useActionState(action, EMPTY);
    const [confirming, setConfirming] = useState(false);
    const [copied, setCopied] = useState(false);

    async function copy() {
        try {
            await navigator.clipboard.writeText(inviteLink);
            setCopied(true);
        } catch {
            // Clipboard can be blocked; the input is selectable as the fallback.
            setCopied(false);
        }
    }

    return (
        <section className="q-card p-5 sm:p-6" aria-labelledby="invite-heading">
            <h2 id="invite-heading" className="q-card-title">
                Invite link
            </h2>
            <p className="q-caption mt-1.5">
                Anyone with this link can join the trip. Regenerating it breaks the old
                one.
            </p>

            <div className="flex flex-wrap items-center gap-2 mt-4">
                <span className="text-[var(--text-muted)] shrink-0">
                    <Link2 size={18} strokeWidth={1.75} aria-hidden="true" />
                </span>
                <input
                    readOnly
                    value={inviteLink}
                    className="q-input flex-1 min-w-0 text-[13px]"
                    aria-label="Invite link"
                    onFocus={(e) => e.currentTarget.select()}
                />
                <button type="button" className="q-btn q-btn-secondary !py-2 !px-3" onClick={copy}>
                    {copied ? (
                        <Check size={16} strokeWidth={2} aria-hidden="true" />
                    ) : (
                        <Copy size={16} strokeWidth={1.75} aria-hidden="true" />
                    )}
                    <span className="text-[13px]">{copied ? "Copied" : "Copy"}</span>
                </button>
            </div>

            {state.ok && (
                <p className="q-banner-info mt-4" role="status">
                    <Check
                        size={18}
                        strokeWidth={2}
                        className="text-[var(--success)] shrink-0 mt-0.5"
                        aria-hidden="true"
                    />
                    <span className="text-[14px]">
                        New link issued. {state.notice} Reload to see it.
                    </span>
                </p>
            )}

            {state.error && (
                <p className="q-form-error mt-4">
                    <CircleAlert size={15} strokeWidth={1.75} aria-hidden="true" />
                    {state.error}
                </p>
            )}

            <div className="mt-4 pt-4 border-t border-[var(--border)]">
                {confirming ? (
                    <form action={formAction} className="flex flex-wrap items-center gap-3">
                        <input type="hidden" name="confirm" value="regenerate" />
                        <p className="text-[14px] flex items-start gap-2 min-w-0 flex-1">
                            <TriangleAlert
                                size={18}
                                strokeWidth={1.75}
                                className="text-[var(--warning)] shrink-0 mt-0.5"
                                aria-hidden="true"
                            />
                            <span>
                                The current link stops working immediately. Anyone you have
                                already sent it to will need the new one.
                            </span>
                        </p>
                        <button
                            type="submit"
                            className="q-btn q-btn-secondary !py-2 !px-3 text-[13px]"
                            disabled={pending}
                        >
                            {pending ? "Issuing…" : "Issue a new link"}
                        </button>
                        <button
                            type="button"
                            className="q-btn q-btn-quiet !py-2 !px-3 text-[13px]"
                            onClick={() => setConfirming(false)}
                        >
                            Keep the current one
                        </button>
                    </form>
                ) : (
                    <button
                        type="button"
                        className="q-btn q-btn-secondary !py-2 !px-3 text-[13px]"
                        onClick={() => setConfirming(true)}
                    >
                        Regenerate invite link
                    </button>
                )}
            </div>
        </section>
    );
}

/* --- Roster -------------------------------------------------------------- */

function RosterSection({
    tripId,
    members,
    viewerMembershipId,
}: {
    tripId: string;
    members: SettingsMember[];
    viewerMembershipId: string;
}) {
    return (
        <section className="q-card overflow-hidden" aria-labelledby="roster-heading">
            <div className="p-5 sm:p-6 pb-4">
                <h2 id="roster-heading" className="q-card-title">
                    Who is on the trip
                </h2>
                <p className="q-caption mt-1.5">
                    Removing someone drops their journey, lodging and pledge. It leaves
                    their expense shares alone — see the note on each row.
                </p>
            </div>

            <ul className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
                {members.map((m) => (
                    <RosterRow
                        key={m.membershipId}
                        tripId={tripId}
                        member={m}
                        viewerMembershipId={viewerMembershipId}
                    />
                ))}
            </ul>
        </section>
    );
}

function RosterRow({
    tripId,
    member,
    viewerMembershipId,
}: {
    tripId: string;
    member: SettingsMember;
    viewerMembershipId: string;
}) {
    const [mode, setMode] = useState<"idle" | "removing" | "transferring">("idle");

    return (
        <li className="p-4 sm:px-6">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
                <Avatar
                    name={member.displayName}
                    colorIndex={member.colorIndex}
                    size="md"
                    decorative
                />

                <div className="min-w-0 flex-1">
                    <p className="font-medium truncate">
                        {member.displayName}
                        {member.isViewer && (
                            <span className="text-[var(--text-muted)] font-normal"> (you)</span>
                        )}
                    </p>
                    <p className="q-caption">
                        {member.role === "organizer" ? "Organizer" : "Member"}
                    </p>
                </div>

                {mode === "idle" && (
                    <div className="flex items-center gap-2 ml-auto">
                        {!member.isViewer && (
                            <button
                                type="button"
                                className="q-btn q-btn-quiet !py-2 !px-3 text-[13px]"
                                onClick={() => setMode("transferring")}
                            >
                                <UserCog size={16} strokeWidth={1.75} aria-hidden="true" />
                                Make organizer
                            </button>
                        )}

                        {!member.isViewer && member.role !== "organizer" && (
                            <button
                                type="button"
                                className="q-btn q-btn-secondary !py-2 !px-3 text-[13px]"
                                onClick={() => setMode("removing")}
                            >
                                <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />
                                Remove
                                <span className="q-sr-only"> {member.displayName}</span>
                            </button>
                        )}
                    </div>
                )}
            </div>

            {mode === "removing" && (
                <RemoveConfirm
                    tripId={tripId}
                    member={member}
                    onCancel={() => setMode("idle")}
                />
            )}

            {mode === "transferring" && (
                <TransferConfirm
                    tripId={tripId}
                    member={member}
                    viewerMembershipId={viewerMembershipId}
                    onCancel={() => setMode("idle")}
                />
            )}
        </li>
    );
}

/**
 * The removal confirmation, which states the actual consequences.
 *
 * This is the part PLAN.md insisted on: removal must not silently re-divide
 * expenses. The counts come from `removalImpact`, which reads them rather than
 * guessing, and the expense sentence explains what survives and why.
 */
function RemoveConfirm({
    tripId,
    member,
    onCancel,
}: {
    tripId: string;
    member: SettingsMember;
    onCancel: () => void;
}) {
    const action = removeMember.bind(null, tripId);
    const [state, formAction, pending] = useActionState(action, EMPTY);
    const impact = member.impact;

    const losses: string[] = [];
    if (impact) {
        if (impact.segmentCount > 0) {
            losses.push(
                `${impact.segmentCount} travel ${impact.segmentCount === 1 ? "leg" : "legs"}`,
            );
        }
        if (impact.hasLodging) losses.push("their lodging answer");
        if (impact.hasPledge) losses.push("their pledge");
    }

    return (
        <form action={formAction} className="mt-3 q-banner-warning !items-start">
            <TriangleAlert
                size={20}
                strokeWidth={1.75}
                className="text-[var(--warning)] shrink-0 mt-0.5"
                aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
                <p className="text-[14px] font-semibold">
                    Remove {member.displayName} from the trip?
                </p>

                <ul className="q-caption mt-2 flex flex-col gap-1">
                    {losses.length > 0 && (
                        <li>
                            <strong className="font-semibold">Deleted:</strong>{" "}
                            {losses.join(", ")}. The overlap window is recomputed
                            {impact?.hasPledge ? ", and quorum may stop being met" : ""}.
                        </li>
                    )}

                    {impact && impact.sharedExpenseCount > 0 && (
                        <li>
                            <strong className="font-semibold">Kept:</strong> their share of{" "}
                            <span className="tabular">{impact.sharedExpenseCount}</span>{" "}
                            {impact.sharedExpenseCount === 1 ? "expense" : "expenses"}. Those
                            expenses are not re-divided — the rest of the group&apos;s shares
                            do not grow to cover them.
                        </li>
                    )}

                    {impact && impact.paidExpenseCount > 0 && (
                        <li>
                            <strong className="font-semibold">Kept:</strong> the{" "}
                            <span className="tabular">
                                {money(impact.paidCents, { currency: member.currency })}
                            </span> they
                            fronted across{" "}
                            <span className="tabular">{impact.paidExpenseCount}</span>{" "}
                            {impact.paidExpenseCount === 1 ? "expense" : "expenses"}. Settle-up
                            still shows what is owed to them.
                        </li>
                    )}

                    {impact &&
                        impact.sharedExpenseCount === 0 &&
                        impact.paidExpenseCount === 0 &&
                        losses.length === 0 && <li>They have not entered anything yet.</li>}
                </ul>

                {state.error && (
                    <p className="q-form-error mt-2">
                        <CircleAlert size={15} strokeWidth={1.75} aria-hidden="true" />
                        {state.error}
                    </p>
                )}

                <div className="flex flex-wrap items-center gap-2 mt-3">
                    <input type="hidden" name="membershipId" value={member.membershipId} />
                    <button
                        type="submit"
                        className="q-btn q-btn-secondary !py-2 !px-3 text-[13px]"
                        disabled={pending}
                    >
                        {pending ? "Removing…" : `Remove ${member.displayName}`}
                    </button>
                    <button
                        type="button"
                        className="q-btn q-btn-quiet !py-2 !px-3 text-[13px]"
                        onClick={onCancel}
                    >
                        Cancel
                    </button>
                </div>
            </div>
        </form>
    );
}

function TransferConfirm({
    tripId,
    member,
    viewerMembershipId,
    onCancel,
}: {
    tripId: string;
    member: SettingsMember;
    viewerMembershipId: string;
    onCancel: () => void;
}) {
    const action = transferOrganizer.bind(null, tripId);
    const [state, formAction, pending] = useActionState(action, EMPTY);

    return (
        <form action={formAction} className="mt-3 q-banner-info !items-start">
            <UserCog
                size={20}
                strokeWidth={1.75}
                className="shrink-0 mt-0.5 text-[var(--text-muted)]"
                aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
                <p className="text-[14px] font-semibold">
                    Make {member.displayName} the organizer?
                </p>
                <p className="q-caption mt-1">
                    You become a member and lose access to this screen&apos;s controls. There
                    is always exactly one organizer.
                </p>

                {state.error && (
                    <p className="q-form-error mt-2">
                        <CircleAlert size={15} strokeWidth={1.75} aria-hidden="true" />
                        {state.error}
                    </p>
                )}

                <div className="flex flex-wrap items-center gap-2 mt-3">
                    <input type="hidden" name="membershipId" value={member.membershipId} />
                    <input type="hidden" name="from" value={viewerMembershipId} />
                    <button
                        type="submit"
                        className="q-btn q-btn-secondary !py-2 !px-3 text-[13px]"
                        disabled={pending}
                    >
                        {pending ? "Handing over…" : "Hand over"}
                    </button>
                    <button
                        type="button"
                        className="q-btn q-btn-quiet !py-2 !px-3 text-[13px]"
                        onClick={onCancel}
                    >
                        Cancel
                    </button>
                </div>
            </div>
        </form>
    );
}

/* --- Leave --------------------------------------------------------------- */

function LeaveSection({
    tripId,
    viewerIsOrganizer,
    soloMember,
}: {
    tripId: string;
    viewerIsOrganizer: boolean;
    soloMember: boolean;
}) {
    const action = leaveTrip.bind(null, tripId);
    const [state, formAction, pending] = useActionState(action, EMPTY);
    const [confirming, setConfirming] = useState(false);

    const blocked = viewerIsOrganizer && !soloMember;

    return (
        <section className="q-card p-5 sm:p-6" aria-labelledby="leave-heading">
            <h2 id="leave-heading" className="q-card-title">
                Leave this trip
            </h2>
            <p className="q-caption mt-1.5">
                Your journey, lodging and pledge go with you. Expenses you paid for, and
                your share of the group&apos;s, stay on the trip.
            </p>

            {blocked ? (
                <p className="q-banner-info mt-4" role="status">
                    <CircleAlert
                        size={18}
                        strokeWidth={1.75}
                        className="shrink-0 mt-0.5 text-[var(--text-muted)]"
                        aria-hidden="true"
                    />
                    <span className="text-[14px]">
                        You are the organizer. Hand the role to someone else above, then you
                        can leave.
                    </span>
                </p>
            ) : confirming ? (
                <form action={formAction} className="mt-4 flex flex-wrap items-center gap-3">
                    <input type="hidden" name="confirm" value="leave" />
                    <p className="text-[14px] flex items-start gap-2 min-w-0 flex-1">
                        <TriangleAlert
                            size={18}
                            strokeWidth={1.75}
                            className="text-[var(--warning)] shrink-0 mt-0.5"
                            aria-hidden="true"
                        />
                        <span>
                            {soloMember
                                ? "You are the only member, so the trip will be left with nobody on it."
                                : "You will need a new invite link to come back."}
                        </span>
                    </p>
                    <button
                        type="submit"
                        className="q-btn q-btn-secondary !py-2 !px-3 text-[13px]"
                        disabled={pending}
                    >
                        {pending ? "Leaving…" : "Leave trip"}
                    </button>
                    <button
                        type="button"
                        className="q-btn q-btn-quiet !py-2 !px-3 text-[13px]"
                        onClick={() => setConfirming(false)}
                    >
                        Stay
                    </button>
                </form>
            ) : (
                <button
                    type="button"
                    className="q-btn q-btn-secondary !py-2 !px-3 text-[13px] mt-4"
                    onClick={() => setConfirming(true)}
                >
                    Leave trip
                </button>
            )}

            {state.error && (
                <p className="q-form-error mt-3">
                    <CircleAlert size={15} strokeWidth={1.75} aria-hidden="true" />
                    {state.error}
                </p>
            )}
        </section>
    );
}

/* --- Field chrome -------------------------------------------------------- */

function Field({
    label,
    name,
    type = "text",
    error,
    defaultValue,
    hint,
    required,
}: {
    label: string;
    name: string;
    type?: string;
    error?: string;
    defaultValue?: string;
    hint?: string;
    required?: boolean;
}) {
    const id = `settings-${name}`;

    return (
        <div>
            <label htmlFor={id} className="q-label">
                {label}
                {!required && (
                    <span className="font-normal text-[var(--text-muted)]"> (optional)</span>
                )}
            </label>
            <input
                id={id}
                name={name}
                type={type}
                defaultValue={defaultValue}
                required={required}
                className={`q-input mt-1.5 ${type === "date" || type === "time" ? "tabular" : ""} ${
                    error ? "q-input-error" : ""
                }`}
                aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
            />
            {error ? (
                <p id={`${id}-error`} className="q-form-error mt-1.5">
                    <CircleAlert
                        size={15}
                        strokeWidth={1.75}
                        className="shrink-0 mt-px"
                        aria-hidden="true"
                    />
                    {error}
                </p>
            ) : (
                hint && (
                    <span id={`${id}-hint`} className="q-hint">
                        {hint}
                    </span>
                )
            )}
        </div>
    );
}
