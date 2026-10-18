/**
 * Dollars in, integer cents out — the one conversion at the form boundary.
 *
 * Invariant 1 says money is integer cents everywhere and never a float. That
 * holds only if the dollars a human types become cents exactly once, at a
 * known place. This is that place: `saveSegment`, `saveLodging` and
 * `saveExpense` all call it server-side, so no float ever reaches the
 * database and no screen has to guess whether a number has been converted yet.
 *
 * Pure, no I/O — safe for a client component to import, though today only the
 * server actions do.
 */

/**
 * Parse a money string as typed.
 *
 * Returns integer cents, `null` for an empty field (meaning "not reported",
 * which is distinct from zero), or the literal `"invalid"` for anything that
 * is not a plain money amount.
 *
 * Rounds rather than truncating so "612.005" cannot silently lose a cent, and
 * rejects anything unparseable rather than coercing it — `Number("12abc")` is
 * NaN and `Number("")` is 0, and both would be worse than an error message.
 */
export function parseDollarsToCents(input: string): number | null | "invalid" {
    const trimmed = input.trim().replace(/[$,]/g, "");
    if (!trimmed) return null;
    if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return "invalid";

    const cents = Math.round(Number(trimmed) * 100);
    return Number.isSafeInteger(cents) ? cents : "invalid";
}

/**
 * Integer cents back to the plain decimal string a form field wants.
 *
 * The inverse of the above, for seeding an edit form: 24000 -> "240.00". Not
 * a display formatter — `money()` in `format.ts` is what renders money to a
 * reader, with a currency symbol and separators.
 */
export function centsToDollarInput(cents: number | null | undefined): string {
    return typeof cents === "number" ? (cents / 100).toFixed(2) : "";
}
