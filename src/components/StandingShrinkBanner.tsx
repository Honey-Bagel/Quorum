"use client";

/**
 * The overview's standing shrink warning — `<ShrinkWarningBanner />` in
 * mockups/overview.html.
 *
 * The per-save banner in JourneyList has the before/after pair in hand at the
 * moment of the write. This one renders long afterwards, from a
 * `segment_changes` row recorded at that moment precisely so the "before" is
 * not lost — see the table comment in schema.ts and the read in lib/changes.ts.
 *
 * Invariant 6: the warning states both durations as text beside the icon, and
 * the amber is decoration on a message that reads identically without it.
 *
 * Dismissal is per-reader and per-change, kept in sessionStorage: this is a
 * notice, not a shared decision, and one person clearing it should not hide it
 * from everyone else. It comes back on a new change because the key is the
 * change id.
 */

import { useState } from "react";
import Link from "next/link";
import { TriangleAlert } from "lucide-react";
import { duration } from "@/lib/format";

export interface StandingShrink {
    id: string;
    travellerName: string | null;
    changedByName: string;
    action: string;
    beforeHours: number;
    afterHours: number;
    /** "2 hours ago", pre-computed on the server. */
    relative: string;
    /** Absolute instant for the tooltip, in the destination zone. */
    absolute: string;
}

const STORAGE_PREFIX = "quorum:shrink-dismissed:";

export function StandingShrinkBanner({
    tripId,
    shrink,
}: {
    tripId: string;
    shrink: StandingShrink;
}) {
    // Read during the initialiser rather than in an effect: an effect that
    // hides the banner would flash it first, and `setState` in an effect is
    // what the React lint rules reject. The initialiser runs on the client
    // only after hydration, so the server render is the un-dismissed banner.
    const [dismissed, setDismissed] = useState(() => {
        if (typeof window === "undefined") return false;
        try {
            return window.sessionStorage.getItem(STORAGE_PREFIX + shrink.id) === "1";
        } catch {
            // Private mode or blocked storage: show the banner rather than
            // swallowing a warning because we could not read a preference.
            return false;
        }
    });

    if (dismissed) return null;

    function dismiss() {
        try {
            window.sessionStorage.setItem(STORAGE_PREFIX + shrink.id, "1");
        } catch {
            // Dismissal simply does not persist; hiding it now still works.
        }
        setDismissed(true);
    }

    return (
        <div className="q-banner-warning" role="status">
            <TriangleAlert
                size={22}
                strokeWidth={1.75}
                className="text-[var(--warning)] mt-0.5 shrink-0"
                aria-hidden="true"
            />

            <div className="flex-1 min-w-[min(100%,260px)]">
                <p className="text-[14px] font-semibold text-[var(--text)]">
                    {headline(shrink)} cuts the full-group window from{" "}
                    <span className="tabular">{duration(shrink.beforeHours)}</span> to{" "}
                    <span className="tabular">{duration(shrink.afterHours)}</span>
                </p>
                <p className="q-caption mt-1" title={shrink.absolute}>
                    Changed {shrink.relative} by {shrink.changedByName}
                </p>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
                <Link
                    href={`/trips/${tripId}/journeys`}
                    className="q-btn q-btn-secondary text-[13px] !py-2 !px-3.5"
                >
                    See timeline
                </Link>
                <button
                    type="button"
                    className="q-btn q-btn-quiet text-[13px] !py-2 !px-3.5"
                    onClick={dismiss}
                >
                    Dismiss
                </button>
            </div>
        </div>
    );
}

/**
 * "Maya's new return flight", "A removed leg", "A journey change".
 *
 * Names the traveller when we still know who it was — the membership may have
 * been removed since — and never asserts which leg it was, because the audit
 * row records that the window moved, not which direction the flight went.
 */
function headline(shrink: StandingShrink) {
    const who = shrink.travellerName ? possessive(firstName(shrink.travellerName)) : null;

    if (shrink.action === "delete") {
        return who ? `${who} removed journey leg` : "A removed journey leg";
    }
    if (shrink.action === "create") {
        return who ? `${who} new journey leg` : "A new journey leg";
    }
    return who ? `${who} changed journey` : "A changed journey";
}

function firstName(displayName: string) {
    return displayName.trim().split(/\s+/)[0] || displayName;
}

/** "Maya" -> "Maya's"; "Chris" -> "Chris'". */
function possessive(name: string) {
    return name.endsWith("s") ? `${name}'` : `${name}'s`;
}
