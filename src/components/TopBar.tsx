/**
 * Trip top bar.
 *
 * Ported from `renderTopBar` in mockups/assets/quorum.js. The comps' search
 * field is now the command palette's trigger: find a page, start an action,
 * or paste a confirmation.
 */

import Link from "next/link";
import { ChevronsUpDown, Settings, UserPlus } from "lucide-react";
import { Avatar } from "./Avatar";
import { SignOutButton } from "./SignOutButton";
import { CommandPaletteTrigger } from "./CommandPalette";
import type { TripMember } from "@/lib/trips";

export function TopBar({
    tripId,
    tripName,
    pageLabel,
    viewer,
}: {
    tripId: string;
    tripName: string;
    pageLabel: React.ReactNode;
    viewer: TripMember;
}) {
    return (
        <header className="q-topbar">
            <nav aria-label="Breadcrumb" className="min-w-0 flex-1">
                <ol className="flex items-center gap-2 text-[14px] min-w-0">
                    <li className="truncate text-[var(--text-muted)]">
                        {/* Desktop has the sidebar's trip switcher; below 900px
                            the sidebar is gone, so the trip name takes its job. */}
                        <Link
                            href={`/trips/${tripId}`}
                            className="hover:text-[var(--text)] hover:underline max-[900px]:hidden"
                        >
                            {tripName}
                        </Link>
                        <Link
                            href="/trips"
                            className="inline-flex items-center gap-1 max-w-full hover:text-[var(--text)] min-[901px]:hidden"
                        >
                            <span className="truncate">{tripName}</span>
                            <ChevronsUpDown
                                size={14}
                                strokeWidth={1.75}
                                className="shrink-0"
                                aria-hidden="true"
                            />
                            <span className="q-sr-only">, switch trip</span>
                        </Link>
                    </li>
                    {/* Phones show the section tabs right below, so the page
                        name would only say it twice in half the space. */}
                    <li aria-hidden="true" className="text-[var(--border-strong)] max-[900px]:hidden">
                        /
                    </li>
                    <li className="font-semibold truncate max-[900px]:hidden" aria-current="page">
                        {pageLabel}
                    </li>
                </ol>
            </nav>

            <div className="max-[900px]:hidden w-[280px] shrink">
                <CommandPaletteTrigger />
            </div>

            {/* The sidebar's "Invite people" has no phone home otherwise. */}
            <Link
                href={`/trips/${tripId}/invite`}
                className="q-btn q-btn-quiet !p-2 min-[901px]:hidden"
                title="Invite people"
            >
                <UserPlus size={18} strokeWidth={1.75} aria-hidden="true" />
                <span className="q-sr-only">Invite people</span>
            </Link>

            {/* Settings is a header link, not a nav section: it is something
                you visit once, not a place the trip lives. */}
            <Link
                href={`/trips/${tripId}/settings`}
                className="q-btn q-btn-quiet !p-2"
                title="Trip settings"
            >
                <Settings size={18} strokeWidth={1.75} aria-hidden="true" />
                <span className="q-sr-only">Trip settings</span>
            </Link>

            <SignOutButton className="hidden sm:inline-flex" />

            <Link
                href="/account"
                className="rounded-full"
                aria-label={`${viewer.displayName}, your account`}
                title="Your account"
            >
                <Avatar name={viewer.displayName} colorIndex={viewer.colorIndex} size="lg" decorative />
            </Link>
        </header>
    );
}
