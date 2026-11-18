/**
 * Expenses — week 5.
 *
 * Ported from mockups/expenses.html. The page is composition: `listExpenses`
 * reads the rows and costs each split through `splitCents`, and this file
 * turns instants into strings before handing anything to a client component.
 *
 * Invariant 2: every date is formatted here, server-side, in the trip's
 * destination zone. `ExpenseList` receives strings it only prints — it never
 * sees a Date, so it cannot accidentally render one in the browser's zone.
 *
 * Invariant 5: the layout already ran `requireMembership`, and `listExpenses`
 * runs it again rather than trusting that.
 */

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { trips } from "@/db/schema";
import {
    expenseCategories,
    expenseTotalCents,
    listExpenses,
    todayAtDestination,
} from "@/lib/expenses";
import { inZone } from "@/lib/format";
import { ExpenseList, type ExpenseView } from "@/components/ExpenseList";

export const metadata = { title: "Expenses" };

export default async function ExpensesPage({
    params,
}: {
    params: Promise<{ tripId: string }>;
}) {
    const { tripId } = await params;

    const [{ user, rows, roster }, [trip], todayValue] = await Promise.all([
        listExpenses(tripId),
        db
            .select({ zone: trips.destinationTimezone, currency: trips.currency })
            .from(trips)
            .where(eq(trips.id, tripId)),
        todayAtDestination(tripId),
    ]);

    const zone = trip?.zone ?? "UTC";

    const views: ExpenseView[] = rows.map((e) => ({
        id: e.id,
        description: e.description,
        category: e.category,
        amountCents: e.amountCents,
        originalAmountMinor: e.originalAmountMinor,
        originalCurrency: e.originalCurrency,
        fxRate: e.fxRate,
        dateLabel: inZone(e.occurredAt, zone, "d MMM"),
        // The same instant as the value a date input round-trips, so editing
        // and saving an untouched expense cannot walk its date.
        dateValue: inZone(e.occurredAt, zone, "yyyy-MM-dd"),
        payer: {
            userId: e.payerId,
            displayName: e.payerName,
            colorIndex: e.payerColorIndex,
        },
        shares: e.shares.map((s) => ({
            userId: s.userId,
            displayName: s.displayName,
            colorIndex: s.colorIndex,
            weight: s.weight,
            shareCents: s.shareCents,
        })),
        excluded: e.excluded,
        orphaned: e.orphaned,
        fromActivity: e.activityId !== null,
    }));

    return (
        <ExpenseList
            tripId={tripId}
            expenses={views}
            roster={roster.map((r) => ({
                userId: r.userId,
                displayName: r.displayName,
                colorIndex: r.colorIndex,
            }))}
            viewerUserId={user.id}
            totalCents={expenseTotalCents(rows)}
            categories={expenseCategories(rows)}
            todayValue={todayValue}
            currency={trip?.currency ?? "USD"}
        />
    );
}
