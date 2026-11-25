/**
 * Trip shell — sidebar, top bar, and the phone tab bar.
 *
 * Invariant 5: `getTripContext` starts with `requireMembership`, so every page
 * nested under this layout is already behind the access check. A tripId from
 * the URL never reaches a query without it.
 */

import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { NotAMemberError, NotAuthenticatedError } from "@/lib/auth";
import { getNavCounts, getTripContext, listMyTrips } from "@/lib/trips";
import { Sidebar } from "@/components/Sidebar";
import { TopBar } from "@/components/TopBar";
import { MobileTabBar, SectionTabs } from "@/components/TripNav";
import { PageLabel } from "@/components/PageLabel";
import { CommandPalette } from "@/components/CommandPalette";

/**
 * "Journeys · Kumoricon 2026 · Quorum", so tabs and history tell trips and
 * sections apart. Overview takes the default. `getTripContext` is cached per
 * request, so this shares the layout's membership check rather than adding
 * one; a visitor without access gets the same title as a missing trip.
 */
export async function generateMetadata({
    params,
}: {
    params: Promise<{ tripId: string }>;
}): Promise<Metadata> {
    const { tripId } = await params;
    try {
        const { trip } = await getTripContext(tripId);
        return {
            title: {
                default: `${trip.name} · Quorum`,
                template: `%s · ${trip.name} · Quorum`,
            },
        };
    } catch {
        return { title: "Quorum" };
    }
}

export default async function TripLayout({
    children,
    params,
}: {
    children: React.ReactNode;
    params: Promise<{ tripId: string }>;
}) {
    const { tripId } = await params;

    // `redirect` and `notFound` work by throwing, so they are called after the
    // try block rather than inside its catch, where they would be swallowed.
    let ctx: Awaited<ReturnType<typeof getTripContext>> | null = null;
    let outcome: "ok" | "signed-out" | "no-access" = "ok";

    // Started alongside the context so the badges cost no extra round trip.
    // It runs the same cached membership check; a reader without access gets
    // null here and the not-found page below, never a count.
    const countsPromise = getNavCounts(tripId).catch(() => null);
    // The viewer's other trips, for "switch trip" in the command palette.
    // Their own memberships only, so it leaks nothing.
    const tripsPromise = listMyTrips().catch(() => []);

    try {
        ctx = await getTripContext(tripId);
    } catch (error) {
        if (error instanceof NotAuthenticatedError) outcome = "signed-out";
        else if (error instanceof NotAMemberError) outcome = "no-access";
        else throw error;
    }

    if (outcome === "signed-out") {
        redirect(`/sign-in?next=${encodeURIComponent(`/trips/${tripId}`)}`);
    }

    // "Not a member" and "no such trip" render identically on purpose:
    // telling them apart would leak which trips exist.
    if (outcome === "no-access" || !ctx) notFound();

    const { trip, members, membership, user } = ctx;
    const counts = (await countsPromise) ?? undefined;
    const otherTrips = (await tripsPromise)
        .filter((t) => t.id !== trip.id)
        .map((t) => ({ id: t.id, name: t.name }));
    const viewer = members.find((m) => m.userId === user.id) ?? {
        membershipId: membership.id,
        userId: user.id,
        displayName: user.displayName,
        email: user.email,
        avatarUrl: user.avatarUrl,
        role: membership.role,
        commitmentState: membership.commitmentState,
        colorIndex: membership.colorIndex,
    };

    return (
        <div className="q-shell q-app">
            <Sidebar
                tripId={trip.id}
                tripName={trip.name}
                members={members}
                viewer={viewer}
                counts={counts}
            />

            <div className="q-main">
                <TopBar
                    tripId={trip.id}
                    tripName={trip.name}
                    pageLabel={<PageLabel tripId={trip.id} />}
                    viewer={viewer}
                />

                <SectionTabs tripId={trip.id} counts={counts} />

                <main id="main" className="q-content">
                    {children}
                </main>
            </div>

            <MobileTabBar tripId={trip.id} />
            <CommandPalette tripId={trip.id} otherTrips={otherTrips} />
        </div>
    );
}
