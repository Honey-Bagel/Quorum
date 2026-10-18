/**
 * The expense categories offered in the form, and their icons.
 *
 * Separate from `expenses.ts` for the reason `lodging-kinds.ts` is separate
 * from `lodging.ts`: that module imports the database, and the entry dialog is
 * a client component. Importing these from there would pull `postgres` into
 * the browser bundle — the seam invariant 7 is about. Pure data only.
 *
 * `category` is a nullable free-text column, not an enum, so these are
 * suggestions rather than a constraint. An expense can carry a category this
 * list has never heard of, and every screen handles that.
 */

export const EXPENSE_CATEGORIES = [
    "Lodging",
    "Food",
    "Transport",
    "Tickets",
    "Other",
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

/**
 * The lucide icon name for a category.
 *
 * Returned as a string key rather than a component so this module stays pure
 * data; the client component maps it to an icon. Anything unrecognised — an
 * older expense, a category typed before this list existed — gets the neutral
 * receipt, never a blank.
 */
export function categoryIconName(category: string | null): string {
    switch ((category ?? "").toLowerCase()) {
        case "lodging":
            return "bed";
        case "food":
            return "utensils";
        case "transport":
            return "car";
        case "tickets":
            return "ticket";
        default:
            return "receipt";
    }
}
