"use server";

/**
 * Authentication actions.
 *
 * Supabase is the auth provider; these actions are the only place the app
 * starts or ends a session. Data access stays on Drizzle (invariant 7) — the
 * Supabase client here never touches a table.
 */

import { redirect } from "next/navigation";
import { createServerSupabase } from "@/lib/supabase";

/** Where the OAuth provider and the magic link come back to. */
function callbackUrl(next?: string) {
    const base = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
    const url = new URL("/auth/callback", base);
    if (next) url.searchParams.set("next", next);
    return url.toString();
}

export interface AuthFormState {
    error?: string;
    sent?: string;
}

/**
 * Email magic link. Supabase creates the auth user on first link, and
 * `requireUser()` materializes the profile row when they land.
 */
export async function signInWithEmail(
    _prev: AuthFormState,
    formData: FormData,
): Promise<AuthFormState> {
    const email = String(formData.get("email") ?? "").trim();
    const next = String(formData.get("next") ?? "") || undefined;

    if (!email || !email.includes("@")) {
        return { error: "Enter an email address." };
    }

    const supabase = await createServerSupabase();
    const { error } = await supabase.auth.signInWithOtp({
        email,
        options: { emailRedirectTo: callbackUrl(next) },
    });

    if (error) return { error: error.message };

    return { sent: email };
}

/**
 * Discord OAuth.
 *
 * Supabase holds the client ID and secret, so there is no env var here. When
 * the provider has not been configured in the Supabase dashboard yet, the
 * call fails with "provider is not enabled" — surface that as readable text
 * rather than an unhandled error, so the email path still works.
 */
export async function signInWithDiscord(
    _prev: AuthFormState,
    formData: FormData,
): Promise<AuthFormState> {
    const next = String(formData.get("next") ?? "") || undefined;

    const supabase = await createServerSupabase();
    const { data, error } = await supabase.auth.signInWithOAuth({
        provider: "discord",
        options: { redirectTo: callbackUrl(next) },
    });

    if (error || !data?.url) {
        const message = error?.message ?? "Could not start Discord sign-in.";
        return {
            error: /not enabled|provider/i.test(message)
                ? "Discord sign-in is not configured yet. Use the email link below."
                : message,
        };
    }

    // Outside the try/catch-free path above: redirect throws by design.
    redirect(data.url);
}

export async function signOut() {
    const supabase = await createServerSupabase();
    await supabase.auth.signOut();
    redirect("/sign-in");
}
