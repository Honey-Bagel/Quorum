/**
 * The per-trip invite preview: what a pasted /join link unfurls to in Discord.
 *
 * Trip name, destination, dates and counts only. Names, avatars and pledges
 * stay behind sign-in. Same visual language as the site-wide card
 * (`src/app/opengraph-image.tsx`): warm ground, Inter, the brand mark.
 * An unknown code renders the generic card rather than an error image.
 */

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { markDataUri } from "@/components/BrandMark";
import { getInvitePreview } from "@/lib/invite-preview-data";
import { inviteCounts, inviteDates } from "@/lib/invite-preview";

export const alt = "An invitation to a trip on Quorum";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const fontDir = join(process.cwd(), "node_modules/@fontsource/inter/files");

export default async function InviteImage({ params }: { params: Promise<{ code: string }> }) {
    const { code } = await params;

    const [regular, semibold, bold] = await Promise.all(
        [400, 600, 700].map((w) => readFile(join(fontDir, `inter-latin-${w}-normal.woff`))),
    );
    const preview = await getInvitePreview(code).catch(() => null);

    const title = preview?.name ?? "Plan the trip together";
    const dates = preview ? inviteDates(preview.startDate, preview.endDate) : null;
    const counts = preview ? inviteCounts(preview.memberCount, preview.bookedCount) : null;
    // Long names shrink rather than wrap off the card.
    const titleSize = title.length > 40 ? 56 : title.length > 24 ? 70 : 84;

    return new ImageResponse(
        (
            <div
                style={{
                    width: "100%",
                    height: "100%",
                    display: "flex",
                    flexDirection: "column",
                    background: "#faf9f7",
                    color: "#1f1d24",
                    fontFamily: "Inter",
                    padding: "64px",
                }}
            >
                <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse renders <img>, not next/image */}
                    <img src={markDataUri({ size: 52, id: "og" })} width={52} height={52} alt="" />
                    <span style={{ fontSize: 34, fontWeight: 700, letterSpacing: "-0.02em" }}>Quorum</span>
                    <span style={{ marginLeft: "auto", fontSize: 24, color: "#6b6873" }}>You&apos;re invited</span>
                </div>

                <div style={{ display: "flex", flexDirection: "column", marginTop: "auto" }}>
                    <div
                        style={{
                            display: "flex",
                            fontSize: titleSize,
                            fontWeight: 600,
                            lineHeight: 1.05,
                            letterSpacing: "-0.035em",
                        }}
                    >
                        {title}
                    </div>
                    {preview && (
                        <div style={{ display: "flex", marginTop: 28, fontSize: 32, color: "#6b6873" }}>
                            {[preview.destination, dates].filter(Boolean).join("  ·  ")}
                        </div>
                    )}
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 20, marginTop: 48 }}>
                    {counts && (
                        <span
                            style={{
                                background: "#5b3fd4",
                                color: "#ffffff",
                                borderRadius: 10,
                                padding: "10px 18px",
                                fontSize: 28,
                                fontWeight: 600,
                            }}
                        >
                            {counts}
                        </span>
                    )}
                    <span style={{ fontSize: 24, color: "#6b6873" }}>
                        When everyone is there, and what it cost each of you.
                    </span>
                </div>
            </div>
        ),
        {
            ...size,
            fonts: [
                { name: "Inter", data: regular, weight: 400, style: "normal" },
                { name: "Inter", data: semibold, weight: 600, style: "normal" },
                { name: "Inter", data: bold, weight: 700, style: "normal" },
            ],
        },
    );
}
