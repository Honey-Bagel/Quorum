/**
 * Trip navigation model.
 *
 * Seven flat tabs read as seven separate tools. The trip has three places a
 * person actually goes: the trip itself (who is coming, when, where they
 * sleep, what the group is doing), the money, and the conversation. Each
 * section page still has its own URL; the groups only decide how they are
 * presented. The sidebar renders the groups as a tree, the phone tab bar
 * renders one tab per group, and `SectionTabs` gives phones the pages inside
 * the current group. All three read this one list so they cannot drift.
 */

import {
    BedDouble,
    Calendar,
    Compass,
    House,
    MessageCircle,
    Plane,
    Receipt,
    Scale,
    Wallet,
    type LucideIcon,
} from "lucide-react";

export interface NavItem {
    id: string;
    label: string;
    /** Appended to /trips/[tripId]; empty string is the overview itself. */
    segment: string;
    icon: LucideIcon;
}

export interface NavGroup {
    id: "trip" | "money" | "chat";
    label: string;
    icon: LucideIcon;
    items: NavItem[];
}

export const TRIP_NAV_GROUPS: NavGroup[] = [
    {
        id: "trip",
        label: "Trip",
        icon: Compass,
        items: [
            { id: "overview", label: "Overview", segment: "", icon: House },
            { id: "journeys", label: "Journeys", segment: "journeys", icon: Plane },
            { id: "lodging", label: "Lodging", segment: "lodging", icon: BedDouble },
            { id: "activities", label: "Activities", segment: "activities", icon: Calendar },
        ],
    },
    {
        id: "money",
        label: "Money",
        icon: Wallet,
        items: [
            { id: "expenses", label: "Expenses", segment: "expenses", icon: Receipt },
            { id: "balance", label: "Balance", segment: "balance", icon: Scale },
        ],
    },
    {
        id: "chat",
        label: "Chat",
        icon: MessageCircle,
        items: [{ id: "chat", label: "Chat", segment: "chat", icon: MessageCircle }],
    },
];

/** Every section page, flat, in nav order. */
export const TRIP_NAV: NavItem[] = TRIP_NAV_GROUPS.flatMap((g) => g.items);

export function hrefFor(tripId: string, item: NavItem) {
    return item.segment ? `/trips/${tripId}/${item.segment}` : `/trips/${tripId}`;
}

/**
 * Which section a pathname is under. Pure, so the client nav and any server
 * caller agree. Pages outside the nav (settings, invite, dates, commitment)
 * belong to no item and return null, so nothing lights up as if it were them.
 */
export function activeNavItem(tripId: string, pathname: string): NavItem | null {
    const base = `/trips/${tripId}`;
    if (!pathname.startsWith(base)) return null;
    const segment = pathname.slice(base.length).replace(/^\//, "").split("/")[0] ?? "";
    return TRIP_NAV.find((n) => n.segment === segment) ?? null;
}

export function groupOf(item: NavItem | null): NavGroup | null {
    if (!item) return null;
    return TRIP_NAV_GROUPS.find((g) => g.items.some((i) => i.id === item.id)) ?? null;
}
