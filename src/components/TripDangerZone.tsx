"use client";

/**
 * Organizer-only archive and delete controls, rendered under the settings
 * screen. Self-contained: imports only server actions.
 *
 * Invariant 6: every state is words with an icon. Deleting needs the trip's
 * name typed, the same bar as GitHub, because it removes every journey,
 * expense and message on the trip.
 */

import { useActionState, useState } from "react";
import { Archive, ArchiveRestore, CircleAlert, TriangleAlert } from "lucide-react";
import {
    deleteTrip,
    setArchived,
    type LifecycleState,
} from "@/app/trips/[tripId]/settings/lifecycle-actions";

const EMPTY: LifecycleState = {};

export function TripDangerZone({
    tripId,
    tripName,
    archived,
}: {
    tripId: string;
    tripName: string;
    archived: boolean;
}) {
    return (
        <section className="q-card p-5 sm:p-6" aria-labelledby="danger-heading">
            <h2 id="danger-heading" className="q-card-title">
                Archive or delete
            </h2>
            <div className="flex flex-col gap-6 mt-4">
                <ArchiveControl tripId={tripId} archived={archived} />
                <DeleteControl tripId={tripId} tripName={tripName} />
            </div>
        </section>
    );
}

function ArchiveControl({ tripId, archived }: { tripId: string; archived: boolean }) {
    const action = setArchived.bind(null, tripId, !archived);
    const [state, formAction, pending] = useActionState(action, EMPTY);

    return (
        <form action={formAction}>
            <p className="q-caption">
                {archived
                    ? "This trip is archived. It sits in the Archived list on the trips page and everything on it still works."
                    : "Archiving moves the trip to the Archived list. Nothing is deleted, and anyone can still open it."}
            </p>
            <button type="submit" className="q-btn q-btn-secondary !py-2 !px-3 text-[13px] mt-3" disabled={pending}>
                {archived ? (
                    <ArchiveRestore size={16} strokeWidth={1.75} aria-hidden="true" />
                ) : (
                    <Archive size={16} strokeWidth={1.75} aria-hidden="true" />
                )}
                {archived ? "Unarchive trip" : "Archive trip"}
            </button>
            {state.ok && archived === false && (
                <p className="q-caption mt-2" role="status">
                    Unarchived.
                </p>
            )}
            {state.error && (
                <p className="q-form-error mt-3" role="alert">
                    <CircleAlert size={15} strokeWidth={1.75} aria-hidden="true" />
                    {state.error}
                </p>
            )}
        </form>
    );
}

function DeleteControl({ tripId, tripName }: { tripId: string; tripName: string }) {
    const action = deleteTrip.bind(null, tripId);
    const [state, formAction, pending] = useActionState(action, EMPTY);
    const [open, setOpen] = useState(false);
    const [typed, setTyped] = useState("");
    const ready = typed.trim() === tripName;

    return (
        <div className="border-t border-[var(--border)] pt-5">
            <p className="q-caption">
                Deleting removes the trip for everyone: every journey, lodging entry, expense,
                activity and message. This cannot be undone.
            </p>

            {open ? (
                <form action={formAction} className="mt-3 flex flex-col gap-3">
                    <p className="text-[14px] flex items-start gap-2">
                        <TriangleAlert
                            size={18}
                            strokeWidth={1.75}
                            className="text-[var(--warning)] shrink-0 mt-0.5"
                            aria-hidden="true"
                        />
                        <span>
                            Type <strong className="font-semibold">{tripName}</strong> to confirm.
                        </span>
                    </p>
                    <input
                        name="confirmName"
                        value={typed}
                        onChange={(e) => setTyped(e.target.value)}
                        className="q-input"
                        aria-label={`Type ${tripName} to confirm`}
                        autoComplete="off"
                    />
                    <div className="flex flex-wrap gap-3">
                        <button type="submit" className="q-btn q-btn-danger" disabled={!ready || pending}>
                            {pending ? "Deleting…" : "Delete trip"}
                        </button>
                        <button
                            type="button"
                            className="q-btn q-btn-quiet"
                            onClick={() => {
                                setOpen(false);
                                setTyped("");
                            }}
                        >
                            Keep trip
                        </button>
                    </div>
                </form>
            ) : (
                <button
                    type="button"
                    className="q-btn q-btn-danger !py-2 !px-3 text-[13px] mt-3"
                    onClick={() => setOpen(true)}
                >
                    Delete trip…
                </button>
            )}

            {state.error && (
                <p className="q-form-error mt-3" role="alert">
                    <CircleAlert size={15} strokeWidth={1.75} aria-hidden="true" />
                    {state.error}
                </p>
            )}
        </div>
    );
}
