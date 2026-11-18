/**
 * Invite people.
 *
 * Membership is required to see the code — the link is a capability, so it is
 * not something a non-member can read off a page.
 */

import { getTripContext } from "@/lib/trips";
import { inviteUrl } from "@/lib/invite";
import { InviteLink } from "@/components/InviteLink";
import { Avatar } from "@/components/Avatar";
import { InviteByEmail } from "@/components/InviteByEmail";

export const metadata = { title: "Invite people" };

export default async function InvitePage({
    params,
}: {
    params: Promise<{ tripId: string }>;
}) {
    const { tripId } = await params;
    const { trip, members } = await getTripContext(tripId);

    return (
        <div className="max-w-[640px]">
            <h1 className="q-page-title">Invite people</h1>
            <p className="q-caption mt-1.5 mb-6">
                Send this link to everyone coming. They sign in, and they are in the trip.
            </p>

            <section className="q-card p-5">
                <h2 className="q-card-title mb-3">Invite link</h2>
                <InviteLink url={inviteUrl(trip.inviteCode)} />
            </section>

            <section className="q-card p-5 mt-5">
                <h2 className="q-card-title mb-3">Invite by email</h2>
                <InviteByEmail tripId={tripId} />
            </section>

            <section className="q-card p-5 mt-5">
                <h2 className="q-card-title">
                    Already in{" "}
                    <span className="q-caption font-normal tabular">({members.length})</span>
                </h2>
                <ul className="flex flex-col gap-3 mt-4">
                    {members.map((m) => (
                        <li key={m.membershipId} className="flex items-center gap-3">
                            <Avatar
                                name={m.displayName}
                                colorIndex={m.colorIndex}
                                size="md"
                                decorative
                            />
                            <span className="min-w-0 flex-1">
                                <span className="block font-medium truncate">{m.displayName}</span>
                                <span className="q-caption truncate">{m.email}</span>
                            </span>
                            {m.role === "organizer" && (
                                <span className="q-tag q-tag-neutral shrink-0">Organizer</span>
                            )}
                        </li>
                    ))}
                </ul>
            </section>
        </div>
    );
}
