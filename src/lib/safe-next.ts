/**
 * Post-sign-in redirect targets.
 *
 * `next` arrives from a query string or a form field, so it is attacker
 * controlled. Only same-origin paths are allowed through: it must start with a
 * single "/", and may not contain a backslash (browsers treat "/\evil.com" as
 * "//evil.com"), a control character, or a scheme-relative prefix.
 */

export const DEFAULT_NEXT = "/trips";

export function safeNext(raw: string | null | undefined, fallback: string = DEFAULT_NEXT): string {
    if (!raw) return fallback;
    if (!raw.startsWith("/") || raw.startsWith("//")) return fallback;
    if (raw.includes("\\")) return fallback;
    // Control characters and whitespace that browsers strip before parsing,
    // which can turn "/\t/evil.com" into "//evil.com".
    if (/[\u0000-\u001f\u007f\s]/.test(raw)) return fallback;
    // Final guard: it must still resolve to this origin.
    try {
        const base = "http://quorum.invalid";
        if (new URL(raw, base).origin !== base) return fallback;
    } catch {
        return fallback;
    }
    return raw;
}
