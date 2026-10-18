/**
 * Refreshes the Supabase session cookie on every request.
 *
 * Next 16 calls this the proxy convention; it was "middleware" before.
 *
 * Server Components cannot write cookies, so without this an expired access
 * token would never be refreshed and users would be silently logged out.
 * This does not authorize anything — that is `src/lib/auth.ts`.
 */

import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export default async function proxy(request: NextRequest) {
    let response = NextResponse.next({ request });

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    // Before Supabase is configured there is no session to refresh. Pass the
    // request through so the app still runs locally on a fresh clone; pages
    // that actually need a user get their error from `requireUser()` instead,
    // where it can be reported properly.
    if (!url || !anonKey) return response;

    const supabase = createServerClient(url, anonKey, {
        cookies: {
            getAll() {
                return request.cookies.getAll();
            },
            setAll(cookiesToSet) {
                for (const { name, value } of cookiesToSet) {
                    request.cookies.set(name, value);
                }
                response = NextResponse.next({ request });
                for (const { name, value, options } of cookiesToSet) {
                    response.cookies.set(name, value, options);
                }
            },
        },
    });

    // Touching getUser() is what triggers the refresh. Do not remove.
    await supabase.auth.getUser();

    return response;
}

export const config = {
    matcher: [
        /*
         * Everything except static assets and image optimization files.
         */
        "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
    ],
};
