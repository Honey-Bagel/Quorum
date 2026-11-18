/**
 * Member avatar.
 *
 * The pastel comes from `memberships.colorIndex` (1-10), assigned on join and
 * used for that member consistently on every screen. Ported from
 * `renderAvatar` in mockups/assets/quorum.js.
 *
 * The initials are decorative — the accessible name is the full display name,
 * so a screen reader never reads "MC" where a sighted user reads "Maya Chen".
 * (Invariant 6: state is never carried by color alone.)
 */

export type AvatarSize = "xs" | "sm" | "md" | "lg";

/** How many member pastels exist. Groups run 4-10 people. */
export const MEMBER_COLOR_COUNT = 10;

/** The member pastels, as CSS custom properties from DESIGN.md. */
export function memberTone(colorIndex: number) {
    const clamped = ((colorIndex - 1) % MEMBER_COLOR_COUNT + MEMBER_COLOR_COUNT) % MEMBER_COLOR_COUNT + 1;
    return `var(--member-${clamped})`;
}

/**
 * The same pastels as literal hex, for renderers with no stylesheet (the
 * link-preview image). Mirrors `--member-1`…`--member-10` in globals.css.
 */
const MEMBER_HEX = [
    "#cfe3d4",
    "#dcd3ee",
    "#f6d3cb",
    "#fae6c0",
    "#cfe0f2",
    "#f3d7e6",
    "#c2e5e3",
    "#e1e9b5",
    "#e3d5c3",
    "#d2d9e0",
];

export function memberToneHex(colorIndex: number) {
    const n = MEMBER_HEX.length;
    return MEMBER_HEX[(((colorIndex - 1) % n) + n) % n];
}

/** "Maya Chen" -> "MC". Falls back to the first two characters. */
export function initialsOf(displayName: string) {
    const words = displayName.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) return "?";
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}

export function Avatar({
    name,
    colorIndex,
    size = "sm",
    className = "",
    decorative = false,
}: {
    name: string;
    colorIndex: number;
    size?: AvatarSize;
    className?: string;
    /** Set when an adjacent element already names the person. */
    decorative?: boolean;
}) {
    return (
        <span
            className={`q-avatar q-avatar-${size} ${className}`.trim()}
            style={{ background: memberTone(colorIndex) }}
            title={decorative ? undefined : name}
        >
            <span aria-hidden="true">{initialsOf(name)}</span>
            {!decorative && <span className="q-sr-only">{name}</span>}
        </span>
    );
}

/** Overlapping row of avatars, e.g. who is going to an activity. */
export function AvatarStack({
    people,
    size = "xs",
}: {
    people: { name: string; colorIndex: number }[];
    size?: AvatarSize;
}) {
    return (
        <span className="q-avatar-stack">
            {people.map((p, i) => (
                <Avatar key={`${p.name}-${i}`} name={p.name} colorIndex={p.colorIndex} size={size} />
            ))}
        </span>
    );
}
