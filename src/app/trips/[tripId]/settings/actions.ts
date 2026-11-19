"use server";

/**
 * Trip settings writes — phase 2.
 *
 * Phase 1 produced a deadline countdown that resolves, but the deadline itself
 * was only settable at trip creation. This is the screen that makes it
 * editable, plus the operations the app had no way to perform at all: changing
 * the destination zone, regenerating a leaked invite code, removing a member,
 * and leaving a trip.
 *
 * Invariant 5: every action calls a guard on the tripId itself.
 *
 * ORGANIZER-GATED, VIA `requireOrganizer`. `src/lib/auth.ts` already had it
 * (written in week 2, previously unused), so the role check is one named
 * boundary rather than an inline `role !== "organizer"` repeated five times.
 * `leaveTrip` is the exception — any member may leave — and says so.
 *
 * Invariant 2: the deadline is a wall-clock moment at the destination. It
 * arrives as a date and a time in the trip's zone and becomes a UTC instant
 * through `fromZonedParts`, exactly as `createTrip` does. Changing the zone
 * re-anchors the stored deadline, which is the subtle part — see
 * `saveTripSettings`.
 */

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { memberships, trips } from "@/db/schema";
import {
    NotOrganizerError,
    requireMembership,
    requireOrganizer,
} from "@/lib/auth";
import { fromZonedParts, inZone } from "@/lib/format";
import { generateInviteCode } from "@/lib/invite";
import { deleteTripRows } from "@/lib/trip-lifecycle";
import { isValidTimezone } from "@/lib/timezones";
import { placeFieldsFromForm } from "@/lib/places/parse";

