/**
 * Supabase clients for the App Router.
 *
 * Auth only — data access goes through Drizzle (`src/db`). Keeping that split
 * strict is what lets the solvers query with real SQL joins.
 */

import { createBrowserClient, createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

/** Client Components. Safe to expose: the anon key is public by design. */
export function createClient() {
    return createBrowserClient(url, anonKey);
}

/** Server Components, Route Handlers, and Server Actions. */
export async function createServerSupabase() {
    const cookieStore = await cookies();

    return createServerClient(url, anonKey, {
        cookies: {
            getAll() {
                return cookieStore.getAll();
            },
            setAll(cookiesToSet) {
                try {
                    for (const { name, value, options } of cookiesToSet) {
                        cookieStore.set(name, value, options);
                    }
                } catch {
                    // Called from a Server Component, where cookies are
                    // read-only. Session refresh happens in middleware, so
                    // this is safe to swallow.
                }
            },
        },
    });
}
