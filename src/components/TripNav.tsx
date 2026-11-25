"use client";

/**
 * The trip navigation: the sidebar tree, the phone tab bar, and the phone's
 * section tabs.
 *
 * Client components only because the active item comes from the pathname;
 * everything else in the shell stays on the server. All three render from
 * `TRIP_NAV_GROUPS` in ./nav, so they cannot drift apart.
 */

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Search } from "lucide-react";
import { TRIP_NAV_GROUPS, activeNavItem, groupOf, hrefFor, type NavItem } from "./nav";
import { openCommandPalette } from "./CommandPalette";

/** Counts shown as nav badges, keyed by nav item id. */
export type NavCounts = Partial<Record<string, number>>;

function useActive(tripId: string) {
    const pathname = usePathname() ?? "";
    const item = activeNavItem(tripId, pathname);
    return { item, group: groupOf(item) };
}

/**
 * Desktop: three groups. The group you are in opens to show its pages, the
 * others stay a single row, so the sidebar always reads as three places.
 */
export function SidebarNav({ tripId, counts = {} }: { tripId: string; counts?: NavCounts }) {
    const { item: active, group: activeGroup } = useActive(tripId);

    return (
        <nav className="q-nav" aria-label="Trip sections">
            {TRIP_NAV_GROUPS.map((group) => {
                const Icon = group.icon;
                const open = group.id === activeGroup?.id;
                const single = group.items.length === 1;
                const groupCount = single ? counts[group.items[0].id] : undefined;

                return (
                    <div key={group.id} className="q-nav-group" data-open={open || undefined}>
                        <Link
                            href={hrefFor(tripId, group.items[0])}
                            className="q-nav-item"
                            aria-current={single && open ? "page" : undefined}
                            data-group-active={open || undefined}
                        >
                            <Icon size={19} strokeWidth={1.75} style={{ flex: "none" }} aria-hidden="true" />
                            <span className="q-nav-label">{group.label}</span>
                            {groupCount ? <Count n={groupCount} /> : null}
                        </Link>

                        {!single && open && (
                            <ul className="q-nav-sub">
                                {group.items.map((item) => (
                                    <li key={item.id}>
                                        <SubLink
                                            tripId={tripId}
                                            item={item}
                                            active={item.id === active?.id}
                                            count={counts[item.id]}
                                        />
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                );
            })}
        </nav>
    );
}

function SubLink({
    tripId,
    item,
    active,
    count,
}: {
    tripId: string;
    item: NavItem;
    active: boolean;
    count?: number;
}) {
    return (
        <Link
            href={hrefFor(tripId, item)}
            className="q-nav-subitem"
            aria-current={active ? "page" : undefined}
        >
            <span className="q-nav-label">{item.label}</span>
            {count ? <Count n={count} /> : null}
        </Link>
    );
}

function Count({ n }: { n: number }) {
    return (
        <span className="q-nav-count tabular">
            {n}
            <span className="q-sr-only"> items</span>
        </span>
    );
}

/**
 * Phone: one tab per group plus search. Four targets instead of seven, so
 * each label is readable at 390px without shrinking to 10px.
 */
export function MobileTabBar({ tripId }: { tripId: string }) {
    const { group: activeGroup } = useActive(tripId);

    return (
        <nav className="q-tabbar" aria-label="Trip sections">
            {TRIP_NAV_GROUPS.map((group) => {
                const Icon = group.icon;
                return (
                    <Link
                        key={group.id}
                        href={hrefFor(tripId, group.items[0])}
                        className="q-tabbar-item"
                        aria-current={group.id === activeGroup?.id ? "page" : undefined}
                    >
                        <Icon size={21} strokeWidth={1.75} aria-hidden="true" />
                        <span>{group.label}</span>
                    </Link>
                );
            })}
            <button type="button" className="q-tabbar-item" onClick={openCommandPalette}>
                <Search size={21} strokeWidth={1.75} aria-hidden="true" />
                <span>Find or add</span>
            </button>
        </nav>
    );
}

/**
 * Phone only (the sidebar tree does this job on desktop): the pages inside
 * the current group, as a scrollable row of tabs under the top bar.
 */
export function SectionTabs({ tripId, counts = {} }: { tripId: string; counts?: NavCounts }) {
    const { item: active, group } = useActive(tripId);
    if (!group || group.items.length < 2) return null;

    return (
        <nav className="q-section-tabs" aria-label={`${group.label} pages`}>
            {group.items.map((item) => (
                <Link
                    key={item.id}
                    href={hrefFor(tripId, item)}
                    className="q-section-tab"
                    aria-current={item.id === active?.id ? "page" : undefined}
                >
                    {item.label}
                    {counts[item.id] ? (
                        <span className="q-nav-count tabular">
                            {counts[item.id]}
                            <span className="q-sr-only"> items</span>
                        </span>
                    ) : null}
                </Link>
            ))}
        </nav>
    );
}
