/**
 * Cross-screen intents: "open the journey dialog in paste mode with this
 * text", handed from the command palette to the screen it navigates to.
 *
 * Kept in client memory, never in the URL: a pasted confirmation carries a
 * booking code and a name, and query strings end up in server logs and
 * browser history. A full page load starts with no intent, so the server
 * render and the hydrating client always agree (nothing to mismatch).
 *
 * A screen reads the intent in its `useState` initializer (client-side
 * navigation mounts it fresh) and also subscribes, for the case where the
 * palette fires while that screen is already open.
 */

export type IntentTarget = "journeys" | "expenses" | "activities" | "chat";

export interface Intent {
    tripId: string;
    target: IntentTarget;
    action: "add" | "paste";
    /** Pasted text, for `paste`. */
    text?: string;
}

const EVENT = "quorum:intent";

let pending: Intent | null = null;

export function sendIntent(intent: Intent) {
    pending = intent;
    if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent<Intent>(EVENT, { detail: intent }));
    }
}

/** The pending intent for this screen, without consuming it. */
export function peekIntent(tripId: string, target: IntentTarget): Intent | null {
    return pending && pending.tripId === tripId && pending.target === target ? pending : null;
}

/** Drop the pending intent once a screen has acted on it. */
export function clearIntent(tripId: string, target: IntentTarget) {
    if (peekIntent(tripId, target)) pending = null;
}

/**
 * Listen for intents aimed at this screen while it is mounted. Returns the
 * unsubscribe function, for a `useEffect` cleanup.
 */
export function onIntent(
    tripId: string,
    target: IntentTarget,
    handler: (intent: Intent) => void,
): () => void {
    const listener = (e: Event) => {
        const intent = (e as CustomEvent<Intent>).detail;
        if (intent.tripId !== tripId || intent.target !== target) return;
        pending = null;
        handler(intent);
    };
    window.addEventListener(EVENT, listener);
    return () => window.removeEventListener(EVENT, listener);
}

/* --- What a paste probably is ------------------------------------------ */

export type PasteKind = "travel" | "chat";

const TRAVEL_SIGNALS = [
    /\bflight\b/i,
    /\bboarding\b/i,
    /\bitinerary\b/i,
    /\bconfirmation\b/i,
    /\bbooking (?:reference|ref|code)\b/i,
    /\bPNR\b/,
    /\bdepart(?:s|ure|ing)?\b/i,
    /\barriv(?:e|es|al|ing)\b/i,
    /\bterminal\b/i,
    /\bgate\b/i,
    /\bseat\b/i,
    /\bairlines?\b/i,
    /\bairways\b/i,
    /\btrain\b/i,
    /\bcoach\b/i,
    /\bplatform\b/i,
    /\b[A-Z]{3}\s*(?:→|->|–|-|to)\s*[A-Z]{3}\b/,
    /\b[A-Z0-9]{2}\s?\d{2,4}\b.*\b\d{1,2}:\d{2}\b/,
];

/**
 * Rank what a pasted block of text is most likely for, best first. Pure.
 *
 * It never decides on the reader's behalf: the palette offers every option
 * and only orders them. Two or more travel signals, or one in a long paste,
 * reads as a confirmation; anything else reads as something to say.
 */
export function rankPaste(text: string): PasteKind[] {
    const t = text.trim();
    if (!t) return [];
    const hits = TRAVEL_SIGNALS.filter((re) => re.test(t)).length;
    const travel = hits >= 2 || (hits === 1 && t.length > 160);
    return travel ? ["travel", "chat"] : ["chat", "travel"];
}

/** Long or multi-line text is a paste worth offering actions for. */
export function looksLikePaste(text: string): boolean {
    return text.length >= 40 || /\n/.test(text.trim());
}
