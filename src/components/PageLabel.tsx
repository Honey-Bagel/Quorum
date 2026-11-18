"use client";

/**
 * The current section's name, for the breadcrumb.
 *
 * Derived from the pathname rather than passed down, so each page does not
 * have to remember to declare it and drift from the nav.
 */

import { usePathname } from "next/navigation";
import { TRIP_NAV } from "./nav";

export function PageLabel({ tripId }: { tripId: string }) {
    const pathname = usePathname() ?? "";
    const base = `/trips/${tripId}`;
    const rest = pathname.startsWith(base) ? pathname.slice(base.length) : "";
    const segment = rest.replace(/^\//, "").split("/")[0] ?? "";

    // Routes that exist but are deliberately not in TRIP_NAV: both are header
    // links rather than tabs, so neither has a nav entry to read a label from.
    if (segment === "invite") return <>Invite</>;
    if (segment === "settings") return <>Settings</>;
    if (segment === "dates") return <>Dates</>;

    const item = TRIP_NAV.find((n) => n.segment === segment) ?? TRIP_NAV[0];
    return <>{item.label}</>;
}
