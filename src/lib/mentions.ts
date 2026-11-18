/**
 * @mentions in chat — pure, so the composer and the thread share one parser.
 *
 * A mention is stored as plain text, "@Maya", not as a token with an id in
 * it. The body stays readable anywhere it is shown (an email, an export, a
 * Discord post), and nothing new is written to the database. The cost is that
 * a mention is resolved against the roster at render: the handles below are
 * what a member can be called, and the parser matches the longest one first,
 * so "@Maya Chen" is one mention rather than "@Maya" followed by " Chen".
 *
 * A member is reachable by their full display name, and by their first name
 * when nobody else on the trip shares it. Two Mayas means each has to be
 * named in full — the alternative is a mention that silently means whichever
 * Maya the parser met first.
 */

export interface MentionMember {
    displayName: string;
    isViewer: boolean;
}

export interface MentionHandle {
    /** The text after the "@", as typed. */
    handle: string;
    displayName: string;
    isViewer: boolean;
}

export type BodyPart =
    | { kind: "text"; text: string }
    | { kind: "mention"; text: string; displayName: string; isViewer: boolean };

export function firstNameOf(displayName: string) {
    return displayName.trim().split(/\s+/)[0] || displayName;
}

/**
 * The handle the composer inserts for a member: first name when it is
 * unambiguous on this trip, the full display name otherwise.
 */
export function preferredHandle(member: MentionMember, members: MentionMember[]) {
    const first = firstNameOf(member.displayName);
    const sharing = members.filter(
        (m) => firstNameOf(m.displayName).toLowerCase() === first.toLowerCase(),
    );
    return sharing.length > 1 ? member.displayName.trim() : first;
}

/** Every handle that names someone, longest first so the parser is greedy. */
export function mentionHandles(members: MentionMember[]): MentionHandle[] {
    const out: MentionHandle[] = [];
    const seen = new Set<string>();

    for (const m of members) {
        const candidates = [m.displayName.trim(), preferredHandle(m, members)];
        for (const handle of candidates) {
            const key = handle.toLowerCase();
            if (!handle || seen.has(key)) continue;
            seen.add(key);
            out.push({ handle, displayName: m.displayName, isViewer: m.isViewer });
        }
    }

    return out.sort((a, b) => b.handle.length - a.handle.length);
}

const WORD = /[\p{L}\p{N}_]/u;

/**
 * Split a message body into text and mention parts.
 *
 * An "@" only starts a mention at the start of the body or after a non-word
 * character, so "maya@example.com" stays an email address. The handle must
 * also end on a word boundary: "@Mayall" is not a mention of Maya.
 */
export function splitMentions(body: string, handles: MentionHandle[]): BodyPart[] {
    const parts: BodyPart[] = [];
    let text = "";
    let i = 0;

    const lower = body.toLowerCase();

    while (i < body.length) {
        const atBoundary = i === 0 || !WORD.test(body[i - 1]);

        if (body[i] === "@" && atBoundary) {
            const match = handles.find((h) => {
                const end = i + 1 + h.handle.length;
                return (
                    lower.startsWith(h.handle.toLowerCase(), i + 1) &&
                    (end >= body.length || !WORD.test(body[end]))
                );
            });

            if (match) {
                if (text) parts.push({ kind: "text", text });
                text = "";
                const len = 1 + match.handle.length;
                parts.push({
                    kind: "mention",
                    text: body.slice(i, i + len),
                    displayName: match.displayName,
                    isViewer: match.isViewer,
                });
                i += len;
                continue;
            }
        }

        text += body[i];
        i += 1;
    }

    if (text) parts.push({ kind: "text", text });
    return parts;
}

/**
 * The "@query" being typed at the caret, or null when the caret is not in one.
 *
 * Only the word touching the caret counts, and only when the "@" starts it —
 * so typing an email address does not open the member list.
 */
export function activeMentionQuery(
    text: string,
    caret: number,
): { query: string; start: number } | null {
    const before = text.slice(0, caret);
    const m = /(^|[^\p{L}\p{N}_])@([\p{L}\p{N}_.'-]*)$/u.exec(before);
    if (!m) return null;
    const query = m[2];
    return { query, start: caret - query.length - 1 };
}

/** Members whose name, or any word of it, starts with the query. */
export function matchMembers<T extends MentionMember>(members: T[], query: string): T[] {
    const q = query.toLowerCase();
    return members.filter((m) => {
        const name = m.displayName.toLowerCase();
        return name.startsWith(q) || name.split(/\s+/).some((w) => w.startsWith(q));
    });
}

/**
 * The members a message body mentions, each once.
 *
 * Same parser the thread renders with, so what is highlighted on screen and
 * what triggers a notification cannot disagree.
 */
export function mentionedMembers<T extends MentionMember>(body: string, members: T[]): T[] {
    const names = new Set(
        splitMentions(body, mentionHandles(members)).flatMap((p) =>
            p.kind === "mention" ? [p.displayName] : [],
        ),
    );
    return members.filter((m) => names.has(m.displayName));
}
