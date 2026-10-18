/**
 * Database client.
 *
 * Drizzle over postgres.js, pointed at the Supabase connection string.
 *
 * Supabase is used here as managed Postgres plus auth — not as a data API.
 * All queries run server-side after an explicit membership check (see
 * `src/lib/auth.ts`), which is why the burden and overlap queries can be
 * plain SQL joins instead of PostgREST filter chains. RLS is enabled in the
 * database as defence in depth, never as the only thing standing between a
 * user and another group's trip.
 */

import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

/**
 * Next dev-mode hot reload re-evaluates modules, which would otherwise open a
 * new pool on every edit until Postgres refuses connections. Cache on
 * globalThis so we keep exactly one.
 */
const globalForDb = globalThis as unknown as {
    quorumClient?: ReturnType<typeof postgres>;
};

function connect() {
    const connectionString = process.env.DATABASE_URL;

    // Thrown on first query, not on import. Importing this module must stay
    // side-effect-free so a fresh clone can run `next dev` and see the UI
    // before Supabase credentials exist.
    if (!connectionString) {
        throw new Error(
            "DATABASE_URL is not set. Copy .env.example to .env.local and fill in the Supabase connection string.",
        );
    }

    const client =
        globalForDb.quorumClient ??
        postgres(connectionString, {
            // The Supabase transaction pooler does not support prepared statements.
            prepare: false,
        });

    if (process.env.NODE_ENV !== "production") {
        globalForDb.quorumClient = client;
    }

    return drizzle(client, { schema });
}

let instance: ReturnType<typeof connect> | undefined;

/**
 * The Drizzle client. Connects lazily on first property access so that
 * importing this module never requires a configured database.
 */
export const db = new Proxy({} as ReturnType<typeof connect>, {
    get(_target, prop, receiver) {
        instance ??= connect();
        return Reflect.get(instance, prop, receiver);
    },
});

export { schema };
