"use server";

/**
 * Change a trip's base currency — only while nothing has been recorded in it.
 *
 * Kept apart from `actions.ts` so the currency rule lives in one small file.
 * Organizer-gated, like every other trip-detail setting, via
 * `requireOrganizer` (which runs `requireMembership` first — invariant 5).
 *
 * The lock is re-checked here rather than trusted from the page: a member
 * could log an expense between the page rendering an unlocked select and the
 * organizer pressing Save, and the stored amount must not be reinterpreted
 * in a currency it was never entered in.
 */

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { trips } from "@/db/schema";
import { NotOrganizerError, requireOrganizer } from "@/lib/auth";
import { isSupportedCurrency } from "@/lib/currency-entry";
import { describeRecordedAmounts, recordedAmounts } from "@/lib/trip-currency";

export interface CurrencyFormState {
    error?: string;
    ok?: boolean;
}

export async function updateTripCurrency(
    tripId: string,
    _prev: CurrencyFormState,
    formData: FormData,
): Promise<CurrencyFormState> {
    try {
        await requireOrganizer(tripId);
    } catch (err) {
        if (err instanceof NotOrganizerError) {
            return { error: "Only the trip organizer can change the currency." };
        }
        throw err;
    }

    const currency = String(formData.get("currency") ?? "").trim().toUpperCase();
    if (!isSupportedCurrency(currency)) {
        return { error: "Pick a currency from the list." };
    }

    const recorded = await recordedAmounts(tripId);
    if (recorded.total > 0) {
        return {
            error: `The currency is locked: this trip already has ${describeRecordedAmounts(recorded)} recorded in its current currency.`,
        };
    }

    await db.update(trips).set({ currency }).where(eq(trips.id, tripId));

    // Every money screen on the trip renders in this currency.
    revalidatePath(`/trips/${tripId}`, "layout");

    return { ok: true };
}
