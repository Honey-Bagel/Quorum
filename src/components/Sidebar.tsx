/**
 * Trip sidebar.
 *
 * Ported from `renderSidebar` in mockups/assets/quorum.js. Hidden below 900px,
 * where MobileTabBar takes over — see the media query in globals.css.
 */

import Link from "next/link";
import { UserPlus } from "lucide-react";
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
                <div className="flex flex-wrap gap-1.5" role="list" aria-label="Trip members">
                    {members.map((m) => (
                        <span role="listitem" key={m.membershipId}>
                            <Avatar name={m.displayName} colorIndex={m.colorIndex} size="md" />
                        </span>
                    ))}
                </div>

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
