"use client";

/**
 * The current page's name for the breadcrumb, with its group in front when
 * the group holds more than one page: "Money / Balance", but just "Chat".
 *
 * Derived from the pathname rather than passed down, so each page does not
 * have to remember to declare it and drift from the nav.
 */

import { usePathname } from "next/navigation";
import { TRIP_NAV, activeNavItem, groupOf } from "./nav";

export function PageLabel({ tripId }: { tripId: string }) {
    const pathname = usePathname() ?? "";
    const base = `/trips/${tripId}`;
    const rest = pathname.startsWith(base) ? pathname.slice(base.length) : "";
    const segment = rest.replace(/^\//, "").split("/")[0] ?? "";

    // Routes that exist but are deliberately not in the nav: header links and
    // pages reached from a card, so none has a nav entry to read a label from.
    if (segment === "invite") return <>Invite</>;
    if (segment === "settings") return <>Settings</>;
    if (segment === "dates") return <>Dates</>;
    if (segment === "commitment") return <>Commitment</>;

    const item = activeNavItem(tripId, pathname) ?? TRIP_NAV[0];
    const group = groupOf(item);

    if (group && group.items.length > 1) {
        return (
            <>
                <span className="font-normal text-[var(--text-muted)] max-[900px]:hidden">
                    {group.label}
                    <span aria-hidden="true" className="mx-2 text-[var(--border-strong)]">
                        /
                    </span>
                </span>
                {item.label}
            </>
        );
    }
    return <>{item.label}</>;
}
