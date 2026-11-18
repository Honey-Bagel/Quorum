/**
 * Trip settings — phase 2.
 *
 * No approved comp: the mockups draw seven screens and this is not one of
 * them. So it is built from the design system's existing parts — `q-card`,
 * `q-input`, `q-label`, the same field chrome as `/trips/new` — rather than
 * inventing a visual language for one screen.
 *
 * It is reachable from the top bar, deliberately not from `TRIP_NAV`: seven
 * tabs is already the comp's full width on a phone, and PLAN.md says settings
 * is a header link rather than an eighth tab.
 *
 * Invariant 5: the layout ran `requireMembership`, and this page's reads run
 * their own guards rather than trusting that.
 *
 * Invariant 2: the deadline is rendered as a wall-clock reading in the trip's
 * destination zone, converted here, server-side. The form posts it back in the
 * same terms.
 */

import { notFound } from "next/navigation";
import { getTripContext } from "@/lib/trips";
import { removalImpacts } from "@/lib/settings";
import { inZone } from "@/lib/format";
import { timezoneOptions } from "@/lib/timezones";
import { inviteUrl } from "@/lib/invite";
import { SettingsScreen } from "@/components/SettingsScreen";
import { TripCurrencySection } from "@/components/TripCurrencySection";
import { describeRecordedAmounts, recordedAmounts } from "@/lib/trip-currency";

export const metadata = { title: "Trip settings" };

export default async function TripSettingsPage({
    params,
}: {
    params: Promise<{ tripId: string }>;
}) {
    const { tripId } = await params;

    const { trip, members, user, membership } = await getTripContext(tripId);
    if (!trip) notFound();

    const viewerIsOrganizer = membership.role === "organizer";
    const zone = trip.destinationTimezone;

    // Only the organizer can act on the roster, so only the organizer needs
    // the consequence figures. Skipping them for a member is one fewer query
    // per row on a screen that cannot use them.
    const impacts = viewerIsOrganizer
        ? await removalImpacts(
              tripId,
              members.map((m) => m.membershipId),
          )
        : {};

    const recorded = await recordedAmounts(tripId);

    return (
        <SettingsScreen
            tripId={trip.id}
            viewerIsOrganizer={viewerIsOrganizer}
            viewerMembershipId={membership.id}
            trip={{
                name: trip.name,
                destination: trip.destination,
                destinationTimezone: zone,
                startDate: trip.startDate ?? "",
                endDate: trip.endDate ?? "",
                // Split into the two inputs the form shows, both read in the
                // trip's zone — "decide by 5pm" means 5pm there.
                deadlineDate: trip.decisionDeadline
                    ? inZone(trip.decisionDeadline, zone, "yyyy-MM-dd")
                    : "",
                deadlineTime: trip.decisionDeadline
                    ? inZone(trip.decisionDeadline, zone, "HH:mm")
                    : "",
                inviteCode: trip.inviteCode,
            }}
            inviteLink={inviteUrl(trip.inviteCode)}
            timezones={timezoneOptions()}
            members={members.map((m) => ({
                membershipId: m.membershipId,
                displayName: m.displayName,
                colorIndex: m.colorIndex,
                role: m.role,
                isViewer: m.userId === user.id,
                impact: impacts[m.membershipId] ?? null,
                currency: trip.currency,
            }))}
            currencySection={
                <TripCurrencySection
                    tripId={trip.id}
                    currency={trip.currency}
                    canEdit={viewerIsOrganizer}
                    lockedBy={recorded.total > 0 ? describeRecordedAmounts(recorded) : null}
                />
            }
        />
    );
}
