/**
 * Currencies an entry can be made in, and the pure rules around converting
 * one into the trip's base currency.
 *
 * The design lives in the header of `money.ts`: every `*Cents` column is in
 * the trip's currency, an entry in another currency is converted exactly once
 * (server-side, `convertMinor`), and the original amount, currency and rate
 * are kept beside it. This module holds the parts of that which are pure:
 * the list of currencies the app offers, when a stored rate may be reused,
 * and how a converted amount is described to a reader. Fetching a rate is I/O
 * and lives in `fx.ts`, which a client component must never import.
 *
 * Pure, no I/O — safe for a client component to import.
 */

import { money } from "./format";
import { isValidCurrency } from "./money";

/**
 * The currencies offered in every currency select.
 *
 * Exactly the set the rate source (the ECB reference rates, via Frankfurter)
 * publishes, so any pair a person can pick is a pair the server can convert.
 * Offering a currency with no rate would only produce a form error later.
 */
export const CURRENCIES: { code: string; name: string }[] = [
    { code: "USD", name: "US dollar" },
    { code: "EUR", name: "Euro" },
    { code: "GBP", name: "British pound" },
    { code: "CAD", name: "Canadian dollar" },
    { code: "AUD", name: "Australian dollar" },
    { code: "NZD", name: "New Zealand dollar" },
    { code: "JPY", name: "Japanese yen" },
    { code: "CNY", name: "Chinese yuan" },
    { code: "HKD", name: "Hong Kong dollar" },
    { code: "SGD", name: "Singapore dollar" },
    { code: "KRW", name: "South Korean won" },
    { code: "INR", name: "Indian rupee" },
    { code: "IDR", name: "Indonesian rupiah" },
    { code: "MYR", name: "Malaysian ringgit" },
    { code: "PHP", name: "Philippine peso" },
    { code: "THB", name: "Thai baht" },
    { code: "MXN", name: "Mexican peso" },
    { code: "BRL", name: "Brazilian real" },
    { code: "ZAR", name: "South African rand" },
    { code: "CHF", name: "Swiss franc" },
    { code: "SEK", name: "Swedish krona" },
    { code: "NOK", name: "Norwegian krone" },
    { code: "DKK", name: "Danish krone" },
    { code: "ISK", name: "Icelandic króna" },
    { code: "PLN", name: "Polish złoty" },
    { code: "CZK", name: "Czech koruna" },
    { code: "HUF", name: "Hungarian forint" },
    { code: "RON", name: "Romanian leu" },
    { code: "BGN", name: "Bulgarian lev" },
    { code: "TRY", name: "Turkish lira" },
    { code: "ILS", name: "Israeli new shekel" },
];

const SUPPORTED = new Set(CURRENCIES.map((c) => c.code));

export const DEFAULT_CURRENCY = "USD";

/** True for a currency the app offers and can fetch a rate for. */
export function isSupportedCurrency(code: string): boolean {
    return SUPPORTED.has(code) && isValidCurrency(code);
}

/**
 * Read a currency field from a form: upper-cased, defaulting to `fallback`
 * when blank, `null` when it names something the app does not offer.
 */
export function readCurrencyField(raw: string, fallback: string): string | null {
    const code = raw.trim().toUpperCase() || fallback;
    return isSupportedCurrency(code) ? code : null;
}

/* --- Stored conversions --------------------------------------------------- */

/** What an entry stored the last time it was converted. */
export interface StoredConversion {
    originalMinor: number | null;
    originalCurrency: string | null;
    fxRate: string | null;
    /** The calendar date the rate was for, when the entry has one. */
    date?: string | null;
}

/**
 * The stored rate, when an edit may reuse it.
 *
 * Re-saving an entry whose amount, currency and date are all unchanged keeps
 * the rate it was converted at: fixing a typo in a description must not move
 * the converted figure because the market moved. Any change to one of the
 * three fetches a fresh rate.
 */
export function reusableRate(
    previous: StoredConversion | null | undefined,
    next: { minor: number; currency: string; date?: string | null },
): string | null {
    if (!previous || !previous.fxRate || !previous.originalCurrency) return null;
    if (previous.originalCurrency !== next.currency) return null;
    if (previous.originalMinor !== next.minor) return null;
    if ((previous.date ?? null) !== (next.date ?? null)) return null;

    const rate = Number(previous.fxRate);
    return Number.isFinite(rate) && rate > 0 ? previous.fxRate : null;
}

/* --- Display -------------------------------------------------------------- */

/** 0.0067123 -> "0.006712"; 1.0845 -> "1.0845". Enough digits to audit, no more. */
export function formatRate(rate: string | number): string {
    const n = typeof rate === "string" ? Number(rate) : rate;
    if (!Number.isFinite(n) || n <= 0) return String(rate);
    return String(Number(n.toPrecision(4)));
}

/**
 * "¥12,000 · converted at 0.0067" — the secondary line under a converted
 * amount. Null when the entry was made in the trip's own currency.
 */
export function conversionNote(
    originalMinor: number | null | undefined,
    originalCurrency: string | null | undefined,
    fxRate: string | number | null | undefined,
): string | null {
    if (typeof originalMinor !== "number" || !originalCurrency || fxRate == null) return null;
    return `${money(originalMinor, { currency: originalCurrency })} · converted at ${formatRate(fxRate)}`;
}

/** The symbol a currency renders with, e.g. "$", "€", "¥", "CHF". */
export function currencySymbol(code: string): string {
    try {
        const part = new Intl.NumberFormat("en-US", { style: "currency", currency: code })
            .formatToParts(0)
            .find((p) => p.type === "currency");
        return part?.value ?? code;
    } catch {
        return code;
    }
}

/** "e.g. 318.40" for USD, "e.g. 12000" for JPY — a placeholder in the currency's own shape. */
export function amountPlaceholder(code: string, major = 318.4): string {
    try {
        const digits =
            new Intl.NumberFormat("en", { style: "currency", currency: code }).resolvedOptions()
                .maximumFractionDigits ?? 2;
        return digits === 0 ? String(Math.round(major * 100)) : major.toFixed(digits);
    } catch {
        return major.toFixed(2);
    }
}
