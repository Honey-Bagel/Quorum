/**
 * Invite codes and member colors.
 *
 * The code is the whole security of an invite link, so it is generated from a
 * CSPRNG, not Math.random. Ambiguous glyphs (0/O, 1/I/L) are left out of the
 * alphabet because these codes get read aloud in a voice call and retyped.
 */

import { randomInt } from "node:crypto";

const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const CODE_LENGTH = 10;

export function generateInviteCode(length = CODE_LENGTH) {
    let out = "";
    for (let i = 0; i < length; i++) {
        out += ALPHABET[randomInt(ALPHABET.length)];
    }
    return out;
}

/**
 * The next member pastel for a trip, 1-6.
 *
 * Picks the lowest color not already taken so a six-person trip gets six
 * distinct colors; past six it wraps, which is intended — the color is a
 * recognition aid, not an identifier.
 */
export function nextColorIndex(taken: number[]) {
    const used = new Set(taken);
    for (let i = 1; i <= 6; i++) {
        if (!used.has(i)) return i;
    }
    return (taken.length % 6) + 1;
}

/** Absolute URL for an invite, for copying into a group chat. */
export function inviteUrl(code: string) {
    const base = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
    return new URL(`/join/${code}`, base).toString();
}
