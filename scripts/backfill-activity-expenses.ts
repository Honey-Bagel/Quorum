/**
 * One-off backfill: give every confirmed activity with a cost its expense.
 *
 * `syncActivityExpense` runs when an activity is confirmed, edited or RSVP'd,
 * so an activity that was already confirmed before migration 0003 has no
 * linked expense until one of those happens. This runs the same sync over
 * all of them now. It is the app's own function, not a copy of its rules, so
 * the result is exactly what clicking through the UI would produce.
 *
 * Idempotent: the sync re-derives each expense from scratch, so running this
 * twice changes nothing the second time. Writes to DATABASE_URL.
 *
 *     npx tsx --env-file=.env.local scripts/backfill-activity-expenses.ts
 */

import { and, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { activities } from "@/db/schema";
import { syncActivityExpense } from "@/lib/activities";

async function main() {
    const rows = await db
        .select({ id: activities.id, tripId: activities.tripId, title: activities.title })
        .from(activities)
        .where(and(eq(activities.status, "confirmed"), gt(activities.estimatedCostCents, 0)));

    console.log(`${rows.length} confirmed ${rows.length === 1 ? "activity" : "activities"} with a cost`);

    for (const r of rows) {
        await db.transaction((tx) => syncActivityExpense(tx, r.tripId, r.id));
        console.log(`  synced: ${r.title}`);
    }
}

main()
    .then(() => process.exit(0))
    .catch((err) => {
        console.error(err);
        process.exit(1);
    });
