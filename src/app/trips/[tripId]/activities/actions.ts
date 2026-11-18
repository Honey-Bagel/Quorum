"use server";

/**
 * Activity writes — phase 3.
 *
 * Invariant 5: every action calls `requireMembership(tripId)` itself, and every
 * action that takes an activityId resolves it through `activityInTrip`, which
 * scopes the lookup by trip. A valid uuid from another trip must not be
 * writable here.
 *
 * Invariant 1: the estimated cost arrives as typed, in the trip's currency,
 * and becomes integer minor units exactly once, through `parseAmountToMinor`.
 *
 * Invariant 2: times arrive as a date and a time in the trip's destination
 * zone and become UTC instants through `fromZonedParts`. The form asks "7pm
 * Friday" and means 7pm where the trip is, exactly as the deadline does. An
 * end time earlier than the start runs past midnight: 10pm to 1am ends the
 * next day, the way anyone writing the times down would mean it.
 *
 * THE LINKED EXPENSE. A confirmed activity with a cost each becomes an
 * expense of cost × the people going (`syncActivityExpense`). Every action
 * here that changes one of those inputs re-syncs it in the same transaction
 * as the change itself.
 *
 * WHO MAY DO WHAT. Anyone on the trip may propose an activity and RSVP to any
 * activity. Editing and deleting are limited to the person who proposed it and
 * the organizer: an activity is somebody's suggestion, and letting any member
 * rewrite it would make "proposed by Maya" a claim the app cannot stand behind.
 * Confirming is the organizer's, because confirmed means the group has agreed.
 */

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { activities, activityRsvps, expenses } from "@/db/schema";
import { requireMembership } from "@/lib/auth";
import { notifyTrip } from "@/lib/notify";
import { activityInTrip, syncActivityExpense } from "@/lib/activities";
import { addCalendarDays, fromZonedParts, inZone } from "@/lib/format";
import { placeFieldsFromForm } from "@/lib/places/parse";
import { parseAmountToMinor } from "@/lib/money";
import { trips } from "@/db/schema";

