/**
 * The lodging kinds, and the one rule about which of them costs money.
 *
 * Deliberately separate from `lodging.ts`: that module imports the database,
 * and the entry dialog is a client component. Importing the kinds from there
 * would pull `postgres` into the browser bundle — which is not just bloat but
 * the exact seam invariant 7 is about. Pure data and pure predicates live
 * here; anything that queries lives in `lodging.ts`.
 */

export type LodgingKind = "shared" | "hotel" | "home" | "hosted";

/**
 * Whether a kind carries a separately-paid cost.
 *
 * `shared` lodging is paid through the group booking, so its money lives in an
 * Expense and counts as a shared share, not as this member's personal cost —
 * adding it here too would double-count it in the burden total. `home` and
 * `hosted` genuinely cost nothing.
 */
export function kindTakesCost(kind: LodgingKind): boolean {
    return kind === "hotel";
}

export const LODGING_KINDS: { value: LodgingKind; label: string; hint: string }[] = [
    {
        value: "shared",
        label: "Shared booking",
        hint: "Part of the group booking — the cost is split as an expense.",
    },
    {
        value: "hotel",
        label: "Paying separately",
        hint: "Own hotel or rental. This cost counts toward what the trip cost you.",
    },
    { value: "home", label: "Lives locally", hint: "No lodging cost." },
    { value: "hosted", label: "Staying with someone", hint: "No lodging cost." },
];
