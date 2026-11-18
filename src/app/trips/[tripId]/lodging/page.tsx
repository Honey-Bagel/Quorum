/**
 * Lodging — the week-3 milestone's cost half, built in week 4.
 *
 * The trip layout already ran `requireMembership`, and `listLodging` runs it
 * again rather than trusting that (invariant 5): a data function reachable
 * from anywhere cannot delegate its guard to its caller.
 */

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { trips } from "@/db/schema";
import { listLodging } from "@/lib/lodging";
import { loadLodgingPlaces } from "@/lib/places/map-data";
import { LodgingList, type LodgingView } from "@/components/LodgingList";

export const metadata = { title: "Lodging" };

export default async function LodgingPage({
    params,
}: {
    params: Promise<{ tripId: string }>;
}) {
    const { tripId } = await params;

    const [{ user, rows }, [trip], places] = await Promise.all([
        listLodging(tripId),
        db
            .select({
                startDate: trips.startDate,
                endDate: trips.endDate,
                currency: trips.currency,
            })
            .from(trips)
            .where(eq(trips.id, tripId)),
        loadLodgingPlaces(tripId),
    ]);

    const views: LodgingView[] = rows.map((r) => ({
        membershipId: r.membershipId,
        displayName: r.displayName,
        colorIndex: r.colorIndex,
        isViewer: r.userId === user.id,
        lodging: r.lodging
            ? {
                  id: r.lodging.id,
                  kind: r.lodging.kind,
                  costCents: r.lodging.costCents,
                  originalCostMinor: r.lodging.originalCostMinor ?? null,
                  originalCurrency: r.lodging.originalCurrency ?? null,
                  fxRate: r.lodging.fxRate ?? null,
                  nights: r.lodging.nights,
                  notes: r.lodging.notes,
                  ...places.byMembership[r.membershipId],
              }
            : null,
    }));

    return (
        <LodgingList
            tripId={tripId}
            rows={views}
            bias={places.destination}
            nightsHint={nightsBetween(trip?.startDate ?? null, trip?.endDate ?? null)}
            currency={trip?.currency ?? "USD"}
        />
    );
}

/**
 * Nights implied by the trip's calendar dates, offered as a placeholder.
 *
 * These are `date` columns, not instants — the 24th is the 24th wherever it is
 * read — so this counts calendar days in UTC and no zone enters it. A guess
 * for a placeholder, never a stored value.
 */
function nightsBetween(startDate: string | null, endDate: string | null): number | null {
    if (!startDate || !endDate) return null;

    const start = Date.parse(`${startDate}T00:00:00Z`);
    const end = Date.parse(`${endDate}T00:00:00Z`);
    if (Number.isNaN(start) || Number.isNaN(end)) return null;

    const nights = Math.round((end - start) / 86_400_000);
    return nights > 0 ? nights : null;
}
