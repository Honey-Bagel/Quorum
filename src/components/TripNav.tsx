"use client";

/**
 * The trip navigation lists, for the sidebar and the mobile tab bar.
 *
 * Ported from `renderSidebar` / `renderTabBar` in mockups/assets/quorum.js.
 * Client components only because the active item comes from the pathname;
 * everything else in the shell stays on the server.
 */

import Link from "next/link";
import { usePathname } from "next/navigation";
import { TRIP_NAV, hrefFor, type NavItem } from "./nav";

/**
 * Which nav item the current path is under.
 *
 * Longest matching segment wins so /trips/x/expenses does not also light up
 * Overview, whose segment is the empty string.
 */
function useActiveId(tripId: string) {
    const pathname = usePathname() ?? "";
    const base = `/trips/${tripId}`;
    const rest = pathname.startsWith(base) ? pathname.slice(base.length) : "";
    const segment = rest.replace(/^\//, "").split("/")[0] ?? "";
    const match = TRIP_NAV.find((n) => n.segment !== "" && n.segment === segment);
    return match ? match.id : "overview";
}

/** Counts shown as nav badges, keyed by nav item id. */
export type NavCounts = Partial<Record<string, number>>;

export function SidebarNav({ tripId, counts = {} }: { tripId: string; counts?: NavCounts }) {
    const activeId = useActiveId(tripId);

    return (
        <nav className="q-nav">
            {TRIP_NAV.map((item) => (
                <NavLink
                    key={item.id}
                    item={item}
                    tripId={tripId}
                    active={item.id === activeId}
                    count={counts[item.id]}
                />
            ))}
        </nav>
    );
}

function NavLink({
    item,
    tripId,
    active,
    count,
}: {
    item: NavItem;
    tripId: string;
    active: boolean;
    count?: number;
}) {
    const Icon = item.icon;
    return (
        <Link
            href={hrefFor(tripId, item)}
            className="q-nav-item"
            aria-current={active ? "page" : undefined}
        >
            <Icon size={20} strokeWidth={1.75} style={{ flex: "none" }} aria-hidden="true" />
            <span className="q-nav-label">{item.label}</span>
            {count ? (
                <span className="q-nav-count tabular">
                    {count}
                    <span className="q-sr-only"> items</span>
                </span>
            ) : null}
        </Link>
    );
}

export function MobileTabBar({ tripId, counts = {} }: { tripId: string; counts?: NavCounts }) {
    const activeId = useActiveId(tripId);

    return (
        <nav className="q-tabbar" aria-label="Trip sections">
            {TRIP_NAV.map((item) => {
                const Icon = item.icon;
                const count = counts[item.id];
                return (
                    <Link
                        key={item.id}
                        href={hrefFor(tripId, item)}
                        className="q-tabbar-item"
                        aria-current={item.id === activeId ? "page" : undefined}
                    >
                        <Icon size={21} strokeWidth={1.75} aria-hidden="true" />
                        <span>{item.label}</span>
                        {count ? (
                            <span className="q-tabbar-badge tabular" aria-hidden="true">
                                {count}
                            </span>
                        ) : null}
                    </Link>
                );
            })}
        </nav>
    );
}
