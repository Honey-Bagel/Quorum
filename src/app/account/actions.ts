"use server";

/**
 * Account writes: profile, payment handles, notification preferences, and
 * deletion. Each acts on the signed-in user only; the id comes from the
 * session, never the form.
 */

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { deleteAccountRows, deleteAuthUser } from "@/lib/account";
import { parsePaypalHandle, parseVenmoHandle } from "@/lib/handles";
import { isValidTimezone } from "@/lib/timezones";
import { createServerSupabase } from "@/lib/supabase";
import { DELETE_PHRASE } from "@/lib/account-constants";

export interface AccountFormState {
    error?: string;
    fieldErrors?: Record<string, string>;
    values?: Record<string, string>;
    ok?: boolean;
}

export async function saveProfile(
    _prev: AccountFormState,
    formData: FormData,
): Promise<AccountFormState> {
    const user = await requireUser();

    const raw = {
        displayName: String(formData.get("displayName") ?? "").trim(),
        homeTimezone: String(formData.get("homeTimezone") ?? ""),
        venmoHandle: String(formData.get("venmoHandle") ?? ""),
        paypalHandle: String(formData.get("paypalHandle") ?? ""),
    };

    const fieldErrors: Record<string, string> = {};
    if (!raw.displayName) fieldErrors.displayName = "Enter the name your group knows you by.";
    else if (raw.displayName.length > 80) fieldErrors.displayName = "Keep it under 80 characters.";
    if (!isValidTimezone(raw.homeTimezone)) fieldErrors.homeTimezone = "Pick a timezone.";

    const venmo = parseVenmoHandle(raw.venmoHandle);
    if (!venmo.ok) fieldErrors.venmoHandle = venmo.error;
    const paypal = parsePaypalHandle(raw.paypalHandle);
    if (!paypal.ok) fieldErrors.paypalHandle = paypal.error;

    if (Object.keys(fieldErrors).length > 0 || !venmo.ok || !paypal.ok) {
        return { fieldErrors, values: raw };
    }

    await db
        .update(users)
        .set({
            displayName: raw.displayName,
            homeTimezone: raw.homeTimezone,
            venmoHandle: venmo.value,
            paypalHandle: paypal.value,
        })
        .where(eq(users.id, user.id));

    revalidatePath("/", "layout");
    return { ok: true };
}

export async function saveNotifications(
    _prev: AccountFormState,
    formData: FormData,
): Promise<AccountFormState> {
    const user = await requireUser();

    await db
        .update(users)
        .set({
            notifyMentions: formData.get("notifyMentions") === "on",
            notifyExpenses: formData.get("notifyExpenses") === "on",
            notifyTripUpdates: formData.get("notifyTripUpdates") === "on",
        })
        .where(eq(users.id, user.id));

    revalidatePath("/account");
    return { ok: true };
}

export async function deleteAccount(
    _prev: AccountFormState,
    formData: FormData,
): Promise<AccountFormState> {
    const user = await requireUser();

    const typed = String(formData.get("confirm") ?? "").trim().toLowerCase();
    if (typed !== DELETE_PHRASE) {
        return { error: `Type "${DELETE_PHRASE}" to confirm.` };
    }

    await deleteAccountRows(user.id);
    const authResult = await deleteAuthUser(user.id);

    try {
        const supabase = await createServerSupabase();
        await supabase.auth.signOut();
    } catch {
        // The session may already be gone with the auth user.
    }

    // `redirect` throws; it is the last thing this action does.
    redirect(`/?account-deleted=${authResult === "deleted" ? "1" : "pending"}`);
}
