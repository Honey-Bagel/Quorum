/**
 * Exchange rates, and the one server-side step that turns an amount typed in
 * any currency into trip-currency minor units.
 *
 * SERVER ONLY. This module does network I/O; a client component importing it
 * would ship the fetch logic to the browser for no reason. The pure half —
 * the currency list, rate reuse, the display note — is `currency-entry.ts`.
 *
 * Source: Frankfurter (https://api.frankfurter.app), a free, keyless mirror of
 * the European Central Bank's daily reference rates. Historical rates by date
 * mean an expense from last Tuesday converts at last Tuesday's rate.
 *
 * DEGRADES, NEVER THROWS. Any failure — timeout, non-200, an unexpected body,
 * a pair the ECB does not publish — logs and returns null, and the calling
 * action turns that into a readable form error suggesting the amount be
 * entered in the trip currency instead. Nothing on a page depends on this.
 *
 * Invariant 1: the rate is the only non-integer in the pipeline, and it never
 * touches a stored amount except through `convertMinor`, which rounds once to
 * a whole minor unit.
 */

import { convertMinor, parseAmountToMinor } from "./money";
import { reusableRate, type StoredConversion } from "./currency-entry";

const BASE_URL = "https://api.frankfurter.app";
const TIMEOUT_MS = 5_000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A past day's rate never changes; today's is republished daily. */
const HISTORICAL_REVALIDATE_S = 60 * 60 * 24 * 30;
const LATEST_REVALIDATE_S = 60 * 60;

/**
 * Units of `to` per one unit of `from`, as a decimal string, or null.
 *
 * `date` ("2026-10-24") asks for that day's reference rate — on a weekend or
 * holiday the ECB publishes none, and Frankfurter answers with the most recent
 * earlier one. A date in the future, or none, asks for the latest.
 */
export async function fetchRate(
    from: string,
    to: string,
    date?: string | null,
): Promise<string | null> {
    if (from === to) return "1";

    const today = new Date().toISOString().slice(0, 10);
    const historical = Boolean(date && DATE.test(date) && date < today);
    const path = historical ? date : "latest";
    const url = `${BASE_URL}/${path}?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;

    try {
        const res = await fetch(url, {
            signal: AbortSignal.timeout(TIMEOUT_MS),
            next: { revalidate: historical ? HISTORICAL_REVALIDATE_S : LATEST_REVALIDATE_S },
        });

        if (!res.ok) {
            console.error(`[fx] ${from}->${to} on ${path}: HTTP ${res.status}`);
            return null;
        }

        const body = (await res.json()) as { rates?: Record<string, unknown> };
        const rate = body?.rates?.[to];

        if (typeof rate !== "number" || !Number.isFinite(rate) || rate <= 0) {
            console.error(`[fx] ${from}->${to} on ${path}: no usable rate in the response`);
            return null;
        }

        // Stored in a numeric(20, 10) column; ten places is the column's scale.
        return String(Number(rate.toFixed(10)));
    } catch (err) {
        console.error(`[fx] ${from}->${to} on ${path}: request failed`, err);
        return null;
    }
}

export type EntryAmount =
    | {
          ok: true;
          /** Trip-currency minor units — what the `*Cents` column stores. */
          cents: number;
          /** Set only when the entry was made in another currency. */
          originalMinor: number | null;
          originalCurrency: string | null;
          fxRate: string | null;
      }
    | {
          ok: false;
          error: string;
          /** "amount" when the typed amount itself is the problem, not the rate. */
          field?: "amount";
      };

/**
 * Parse a typed amount in `currency` and convert it into the trip currency.
 *
 * Blank input is an error here: the caller handles "blank" (not reported)
 * before calling, because what blank means differs between a journey cost
 * and an expense.
 *
 * When `currency` is the trip's own, nothing is fetched and the original
 * fields are null. Otherwise the stored rate is reused when the amount,
 * currency and date are unchanged (see `reusableRate`), and fetched fresh
 * when anything moved.
 */
export async function toTripCurrency(args: {
    input: string;
    currency: string;
    tripCurrency: string;
    /** The entry's calendar date, for a historical rate. */
    date?: string | null;
    previous?: StoredConversion | null;
}): Promise<EntryAmount> {
    const minor = parseAmountToMinor(args.input, args.currency);
    if (minor === "invalid" || minor === null) {
        return { ok: false, error: amountExample(args.currency), field: "amount" };
    }

    if (args.currency === args.tripCurrency) {
        return { ok: true, cents: minor, originalMinor: null, originalCurrency: null, fxRate: null };
    }

    const rate =
        reusableRate(args.previous, { minor, currency: args.currency, date: args.date ?? null }) ??
        (await fetchRate(args.currency, args.tripCurrency, args.date));

    if (!rate) {
        return {
            ok: false,
            error: `Couldn't get a ${args.currency} to ${args.tripCurrency} exchange rate right now. Enter the amount in ${args.tripCurrency} instead, or try again in a minute.`,
        };
    }

    return {
        ok: true,
        cents: convertMinor(minor, args.currency, args.tripCurrency, rate),
        originalMinor: minor,
        originalCurrency: args.currency,
        fxRate: rate,
    };
}

function amountExample(currency: string): string {
    const digits =
        new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions()
            .maximumFractionDigits ?? 2;
    return digits === 0 ? "Enter a whole amount like 12000." : "Enter an amount like 318.40.";
}