export interface ActivityFormState {
    error?: string;
    fieldErrors?: Record<string, string>;
    values?: Record<string, string>;
    ok?: boolean;
    /** The window warning, when the saved activity falls outside it. */
    warning?: string;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^\d{2}:\d{2}$/;

const ActivitySchema = z
    .object({
        activityId: z.string().uuid().optional().or(z.literal("")),
        title: z.string().trim().min(1, "Give the activity a name.").max(160),
        status: z.enum(["proposed", "confirmed", "cancelled"]),
        date: z.string().regex(DATE, "Use the date picker.").optional().or(z.literal("")),
        startTime: z.string().regex(TIME, "Use the time picker.").optional().or(z.literal("")),
        endTime: z.string().regex(TIME, "Use the time picker.").optional().or(z.literal("")),
        // Free text; the PlacePicker's placeId/placeLat/placeLng are validated
        // separately by `placeFieldsFromForm` and are always optional.
        placeName: z.string().trim().max(200).optional().or(z.literal("")),
        cost: z.string().optional().or(z.literal("")),
    })
    .refine((v) => !v.startTime || Boolean(v.date), {
        message: "A time needs a date.",
        path: ["date"],
    })
    .refine((v) => !v.endTime || Boolean(v.startTime), {
        message: "An end time needs a start time.",
        path: ["startTime"],
    })
    // An earlier end time is not an error — it runs past midnight. Only the
    // same time is refused, because it is either zero minutes or a full day
    // and the form cannot tell which was meant.
    .refine((v) => !v.endTime || !v.startTime || v.endTime !== v.startTime, {
        message: "The end time is the same as the start time.",
        path: ["endTime"],
    });

/**
 * Create or update an activity.
 *
 * The window check is NOT enforced — an activity outside the everyone-here
 * window is a legitimate thing to propose (two people might want breakfast
 * before the third lands), and refusing it would be the app imposing a rule
 * rather than making a fact visible. That is PRODUCT.md principle 2, the same
 * reason the rebalance dial previews rather than prescribes. So the action
 * saves it and returns the warning for the screen to show.
 */
export async function saveActivity(
    tripId: string,
    _prev: ActivityFormState,
    formData: FormData,
): Promise<ActivityFormState> {
    const { user, membership } = await requireMembership(tripId);

    const raw = {
        activityId: String(formData.get("activityId") ?? ""),
        title: String(formData.get("title") ?? ""),
        status: String(formData.get("status") ?? "proposed"),
        date: String(formData.get("date") ?? ""),
        startTime: String(formData.get("startTime") ?? ""),
        endTime: String(formData.get("endTime") ?? ""),
        placeName: String(formData.get("placeName") ?? ""),
        placeId: String(formData.get("placeId") ?? ""),
        placeLat: String(formData.get("placeLat") ?? ""),
        placeLng: String(formData.get("placeLng") ?? ""),
        cost: String(formData.get("cost") ?? ""),
    };

    const parsed = ActivitySchema.safeParse(raw);
    if (!parsed.success) {
        const fieldErrors: Record<string, string> = {};
        for (const issue of parsed.error.issues) {
            const key = String(issue.path[0] ?? "form");
            fieldErrors[key] ??= issue.message;
        }
        return { fieldErrors, values: raw };
    }

    const v = parsed.data;

    const [trip] = await db
        .select({ zone: trips.destinationTimezone, currency: trips.currency })
        .from(trips)
        .where(eq(trips.id, tripId));

    // The estimate is in the trip's currency, in that currency's own minor
    // units (whole yen for a JPY trip), like every other amount on the trip.
    const cents = parseAmountToMinor(v.cost ?? "", trip?.currency ?? "USD");
    if (cents === "invalid") {
        return { fieldErrors: { cost: "Enter an amount like 40.00." }, values: raw };
    }

    if (!trip) return { error: "Trip not found.", values: raw };

    // Wall clock at the destination, stored UTC (invariant 2).
    let startsAtUtc: Date | null = null;
    let endsAtUtc: Date | null = null;

    if (v.date && v.startTime) {
        startsAtUtc = fromZonedParts(v.date, v.startTime, trip.zone);
        if (!startsAtUtc) {
            return { fieldErrors: { date: "That is not a real date and time." }, values: raw };
        }

        if (v.endTime) {
            // "HH:mm" compares correctly as a string. An end before the start
            // is on the next calendar day — a date step, not +24 hours, so a
            // DST change overnight cannot shift the wall-clock end.
            const endDate = v.endTime < v.startTime ? addCalendarDays(v.date, 1) : v.date;
            endsAtUtc = endDate ? fromZonedParts(endDate, v.endTime, trip.zone) : null;
            if (!endsAtUtc) {
                return { fieldErrors: { endTime: "That is not a real time." }, values: raw };
            }
        }
    } else if (v.date) {
        // A date with no time: noon at the destination, the same anchor an
        // expense's date uses. Noon is the hour furthest from both boundaries,
        // so no DST transition can push it onto the adjacent date.
        startsAtUtc = fromZonedParts(v.date, "12:00", trip.zone);
    }

    // Coordinates are optional enrichment of the typed place; dropped when the
    // place text is empty so a cleared field cannot leave a stray pin behind.
    const place = v.placeName
        ? placeFieldsFromForm(formData, { placeId: "placeId", lat: "placeLat", lng: "placeLng" })
        : { placeId: null, lat: null, lng: null };

    const values = {
        title: v.title,
        status: v.status,
        startsAtUtc,
        endsAtUtc,
        placeName: v.placeName || null,
        placeId: place.placeId,
        placeLat: place.lat,
        placeLng: place.lng,
        estimatedCostCents: cents,
    };

    if (v.activityId) {
        const existing = await activityInTrip(tripId, v.activityId);
        if (!existing) return { error: "That activity is not on this trip.", values: raw };

        // An activity is somebody's suggestion. Only they or the organizer may
        // rewrite it, or "proposed by Maya" stops meaning anything.
        if (existing.proposedBy !== user.id && membership.role !== "organizer") {
            return {
                error: "Only the person who proposed this, or the organizer, can change it.",
                values: raw,
            };
        }

        // Confirmed is the organizer's to give and to take away, on edit as on
        // create. The dialog does not offer it to anyone else, so their form
        // would otherwise post "proposed" and silently un-confirm — and since
        // confirming now creates an expense, that would delete money.
        const status =
            membership.role !== "organizer" &&
            (existing.status === "confirmed" || v.status === "confirmed")
                ? existing.status
                : v.status;

        const activityId = v.activityId;
        await db.transaction(async (tx) => {
            await tx
                .update(activities)
                .set({ ...values, status })
                .where(eq(activities.id, activityId));
            // A changed cost, title or date moves the linked expense with it.
            await syncActivityExpense(tx, tripId, activityId);
        });
    } else {
        // Confirming is the organizer's call: confirmed means the group agreed,
        // and a member confirming their own proposal would be asserting that.
        const status =
            v.status === "confirmed" && membership.role !== "organizer" ? "proposed" : v.status;

        await db.transaction(async (tx) => {
            const [created] = await tx
                .insert(activities)
                .values({
                    ...values,
                    status,
                    tripId,
                    proposedBy: user.id,
                })
                .returning({ id: activities.id });
            await syncActivityExpense(tx, tripId, created.id);
        });
    }

    revalidateActivityPaths(tripId);

    return { ok: true };
}

/**
 * Set the viewer's RSVP.
 *
 * Upserted on the unique (activityId, userId) index. Unlike `expense_shares`,
 * an explicit `not_going` row is meaningful and is stored: "Dev is not coming"
 * and "Dev has not answered" are different facts, and the card reports them
 * differently — the second is who the proposer still needs to chase.
 */
export async function setRsvp(
    tripId: string,
    _prev: ActivityFormState,
    formData: FormData,
): Promise<ActivityFormState> {
    const { user } = await requireMembership(tripId);

    const activityId = String(formData.get("activityId") ?? "");
    const state = String(formData.get("state") ?? "");

    const parsedState = z.enum(["going", "not_going", "undecided"]).safeParse(state);
    if (!parsedState.success) return { error: "That is not an RSVP." };

    const activity = await activityInTrip(tripId, activityId);
    if (!activity) return { error: "That activity is not on this trip." };

    await db.transaction(async (tx) => {
        await tx
            .insert(activityRsvps)
            .values({ activityId, userId: user.id, state: parsedState.data })
            .onConflictDoUpdate({
                target: [activityRsvps.activityId, activityRsvps.userId],
                set: { state: parsedState.data },
            });
        // On a confirmed activity with a cost, "I'm in" puts you on its
        // expense and "Out" takes you off.
        await syncActivityExpense(tx, tripId, activityId);
    });

    revalidateActivityPaths(tripId);
    return { ok: true };
}

/**
 * Delete an activity.
 *
 * Cascades its RSVPs. Limited to the proposer and the organizer, for the same
 * reason editing is. Requires a stated intent so an empty POST cannot remove
 * someone else's proposal.
 */
export async function deleteActivity(
    tripId: string,
    _prev: ActivityFormState,
    formData: FormData,
): Promise<ActivityFormState> {
    const { user, membership } = await requireMembership(tripId);

    if (String(formData.get("confirm") ?? "") !== "delete") {
        return { error: "Nothing to delete." };
    }

    const activityId = String(formData.get("activityId") ?? "");
    const activity = await activityInTrip(tripId, activityId);
    if (!activity) return { error: "That activity is not on this trip." };

    if (activity.proposedBy !== user.id && membership.role !== "organizer") {
        return { error: "Only the person who proposed this, or the organizer, can remove it." };
    }

    await db.transaction(async (tx) => {
        // The expense it was keeping in step goes with it. One already edited
        // by hand has no link any more, so it stays — it is a real record now.
        await tx
            .delete(expenses)
            .where(and(eq(expenses.tripId, tripId), eq(expenses.activityId, activityId)));
        await tx
            .delete(activities)
            .where(and(eq(activities.id, activityId), eq(activities.tripId, tripId)));
    });

    revalidateActivityPaths(tripId);

    return { ok: true };
}

/**
 * Confirm or un-confirm an activity. Organizer only.
 *
 * Separate from `saveActivity` because it is one click on a card rather than a
 * form submission, and because the permission differs: the proposer can edit
 * their own suggestion but cannot declare the group has agreed to it.
 */
export async function setActivityStatus(
    tripId: string,
    _prev: ActivityFormState,
    formData: FormData,
): Promise<ActivityFormState> {
    const { membership } = await requireMembership(tripId);

    if (membership.role !== "organizer") {
        return { error: "Only the organizer can confirm an activity." };
    }

    const activityId = String(formData.get("activityId") ?? "");
    const parsedStatus = z
        .enum(["proposed", "confirmed", "cancelled"])
        .safeParse(String(formData.get("status") ?? ""));

    if (!parsedStatus.success) return { error: "That is not a status." };

    const activity = await activityInTrip(tripId, activityId);
    if (!activity) return { error: "That activity is not on this trip." };

    await db.transaction(async (tx) => {
        await tx
            .update(activities)
            .set({ status: parsedStatus.data })
            .where(eq(activities.id, activityId));
        // Confirming adds the expense; un-confirming or cancelling removes it.
        await syncActivityExpense(tx, tripId, activityId);
    });

    // Only the moment it becomes confirmed, not a re-save of a confirmed one.
    if (parsedStatus.data === "confirmed" && activity.status !== "confirmed") {
        const [row] = await db
            .select({
                startsAtUtc: activities.startsAtUtc,
                zone: trips.destinationTimezone,
            })
            .from(activities)
            .innerJoin(trips, eq(trips.id, activities.tripId))
            .where(eq(activities.id, activityId));

        notifyTrip(tripId, {
            type: "activity_confirmed",
            title: activity.title,
            when: row?.startsAtUtc ? inZone(row.startsAtUtc, row.zone, "EEE d MMM, h:mmaaa") : null,
        });
    }

    revalidateActivityPaths(tripId);
    return { ok: true };
}

/** Every screen an activity write can change, now that it can move money. */
function revalidateActivityPaths(tripId: string) {
    revalidatePath(`/trips/${tripId}/activities`);
    revalidatePath(`/trips/${tripId}`);
    revalidatePath(`/trips/${tripId}/expenses`);
    revalidatePath(`/trips/${tripId}/balance`);
}
