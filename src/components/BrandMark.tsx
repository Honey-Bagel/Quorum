/**
 * Quorum's mark and wordmark.
 *
 * The mark is three people's time drawn as rings, with only the part all three
 * share filled in: the overlap window, which is the thing Quorum computes and
 * no other tool does.
 *
 * One drawing serves every place the brand appears. `markSvg` is the single
 * source: the React component renders it, and the favicon, the app icon and
 * the link-preview card embed the same string, so none of them can drift from
 * what the app shows.
 */

/** Ring centres and radius on a 32-unit square. */
const RINGS = [
    { cx: 11.8, cy: 12.4 },
    { cx: 20.2, cy: 12.4 },
    { cx: 16, cy: 19.6 },
] as const;
const R = 8.3;

/**
 * The mark as standalone SVG markup.
 *
 * `ink` is the ring and fill colour: the brand green on light grounds, the
 * app's lighter green on dark ones. `id` keeps clip-path ids unique when more
 * than one mark is inlined on a page.
 */
export function markSvg({ ink = "#5b3fd4", size = 32, id = "q" } = {}) {
    const [a, b, c] = RINGS;
    return [
        `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 32 32">`,
        `<defs>`,
        `<clipPath id="${id}-b"><circle cx="${b.cx}" cy="${b.cy}" r="${R}"/></clipPath>`,
        `<clipPath id="${id}-c"><circle cx="${c.cx}" cy="${c.cy}" r="${R}"/></clipPath>`,
        `</defs>`,
        `<g clip-path="url(#${id}-b)"><circle cx="${a.cx}" cy="${a.cy}" r="${R}" fill="${ink}" clip-path="url(#${id}-c)"/></g>`,
        `<g fill="none" stroke="${ink}" stroke-width="2.2">`,
        ...RINGS.map((p) => `<circle cx="${p.cx}" cy="${p.cy}" r="${R}"/>`),
        `</g>`,
        `</svg>`,
    ].join("");
}

/** The same markup as a data URI, for `<img>` in ImageResponse routes. */
export function markDataUri(options?: Parameters<typeof markSvg>[0]) {
    return `data:image/svg+xml;utf8,${encodeURIComponent(markSvg(options))}`;
}

export function BrandMark({ size = 32, className }: { size?: number; className?: string }) {
    const [a, b, c] = RINGS;
    // Server and client both render this, so the ids are fixed per instance
    // shape rather than random; two marks on one page share identical clips,
    // which is harmless.
    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 32 32"
            className={className}
            style={{ color: "var(--brand-ink, #5b3fd4)" }}
            aria-hidden="true"
            focusable="false"
        >
            <defs>
                <clipPath id="q-mark-b">
                    <circle cx={b.cx} cy={b.cy} r={R} />
                </clipPath>
                <clipPath id="q-mark-c">
                    <circle cx={c.cx} cy={c.cy} r={R} />
                </clipPath>
            </defs>
            <g clipPath="url(#q-mark-b)">
                <circle cx={a.cx} cy={a.cy} r={R} fill="currentColor" clipPath="url(#q-mark-c)" />
            </g>
            <g fill="none" stroke="currentColor" strokeWidth={2.2}>
                {RINGS.map((p) => (
                    <circle key={`${p.cx}-${p.cy}`} cx={p.cx} cy={p.cy} r={R} />
                ))}
            </g>
        </svg>
    );
}

export function Wordmark({ size = "md" }: { size?: "sm" | "md" | "lg" }) {
    const mark = { sm: 24, md: 30, lg: 34 }[size];
    const text = { sm: "text-[16px]", md: "text-[19px]", lg: "text-[21px]" }[size];
    return (
        <span className="inline-flex items-center gap-2">
            <BrandMark size={mark} />
            <span className={`${text} font-bold tracking-[-0.02em]`}>Quorum</span>
        </span>
    );
}
