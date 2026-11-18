/**
 * Parsing the "Invite by email" box — pure.
 *
 * Accepts addresses separated by commas, semicolons, spaces or newlines.
 * Lowercases and de-duplicates, and reports what it dropped so the form can
 * say so rather than silently sending fewer than the member typed.
 */

export const MAX_INVITES_PER_SUBMIT = 10;

const EMAIL = /^[^\s@<>()[\],;:"\\]+@[^\s@<>()[\],;:"\\]+\.[^\s@<>()[\],;:"\\]{2,}$/;

export interface ParsedInvites {
    valid: string[];
    invalid: string[];
    /** True when more than the cap were entered; `valid` is cut to the cap. */
    overLimit: boolean;
}

export function parseInviteEmails(input: string): ParsedInvites {
    const seen = new Set<string>();
    const valid: string[] = [];
    const invalid: string[] = [];

    for (const raw of input.split(/[\s,;]+/)) {
        const token = raw.trim();
        if (!token) continue;
        const email = token.toLowerCase();
        if (seen.has(email)) continue;
        seen.add(email);
        if (email.length <= 254 && EMAIL.test(email)) valid.push(email);
        else invalid.push(token);
    }

    return {
        valid: valid.slice(0, MAX_INVITES_PER_SUBMIT),
        invalid,
        overLimit: valid.length > MAX_INVITES_PER_SUBMIT,
    };
}
