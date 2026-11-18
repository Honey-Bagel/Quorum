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

/* --- Currencies ----------------------------------------------------------- */

/**
 * Multi-currency, without breaking invariant 1.
 *
 * Every `*Cents` column in a trip holds integer minor units of the TRIP's base
 * currency (`trips.currency`), so the four solvers keep reading one currency
 * and never change. An amount typed in another currency is converted exactly
 * once, server-side, at a recorded rate; the original minor amount, currency
 * and rate are stored alongside it for display and audit. Nothing here
 * fetches a rate — that is I/O and lives outside this pure module.
 */

/** Decimal places of a currency's minor unit: USD 2, JPY 0, KWD 3. */
export function minorUnitDigits(currency: string): number {
    try {
        return (
            new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions()
                .maximumFractionDigits ?? 2
        );
    } catch {
        return 2;
    }
}

/** True for a well-formed ISO 4217 code the runtime knows how to format. */
export function isValidCurrency(code: string): boolean {
    if (!/^[A-Z]{3}$/.test(code)) return false;
    try {
        new Intl.NumberFormat("en", { style: "currency", currency: code });
        return true;
    } catch {
        return false;
    }
}

/**
 * Parse a typed amount into integer minor units of `currency`.
 *
 * Same contract as `parseDollarsToCents` — `null` for empty, `"invalid"` for
 * anything that is not a plain amount — but the allowed decimal places follow
 * the currency: "1200" yen is 1200, "1200.5" yen is invalid. Thousands
 * separators, spaces and common currency symbols are ignored.
 */
export function parseAmountToMinor(input: string, currency: string): number | null | "invalid" {
    const digits = minorUnitDigits(currency);
    const trimmed = input.trim().replace(/[\s,$€£¥]/g, "");
    if (!trimmed) return null;
    const pattern = digits === 0 ? /^\d+$/ : new RegExp(`^\\d+(\\.\\d{1,${digits}})?$`);
    if (!pattern.test(trimmed)) return "invalid";

    const [whole, frac = ""] = trimmed.split(".");
    const minor = Number(whole) * 10 ** digits + Number(frac.padEnd(digits, "0") || "0");
    return Number.isSafeInteger(minor) ? minor : "invalid";
}

/** Minor units back to a form-field string: (1200, "JPY") -> "1200", (24000, "USD") -> "240.00". */
export function minorToInput(minor: number | null | undefined, currency: string): string {
    if (typeof minor !== "number") return "";
    const digits = minorUnitDigits(currency);
    return (minor / 10 ** digits).toFixed(digits);
}

/**
 * Convert minor units between currencies at `rate` (units of `to` per one
 * unit of `from`), rounding half away from zero to a whole minor unit of
 * `to`. The ONE place a converted amount is computed. Same currency returns
 * the input untouched, whatever the rate.
 */
export function convertMinor(
    amountMinor: number,
    from: string,
    to: string,
    rate: number | string,
): number {
    if (from === to) return amountMinor;
    const r = typeof rate === "string" ? Number(rate) : rate;
    if (!Number.isFinite(r) || r <= 0) throw new Error(`Invalid exchange rate: ${rate}`);
    const major = amountMinor / 10 ** minorUnitDigits(from);
    const out = major * r * 10 ** minorUnitDigits(to);
    const rounded = Math.sign(out) * Math.round(Math.abs(out));
    return rounded === 0 ? 0 : rounded;
}
