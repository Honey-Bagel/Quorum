/**
 * Invite landing page.
 *
 * The invite code is the capability that grants entry, so this page is
 * reachable without a session — but joining still requires one, and the code
 * is re-checked server-side inside the action (invariant 5).
 *
 * For most members this is the first Quorum page they ever see, so a
 * signed-out visitor gets the trip before the sign-in form: its name, where and
 * when, and how many people are in, booked and pledged. Counts only — names and
 * avatars stay behind sign-in, where they always were. Pledges are a count
 * everywhere in the product (design doc § 4), never a list of who.
 */

import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CalendarDays, CircleAlert, LogIn, MapPin } from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import { calendarDayLabel } from "@/lib/format";
import { existingMembership, findTripByInviteCode, listMembers } from "@/lib/trips";
import { Avatar } from "@/components/Avatar";
import { Wordmark } from "@/components/BrandMark";
import { getInvitePreview } from "@/lib/invite-preview-data";
import { inviteDescription } from "@/lib/invite-preview";
import { JoinForm } from "./JoinForm";

/**
 * What the invite link unfurls to. Counts only: names and avatars stay behind
 * sign-in. The image comes from the sibling `opengraph-image.tsx`.
 */
export async function generateMetadata({
    params,
}: {
    params: Promise<{ code: string }>;
}): Promise<Metadata> {
    const { code } = await params;
    const preview = await getInvitePreview(code).catch(() => null);
    if (!preview) return { title: "Join a trip · Quorum" };

    const title = `Join ${preview.name} on Quorum`;
    const description = inviteDescription(preview);
    return {
        title,
        description,
        openGraph: { title, description, type: "website" },
        twitter: { card: "summary_large_image", title, description },
    };
}

export default async function JoinPage({ params }: { params: Promise<{ code: string }> }) {
    const { code } = await params;
    const trip = await findTripByInviteCode(code);

    if (!trip) {
        return (
            <div>
                <Link href="/" className="inline-flex mb-6 rounded-md" aria-label="Quorum home">
                    <Wordmark />
                </Link>
                <div className="q-card p-7 text-center">
                    <span className="mx-auto grid place-items-center w-11 h-11 rounded-full bg-[var(--warning-tint)] text-[var(--warning)]">
                        <CircleAlert size={22} strokeWidth={1.75} aria-hidden="true" />
                    </span>
                    <h1 className="text-[20px] font-semibold mt-4">That invite link doesn&apos;t work</h1>
                    <p className="q-caption mt-2 mb-6 max-w-[34ch] mx-auto">
                        It may have been mistyped, or the trip may have been deleted. Ask whoever
                        invited you for a fresh link.
                    </p>
                    <Link href="/" className="q-btn q-btn-secondary">
                        What is Quorum?
                    </Link>
                </div>
            </div>
        );
    }

    const authUser = await getSessionUser();

    // Already in: just go, rather than offering to join twice.
    if (authUser && (await existingMembership(trip.id, authUser.id))) redirect(`/trips/${trip.id}`);

    const members = await listMembers(trip.id);
    const booked = members.filter((m) => m.commitmentState === "committed").length;
    const pledged = members.filter((m) => m.commitmentState === "pledged").length;

    const where = (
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
    );

    const counts = (
        <dl className="mt-6 grid grid-cols-3 rounded-lg border border-[var(--border)] divide-x divide-[var(--border)]">
            <Count label={members.length === 1 ? "member" : "members"} value={members.length} />
            <Count label="booked" value={booked} />
            <Count label="pledged" value={pledged} />
        </dl>
    );

    if (!authUser) {
        const next = `/join/${code}`;
        return (
            <div>
                <Link href="/" className="inline-flex mb-6 rounded-md" aria-label="Quorum home">
                    <Wordmark />
                </Link>
                <div className="q-card p-7">
                    {/* The invitation is the heading itself, not a label above it. */}
                    <h1 className="text-[26px] leading-tight font-semibold tracking-[-0.02em]">
                        Join {trip.name}
                    </h1>
                    {where}
                    {counts}

                    <Link
                        href={`/sign-in?next=${encodeURIComponent(next)}`}
                        className="q-btn q-btn-primary w-full mt-6"
                    >
                        <LogIn size={18} strokeWidth={1.75} aria-hidden="true" />
                        Sign in to join
                    </Link>
                    <p className="q-caption mt-3 text-center">
                        New here? Signing in creates your account.
                    </p>
                </div>
                <p className="q-caption mt-5 text-center">
                    Quorum works out when your whole group is actually together, and what
                    the trip really costs each person.{" "}
                    <Link href="/" className="underline underline-offset-4 hover:text-[var(--text)]">
                        See how
                    </Link>
                </p>
            </div>
        );
    }

    return (
        <div className="q-card p-7">
            <h1 className="text-[22px] font-semibold tracking-[-0.01em]">Join {trip.name}</h1>
            {where}
            {counts}

            {members.length > 0 && (
                <ul className="flex flex-wrap gap-1.5 mt-5" aria-label="Current members">
                    {members.map((m) => (
                        <li key={m.membershipId}>
                            <Avatar name={m.displayName} colorIndex={m.colorIndex} size="md" />
                        </li>
                    ))}
                </ul>
            )}

            <div className="mt-6">
                <JoinForm code={code} tripName={trip.name} />
            </div>
        </div>
    );
}

function Count({ label, value }: { label: string; value: number }) {
    return (
        // dt must precede dd in the markup; the column is reversed so the
        // figure reads first.
        <div className="px-3 py-3 text-center flex flex-col-reverse">
            <dt className="q-caption">{label}</dt>
            <dd className="text-[22px] font-bold tabular leading-tight">{value}</dd>
        </div>
    );
}
