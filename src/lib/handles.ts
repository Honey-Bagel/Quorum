/**
 * Payment handles: Venmo and PayPal.me usernames.
 *
 * Stored bare, with no @ and no URL, so the pay-link renderer can build
 * `https://venmo.com/u/<handle>` and `https://paypal.me/<handle>` without
 * guessing what the user pasted. Pure.
 */

const VENMO = /^[A-Za-z0-9_-]{5,30}$/;
const PAYPAL = /^[A-Za-z0-9]{1,20}$/;

export type HandleResult = { ok: true; value: string | null } | { ok: false; error: string };

/** Strip the decoration people paste: "@name", "venmo.com/u/name", whitespace. */
function bare(input: string, hosts: RegExp): string {
    return input
        .trim()
        .replace(hosts, "")
        .replace(/^@+/, "")
        .replace(/\/+$/, "")
        .trim();
}

/** Blank clears the handle (null). */
export function parseVenmoHandle(input: string): HandleResult {
    const value = bare(input, /^(https?:\/\/)?(www\.)?venmo\.com\/(u\/)?/i);
    if (value === "") return { ok: true, value: null };
    if (!VENMO.test(value)) {
        return {
            ok: false,
            error: "Venmo usernames are 5 to 30 letters, numbers, hyphens or underscores.",
        };
    }
    return { ok: true, value };
}

/** Blank clears the handle (null). */
export function parsePaypalHandle(input: string): HandleResult {
    const value = bare(input, /^(https?:\/\/)?(www\.)?paypal\.me\//i);
    if (value === "") return { ok: true, value: null };
    if (!PAYPAL.test(value)) {
        return {
            ok: false,
            error: "PayPal.me usernames are 1 to 20 letters or numbers.",
        };
    }
    return { ok: true, value };
}
