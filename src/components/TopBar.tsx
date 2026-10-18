/**
 * Trip top bar.
 *
 * Ported from `renderTopBar` in mockups/assets/quorum.js. The search field and
 * notification bell from the comps arrive with the features they drive; the
 * breadcrumb and account control are real now.
 */

import Link from "next/link";
import { Avatar } from "./Avatar";
import { SignOutButton } from "./SignOutButton";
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
                        <Link
                            href={`/trips/${tripId}`}
                            className="hover:text-[var(--text)] hover:underline"
                        >
                            {tripName}
                        </Link>
                    </li>
                    <li aria-hidden="true" className="text-[var(--border-strong)]">
                        /
                    </li>
                    <li className="font-semibold truncate" aria-current="page">
                        {pageLabel}
                    </li>
                </ol>
            </nav>

            <SignOutButton className="hidden sm:inline-flex" />

            <Avatar name={viewer.displayName} colorIndex={viewer.colorIndex} size="lg" />
        </header>
    );
}
