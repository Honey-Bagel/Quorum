/**
 * Payment links for settle-up — Venmo and PayPal.me.
 *
 * The app never moves money. These build a link that opens the payee's own
 * payment page with the amount filled in; the payer still confirms it there,
 * and a payment only counts in Quorum once someone records it.
 *
 * Handles come from `users.venmoHandle` / `users.paypalHandle`, typed by the
 * payee on their account page. They are validated here against each
 * service's username rules before going anywhere near a URL, and every
 * component is percent-encoded besides — a handle is user input, and a link
 * the app renders must not be steerable to another site or path.
 *
 * Pure, no I/O — safe for a client component to import.
 */

import { minorToInput } from "./money";

/** Venmo usernames: up to 30 letters, digits, hyphens or underscores. */
const VENMO_HANDLE = /^[A-Za-z0-9_-]{1,30}$/;
/** PayPal.me names: letters and digits, up to 20. */
const PAYPAL_HANDLE = /^[A-Za-z0-9]{1,20}$/;

/** "@maya-chen " -> "maya-chen"; anything invalid -> null. */
export function cleanVenmoHandle(raw: string | null | undefined): string | null {
    const handle = (raw ?? "").trim().replace(/^@/, "");
    return VENMO_HANDLE.test(handle) ? handle : null;
}

/** "paypal.me/MayaChen" or "MayaChen" -> "MayaChen"; anything invalid -> null. */
export function cleanPaypalHandle(raw: string | null | undefined): string | null {
    const handle = (raw ?? "")
        .trim()
        .replace(/^(https?:\/\/)?(www\.)?(paypal\.me|paypal\.com\/paypalme)\//i, "")
        .replace(/^@/, "")
        .replace(/\/+$/, "");
    return PAYPAL_HANDLE.test(handle) ? handle : null;
}

/**
 * A Venmo pay link, or null.
 *
 * Venmo moves US dollars only, so any other trip currency gets no link rather
 * than a link that would charge the wrong number of the wrong unit.
 */
export function venmoPayUrl(args: {
    handle: string | null | undefined;
    amountMinor: number;
    currency: string;
    note: string;
}): string | null {
    const handle = cleanVenmoHandle(args.handle);
    if (!handle || args.currency !== "USD") return null;
    if (!Number.isSafeInteger(args.amountMinor) || args.amountMinor <= 0) return null;

    const params = new URLSearchParams({
        txn: "pay",
        recipients: handle,
        amount: minorToInput(args.amountMinor, "USD"),
        note: args.note.slice(0, 120),
    });
    return `https://venmo.com/?${params.toString()}`;
}

/** A PayPal.me link with the amount and currency filled in, or null. */
export function paypalPayUrl(args: {
    handle: string | null | undefined;
    amountMinor: number;
    currency: string;
}): string | null {
    const handle = cleanPaypalHandle(args.handle);
    if (!handle || !/^[A-Z]{3}$/.test(args.currency)) return null;
    if (!Number.isSafeInteger(args.amountMinor) || args.amountMinor <= 0) return null;

    const amount = minorToInput(args.amountMinor, args.currency);
    return `https://www.paypal.com/paypalme/${encodeURIComponent(handle)}/${encodeURIComponent(
        `${amount}${args.currency}`,
    )}`;
}
