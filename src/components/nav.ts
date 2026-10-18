/**
 * Trip navigation model.
 *
 * Ported from the `nav` array in mockups/assets/quorum.js. The sidebar and the
 * mobile tab bar render from this same list so they can never drift apart.
 */

import {
    BedDouble,
    Calendar,
    House,
    MessageCircle,
    Plane,
    Receipt,
    Scale,
    type LucideIcon,
} from "lucide-react";

export interface NavItem {
    id: string;
    label: string;
    /** Appended to /trips/[tripId]; empty string is the overview itself. */
    segment: string;
    icon: LucideIcon;
}

export const TRIP_NAV: NavItem[] = [
    { id: "overview", label: "Overview", segment: "", icon: House },
    { id: "journeys", label: "Journeys", segment: "journeys", icon: Plane },
    { id: "lodging", label: "Lodging", segment: "lodging", icon: BedDouble },
    { id: "activities", label: "Activities", segment: "activities", icon: Calendar },
    { id: "expenses", label: "Expenses", segment: "expenses", icon: Receipt },
    { id: "balance", label: "Balance", segment: "balance", icon: Scale },
    { id: "chat", label: "Chat", segment: "chat", icon: MessageCircle },
];

export function hrefFor(tripId: string, item: NavItem) {
    return item.segment ? `/trips/${tripId}/${item.segment}` : `/trips/${tripId}`;
}
