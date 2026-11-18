/**
 * Browser-only Supabase client.
 *
 * Separate from `supabase.ts` because that module imports `next/headers` for
 * the server client, which must never be bundled into a Client Component.
 * Auth and Broadcast only; data access stays server-side (invariant 7).
 */

import { createBrowserClient } from "@supabase/ssr";

export function createBrowserSupabase() {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) return null;
    return createBrowserClient(url, key);
}
