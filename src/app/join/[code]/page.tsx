/**
 * Invite landing page.
 *
 * The invite code is the capability that grants entry, so this page is
 * reachable without a session — but joining still requires one, and the code
 * is re-checked server-side inside the action (invariant 5).
 */

import Link from "next/link";
import { redirect } from "next/navigation";
import { CalendarDays, MapPin } from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import { calendarDayLabel } from "@/lib/format";
import { existingMembership, findTripByInviteCode, listMembers } from "@/lib/trips";
import { Avatar } from "@/components/Avatar";
import { JoinForm } from "./JoinForm";

export const metadata = { title: "Join a trip · Quorum" };

export default async function JoinPage({ params }: { params: Promise<{ code: string }> }) {
    const { code } = await params;
    const trip = await findTripByInviteCode(code);

    if (!trip) {
        return (
            <div className="q-card p-7 text-center">
                <h1 className="text-[20px] font-semibold">That invite is not valid</h1>
                <p className="q-caption mt-2 mb-5">
                    The link may have been mistyped, or the trip may have been deleted. Ask
                    whoever invited you for a fresh link.
                </p>
                <Link href="/trips" className="q-btn q-btn-secondary">
                    Go to your trips
                </Link>
            </div>
        );
    }

    const authUser = await getSessionUser();

    // Signing in has to come back here, or the invite is lost on the way.
    if (!authUser) redirect(`/sign-in?next=${encodeURIComponent(`/join/${code}`)}`);

    // Already in: just go, rather than offering to join twice.
    if (await existingMembership(trip.id, authUser.id)) redirect(`/trips/${trip.id}`);

    const members = await listMembers(trip.id);

    return (
        <div className="q-card p-7">
            <p className="q-caption">You have been invited to</p>
            <h1 className="text-[22px] font-semibold tracking-[-0.01em] mt-1">{trip.name}</h1>

            <p className="q-caption mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="inline-flex items-center gap-1.5">
                    <MapPin size={15} strokeWidth={1.75} aria-hidden="true" />
                    {trip.destination}
                </span>
                {trip.startDate && (
                    <span className="inline-flex items-center gap-1.5 tabular">
                        <CalendarDays size={15} strokeWidth={1.75} aria-hidden="true" />
                        {calendarDayLabel(trip.startDate)}
                        {trip.endDate && trip.endDate !== trip.startDate
                            ? ` — ${calendarDayLabel(trip.endDate)}`
                            : ""}
                    </span>
                )}
            </p>

            {members.length > 0 && (
                <div className="mt-5">
                    <p className="q-caption mb-2">
                        {members.length} {members.length === 1 ? "person is" : "people are"} already in
                    </p>
                    <ul className="flex flex-wrap gap-1.5" aria-label="Current members">
                        {members.map((m) => (
                            <li key={m.membershipId}>
                                <Avatar name={m.displayName} colorIndex={m.colorIndex} size="md" />
                            </li>
                        ))}
                    </ul>
                </div>
            )}

            <div className="mt-6">
                <JoinForm code={code} tripName={trip.name} />
            </div>
        </div>
    );
}
