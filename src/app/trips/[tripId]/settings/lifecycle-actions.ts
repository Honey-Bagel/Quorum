"use server";

/**
 * Trip lifecycle: archive, unarchive, delete. Organizer only, through
 * `requireOrganizer` (invariant 5). Kept apart from `actions.ts` so the
 * settings file stays the size it is.
 */

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { trips } from "@/db/schema";
import { NotOrganizerError, requireOrganizer } from "@/lib/auth";
import { deleteTripRows } from "@/lib/trip-lifecycle";

export interface LifecycleState {
    error?: string;
    ok?: boolean;
}

async function organizerOrError(tripId: string) {
    try {
        return { ctx: await requireOrganizer(tripId) };
    } catch (err) {
        if (err instanceof NotOrganizerError) {
            return { error: "Only the trip organizer can do that." };
        }
        throw err;
    }
}

export async function setArchived(
    tripId: string,
    archived: boolean,
): Promise<LifecycleState> {
    const guard = await organizerOrError(tripId);
    if (guard.error) return { error: guard.error };

    await db
        .update(trips)
        .set({ archivedAt: archived ? new Date() : null })
        .where(eq(trips.id, tripId));

    revalidatePath("/trips");
    revalidatePath(`/trips/${tripId}`, "layout");

    if (archived) redirect("/trips?archived=1");
    return { ok: true };
}

export async function deleteTrip(
    tripId: string,
    _prev: LifecycleState,
    formData: FormData,
): Promise<LifecycleState> {
    const guard = await organizerOrError(tripId);
    if (guard.error) return { error: guard.error };

    const [trip] = await db.select({ name: trips.name }).from(trips).where(eq(trips.id, tripId));
    if (!trip) return { error: "That trip no longer exists." };

    const typed = String(formData.get("confirmName") ?? "").trim();
    if (typed !== trip.name) {
        return { error: "The name you typed does not match the trip's name." };
    }

    await db.transaction((tx) => deleteTripRows(tx, tripId));

    revalidatePath("/trips");
    redirect("/trips?deleted=1");
}
