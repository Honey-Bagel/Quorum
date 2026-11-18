/**
 * What an invite link may say about a trip to someone who is not signed in:
 * the name, where, when, and counts. Never names, avatars or pledges. Pure.
 */

import { calendarDayLabel } from "./format";

export function inviteDates(start: string | null, end: string | null): string | null {
    if (!start) return null;
    const from = calendarDayLabel(start);
    if (!end || end === start) return from;
    return `${from} – ${calendarDayLabel(end)}`;
}

/** "6 in · 2 booked". Booked is omitted until someone has booked. */
export function inviteCounts(memberCount: number, bookedCount: number): string {
    const base = `${memberCount} in`;
    return bookedCount > 0 ? `${base} · ${bookedCount} booked` : base;
}

/** The link-preview description: "Portland · Thu 12 Nov – Sun 15 Nov · 6 in · 2 booked". */
export function inviteDescription(p: {
    destination: string;
    startDate: string | null;
    endDate: string | null;
    memberCount: number;
    bookedCount: number;
}): string {
    return [p.destination, inviteDates(p.startDate, p.endDate), inviteCounts(p.memberCount, p.bookedCount)]
        .filter(Boolean)
        .join(" · ");
}
