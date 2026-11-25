/**
 * Trip sidebar.
 *
 * Ported from `renderSidebar` in mockups/assets/quorum.js. Hidden below 900px,
 * where MobileTabBar takes over — see the media query in globals.css.
 */

import Link from "next/link";
import { Check, CircleDashed, Minus, UserPlus } from "lucide-react";
import { Avatar } from "./Avatar";
import { Wordmark } from "./BrandMark";
import { SidebarNav, type NavCounts } from "./TripNav";
import type { TripMember } from "@/lib/trips";

export function Sidebar({
    tripId,
    tripName,
    members,
    viewer,
    counts,
}: {
    tripId: string;
    tripName: string;
    members: TripMember[];
    viewer: TripMember;
    counts?: NavCounts;
}) {
    return (
        <aside className="q-sidebar" aria-label="Trip navigation">
            <div className="q-wordmark">
                <Wordmark size="lg" />
            </div>

            <Link href="/trips" className="q-trip-switcher">
                <span className="truncate">{tripName}</span>
                <span className="q-sr-only">Switch trip</span>
            </Link>

            <SidebarNav tripId={tripId} counts={counts} />

            <div className="q-sidebar-foot">
                {/* Who is in, and where each person stands. This replaced the
                    overview's separate roster card: the list is on every
                    screen, so it does not need a section of its own.
                    Commitment *state* is public (the group plans around who
                    has booked); a pledge's threshold never appears here. */}
                <h2 className="q-sidebar-heading">
                    People <span className="tabular font-normal">{members.length}</span>
                </h2>
                <ul className="q-member-list">
                    {members.map((m) => (
                        <li key={m.membershipId} className="q-member-row">
                            <Avatar name={m.displayName} colorIndex={m.colorIndex} size="sm" decorative />
                            <span className="min-w-0 flex-1 truncate">
                                {m.displayName.trim().split(/\s+/)[0]}
                                {m.userId === viewer.userId && (
                                    <span className="text-[var(--text-muted)]"> (you)</span>
                                )}
                                <span className="q-sr-only">, {stateLabel(m.commitmentState) ?? "undecided"}</span>
                            </span>
                            <StateChip state={m.commitmentState} />
                        </li>
                    ))}
                </ul>

                <Link href={`/trips/${tripId}/invite`} className="q-invite">
                    <UserPlus size={20} strokeWidth={1.75} aria-hidden="true" />
                    <span>Invite people</span>
                </Link>

                {/* Who you are on this trip. Opens your account, not the
                    invite page, which is not what anyone clicking their own
                    name expects. */}
                <Link href="/account" className="q-user-row" aria-label={`${viewer.displayName}, your account`}>
                    <Avatar
                        name={viewer.displayName}
                        colorIndex={viewer.colorIndex}
                        size="lg"
                        decorative
                    />
                    <span className="min-w-0 flex-1 text-left">
                        <span className="block text-[14px] font-semibold leading-tight truncate">
                            {viewer.displayName}
                        </span>
                        <span className="block text-[13px] text-[var(--text-muted)] leading-tight">
                            {viewer.role === "organizer" ? "Organizer" : "Member"}
                        </span>
                    </span>
                </Link>
            </div>
        </aside>
    );
}

function stateLabel(state: TripMember["commitmentState"]) {
    if (state === "committed") return "Booked";
    if (state === "pledged") return "Pledged";
    if (state === "out") return "Out";
    return null;
}

/**
 * The state as an icon plus a word (invariant 6). `interested` is the default
 * on join and shows nothing: labelling everyone "interested" says nothing.
 */
function StateChip({ state }: { state: TripMember["commitmentState"] }) {
    const label = stateLabel(state);
    if (!label) return null;
    const Icon = state === "committed" ? Check : state === "pledged" ? CircleDashed : Minus;
    return (
        <span className="q-state-chip" data-state={state} aria-hidden="true">
            <Icon size={12} strokeWidth={2.25} />
            {label}
        </span>
    );
}
