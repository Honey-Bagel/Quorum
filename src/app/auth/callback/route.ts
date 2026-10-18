/**
 * Auth callback.
 *
 * Both the magic link and the Discord OAuth redirect land here with a `code`
 * to exchange for a session. Supabase's client writes the session cookies onto
 * the response; the profile row is materialized later by `requireUser()`.
 */

import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabase } from "@/lib/supabase";

/** Only ever redirect within this app — never to an attacker-supplied host. */
function safeNext(raw: string | null) {
    if (!raw) return "/trips";
    if (!raw.startsWith("/") || raw.startsWith("//")) return "/trips";
    return raw;
}

export async function GET(request: NextRequest) {
    const { searchParams, origin } = request.nextUrl;
    const code = searchParams.get("code");
    const next = safeNext(searchParams.get("next"));

    // The provider reports its own failures here (denied consent, expired link).
    const providerError = searchParams.get("error_description") ?? searchParams.get("error");
    if (providerError) {
        return NextResponse.redirect(
            `${origin}/sign-in?error=${encodeURIComponent(providerError)}`,
        );
    }

    if (!code) {
        return NextResponse.redirect(
            `${origin}/sign-in?error=${encodeURIComponent("That sign-in link is no longer valid. Request a new one.")}`,
        );
    }

    const supabase = await createServerSupabase();
    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (error) {
        return NextResponse.redirect(
            `${origin}/sign-in?error=${encodeURIComponent(error.message)}`,
        );
    }

    return NextResponse.redirect(`${origin}${next}`);
}