export interface SettingsFormState {
    error?: string;
    fieldErrors?: Record<string, string>;
    values?: Record<string, string>;
    ok?: boolean;
    /** Set when the write changed the stored deadline's wall-clock reading. */
    notice?: string;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

const SettingsSchema = z
    .object({
        name: z.string().trim().min(1, "Give the trip a name.").max(120),
        destination: z.string().trim().min(1, "Where is everyone going?").max(160),
        destinationTimezone: z
            .string()
            .refine(isValidTimezone, "Pick a timezone for the destination."),
        startDate: z.string().regex(DATE, "Use the date picker.").optional().or(z.literal("")),
        endDate: z.string().regex(DATE, "Use the date picker.").optional().or(z.literal("")),
        deadlineDate: z.string().regex(DATE, "Use the date picker.").optional().or(z.literal("")),
        deadlineTime: z.string().optional().or(z.literal("")),
    })
    .refine((v) => !v.startDate || !v.endDate || v.startDate <= v.endDate, {
        message: "The end date is before the start date.",
        path: ["endDate"],
    });

/**
 * Edit the trip's details.
 *
 * THE ZONE CHANGE IS THE INTERESTING CASE. `decisionDeadline` is stored as a
 * UTC instant, and the form shows it as a wall-clock time in the trip's zone.
 * If the organizer changes the zone and leaves the deadline fields alone, the
 * form posts back the wall-clock reading they were *shown* — so re-anchoring
 * it in the new zone keeps "decide by 5pm" meaning 5pm where the trip is,
 * which is what the field means. The instant stored therefore moves, and the
 * action says so in `notice` rather than letting the countdown jump silently.
 */
export async function saveTripSettings(
    tripId: string,
    _prev: SettingsFormState,
    formData: FormData,
): Promise<SettingsFormState> {
    try {
        await requireOrganizer(tripId);
    } catch (err) {
        if (err instanceof NotOrganizerError) {
            return { error: "Only the trip organizer can change these settings." };
        }
        throw err;
    }

    const raw = {
        name: String(formData.get("name") ?? ""),
        destination: String(formData.get("destination") ?? ""),
        destinationTimezone: String(formData.get("destinationTimezone") ?? ""),
        startDate: String(formData.get("startDate") ?? ""),
        endDate: String(formData.get("endDate") ?? ""),
        deadlineDate: String(formData.get("deadlineDate") ?? ""),
        deadlineTime: String(formData.get("deadlineTime") ?? ""),
        destinationPlaceId: String(formData.get("destinationPlaceId") ?? ""),
        destinationLat: String(formData.get("destinationLat") ?? ""),
        destinationLng: String(formData.get("destinationLng") ?? ""),
    };

    const parsed = SettingsSchema.safeParse(raw);
    if (!parsed.success) {
        const fieldErrors: Record<string, string> = {};
        for (const issue of parsed.error.issues) {
            const key = String(issue.path[0] ?? "form");
            fieldErrors[key] ??= issue.message;
        }
        return { fieldErrors, values: raw };
    }

    const v = parsed.data;
    const place = placeFieldsFromForm(formData, {
        placeId: "destinationPlaceId",
        lat: "destinationLat",
        lng: "destinationLng",
    });

    const [before] = await db
        .select({
            destinationTimezone: trips.destinationTimezone,
            decisionDeadline: trips.decisionDeadline,
        })
        .from(trips)
        .where(eq(trips.id, tripId));

    if (!before) return { error: "Trip not found.", values: raw };

    let decisionDeadline: Date | null = null;
    if (v.deadlineDate) {
        decisionDeadline = fromZonedParts(
            v.deadlineDate,
            v.deadlineTime || "23:59",
            v.destinationTimezone,
        );
        if (!decisionDeadline) {
            return {
                fieldErrors: { deadlineDate: "That is not a real date and time." },
                values: raw,
            };
        }
    }

    await db
        .update(trips)
        .set({
            name: v.name,
            destination: v.destination,
            destinationTimezone: v.destinationTimezone,
            destinationPlaceId: place.placeId,
            destinationLat: place.lat,
            destinationLng: place.lng,
            startDate: v.startDate || null,
            endDate: v.endDate || null,
            decisionDeadline,
        })
        .where(eq(trips.id, tripId));

    // Say so when the zone change moved the deadline's underlying instant.
    // Every arrival and departure is rendered on this axis too, so a zone
    // change is never a cosmetic edit.
    let notice: string | undefined;
    const zoneChanged = before.destinationTimezone !== v.destinationTimezone;

    if (zoneChanged) {
        notice =
            decisionDeadline && before.decisionDeadline
                ? `Timezone changed. The deadline is now ${inZone(
                      decisionDeadline,
                      v.destinationTimezone,
                      "EEE d MMM, h:mmaaa",
                  )} in ${v.destinationTimezone}, and every journey time is shown on the new axis.`
                : `Timezone changed. Every journey time is now shown in ${v.destinationTimezone}.`;
    }

    // The zone and the deadline reach every screen, not just this one.
    revalidatePath(`/trips/${tripId}`, "layout");

    return { ok: true, values: raw, notice };
}

/**
 * Issue a new invite code, invalidating the old link.
 *
 * The code is the entire security of an invite URL (see `src/lib/invite.ts`),
 * so a link pasted into the wrong channel can only be revoked by replacing it.
 * Requires a stated intent, like `resetWeights`: an empty POST should not
 * silently break a link the organizer has already shared.
 */
export async function regenerateInviteCode(
    tripId: string,
    _prev: SettingsFormState,
    formData: FormData,
): Promise<SettingsFormState> {
    try {
        await requireOrganizer(tripId);
    } catch (err) {
        if (err instanceof NotOrganizerError) {
            return { error: "Only the trip organizer can regenerate the invite link." };
        }
        throw err;
    }

    if (String(formData.get("confirm") ?? "") !== "regenerate") {
        return { error: "Nothing to regenerate." };
    }

    // Retried on the unique-index collision rather than assumed unique, the
    // same way `insertTripWithOrganizer` does it.
    for (let attempt = 0; attempt < 5; attempt++) {
        const code = generateInviteCode();
        try {
            await db.update(trips).set({ inviteCode: code }).where(eq(trips.id, tripId));
            revalidatePath(`/trips/${tripId}/settings`);
            revalidatePath(`/trips/${tripId}/invite`);
            return { ok: true, notice: "The old invite link no longer works." };
        } catch {
            // Unique collision on `invite_code`. Try another.
        }
    }

    return { error: "Could not generate a new code. Try again." };
}

/**
 * Remove a member from the trip.
 *
 * WHAT THIS DOES AND DOES NOT DO, because the screen states it before the
 * click (see `removalImpact` in `src/lib/settings.ts`): the membership cascade
 * takes their segments, lodging, pledge and RSVPs, which changes the overlap
 * window and can un-meet quorum. It does NOT touch `expense_shares`, whose
 * `userId` references `users` rather than `memberships` — so their share rows
 * survive, and the remaining members' shares do not silently grow to absorb
 * the gap. Removing someone should not re-divide an expense they were part of.
 *
 * The organizer cannot remove themselves. A trip with no organizer is a trip
 * nobody can administer, and `leaveTrip` handles the case where the organizer
 * genuinely wants out by requiring them to hand the role over first.
 */
export async function removeMember(
    tripId: string,
    _prev: SettingsFormState,
    formData: FormData,
): Promise<SettingsFormState> {
    let actor;
    try {
        actor = await requireOrganizer(tripId);
    } catch (err) {
        if (err instanceof NotOrganizerError) {
            return { error: "Only the trip organizer can remove members." };
        }
        throw err;
    }

    const membershipId = String(formData.get("membershipId") ?? "");
    if (!membershipId) return { error: "Pick who to remove." };

    // Confirmed against the database rather than inferred from the id we were
    // handed: a valid uuid from another trip must not remove anyone here.
    const [target] = await db
        .select({ id: memberships.id, role: memberships.role })
        .from(memberships)
        .where(and(eq(memberships.id, membershipId), eq(memberships.tripId, tripId)));

    if (!target) return { error: "That person is not on this trip." };

    if (target.id === actor.membership.id) {
        return {
            error: "You cannot remove yourself. Hand the organizer role over first, then leave.",
        };
    }

    if (target.role === "organizer") {
        return { error: "An organizer cannot be removed." };
    }

    // The calendar feed token is a per-trip capability every member can see,
    // so it is revoked with the membership: otherwise a removed member's
    // calendar keeps polling the trip. Members re-enable it from settings.
    await db.transaction(async (tx) => {
        await tx.delete(memberships).where(eq(memberships.id, membershipId));
        await tx.update(trips).set({ calendarToken: null }).where(eq(trips.id, tripId));
    });

    revalidatePath(`/trips/${tripId}`, "layout");
    return {
        ok: true,
        notice:
            "Member removed. Their expense shares were left in place, and the calendar subscription link was reset.",
    };
}

/**
 * Hand the organizer role to another member.
 *
 * Needed because `removeMember` and `leaveTrip` both refuse to leave a trip
 * without an organizer, and without this there would be no way out of that.
 * Both rows change in one transaction: two organizers or none are each a state
 * no screen is written for.
 */
export async function transferOrganizer(
    tripId: string,
    _prev: SettingsFormState,
    formData: FormData,
): Promise<SettingsFormState> {
    let actor;
    try {
        actor = await requireOrganizer(tripId);
    } catch (err) {
        if (err instanceof NotOrganizerError) {
            return { error: "Only the current organizer can hand the role over." };
        }
        throw err;
    }

    const membershipId = String(formData.get("membershipId") ?? "");
    if (!membershipId) return { error: "Pick who takes over." };

    const [target] = await db
        .select({ id: memberships.id })
        .from(memberships)
        .where(and(eq(memberships.id, membershipId), eq(memberships.tripId, tripId)));

    if (!target) return { error: "That person is not on this trip." };
    if (target.id === actor.membership.id) {
        return { error: "You are already the organizer." };
    }

    await db.transaction(async (tx) => {
        await tx
            .update(memberships)
            .set({ role: "organizer" })
            .where(eq(memberships.id, target.id));

        await tx
            .update(memberships)
            .set({ role: "member" })
            .where(eq(memberships.id, actor.membership.id));
    });

    revalidatePath(`/trips/${tripId}`, "layout");
    return { ok: true, notice: "Organizer role handed over. You are now a member." };
}

/**
 * Leave the trip.
 *
 * The one action here that is NOT organizer-gated — any member may leave, and
 * requiring the organizer's permission to stop going on a trip would be
 * absurd. It uses `requireMembership` accordingly.
 *
 * An organizer must hand the role over first, for the same reason
 * `removeMember` refuses to remove one: the trip would be left with nobody who
 * can administer it. A sole member leaving is allowed, because the trip then
 * has no one left to care and the rows cascade.
 */
export async function leaveTrip(
    tripId: string,
    _prev: SettingsFormState,
    formData: FormData,
): Promise<SettingsFormState> {
    const { membership } = await requireMembership(tripId);

    if (String(formData.get("confirm") ?? "") !== "leave") {
        return { error: "Nothing to confirm." };
    }

    if (membership.role === "organizer") {
        const [other] = await db
            .select({ id: memberships.id })
            .from(memberships)
            .where(and(eq(memberships.tripId, tripId), ne(memberships.id, membership.id)));

        if (other) {
            return {
                error: "Hand the organizer role to someone else before leaving.",
            };
        }
        // Sole member: nothing to hand over, so leaving is allowed and the
        // trip's rows go with the membership.
    }

    // The last member leaving deletes the trip rather than orphaning it.
    const [remaining] = await db
        .select({ id: memberships.id })
        .from(memberships)
        .where(and(eq(memberships.tripId, tripId), ne(memberships.id, membership.id)));

    if (remaining) {
        // Revoke the shared calendar feed token too (see `removeMember`).
        await db.transaction(async (tx) => {
            await tx.delete(memberships).where(eq(memberships.id, membership.id));
            await tx.update(trips).set({ calendarToken: null }).where(eq(trips.id, tripId));
        });
    } else {
        await db.transaction((tx) => deleteTripRows(tx, tripId));
    }

    // `redirect` throws, so it is outside any try block and is the last thing
    // this action does.
    redirect("/trips?left=1");
}
