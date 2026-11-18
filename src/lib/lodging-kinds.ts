/**
 * The lodging kinds, the one rule about which of them costs money, and the
 * per-member lodging model `computeBurden` reads.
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

/* --- Per-member lodging model -------------------------------------------- */

export interface LodgingRow {
    id: string;
    membershipId: string;
    displayName: string;
    colorIndex: number;
    kind: LodgingKind;
    /** Only meaningful when `kindTakesCost(kind)`. Null = not reported yet. */
    costCents: number | null;
    /** Set when the cost was entered in another currency: as typed, its code, the rate. */
    originalCostMinor?: number | null;
    originalCurrency?: string | null;
    fxRate?: string | null;
    nights: number | null;
    notes: string | null;
}

/** One entry per member, with `lodging` null for anyone who has not said. */
export interface MemberLodging {
    membershipId: string;
    userId: string;
    displayName: string;
    colorIndex: number;
    lodging: LodgingRow | null;
}

/**
 * The per-member lodging cents `computeBurden` consumes.
 *
 * A member with no entry, or one whose kind carries no separate cost,
 * contributes 0 — not because lodging was free, but because nothing personal
 * is owed on it. `lodgingUnreported` names the members whose 0 is a gap, so
 * the screen can say the total is still incomplete instead of implying it.
 */
export function lodgingCentsByMember(rows: MemberLodging[]): Record<string, number> {
    const out: Record<string, number> = {};

    for (const r of rows) {
        const l = r.lodging;
        out[r.membershipId] =
            l && kindTakesCost(l.kind) && typeof l.costCents === "number" ? l.costCents : 0;
    }

    return out;
}

/** Members who have not answered, or who owe a figure they have not given. */
export function lodgingUnreported(rows: MemberLodging[]): MemberLodging[] {
    return rows.filter((r) => {
        if (!r.lodging) return true;
        return kindTakesCost(r.lodging.kind) && r.lodging.costCents === null;
    });
}
