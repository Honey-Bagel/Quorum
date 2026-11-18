/**
 * The database read behind the invite preview: one trip, two counts. No user
 * rows are touched, so nothing here can leak a name. Public by design, like the
 * invite code itself.
 */

import { cache } from "react";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { memberships } from "@/db/schema";
import { findTripByInviteCode } from "./trips";

export const getInvitePreview = cache(async (code: string) => {
    const trip = await findTripByInviteCode(code);
    if (!trip) return null;

    const states = await db
        .select({ state: memberships.commitmentState })
        .from(memberships)
        .where(eq(memberships.tripId, trip.id));

    return {
        name: trip.name,
        destination: trip.destination,
        startDate: trip.startDate,
        endDate: trip.endDate,
        memberCount: states.length,
        bookedCount: states.filter((s) => s.state === "committed").length,
    };
});
