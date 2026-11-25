/**
 * The link-preview card — what a Quorum link unfurls to in Discord.
 *
 * For this audience it is the first impression: a link pasted into a server
 * unfurls before anyone visits. So it shows the product computing, from the
 * same example trip and the same solvers as the landing page, not a logo on a
 * gradient. Every figure is solver output.
 *
 * Rendered by `next/og` at build time. Inter comes from @fontsource as WOFF,
 * because ImageResponse cannot read the WOFF2 `next/font` serves.
 */

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { markDataUri } from "@/components/BrandMark";
import { initialsOf, memberToneHex } from "@/components/Avatar";
import { buildExampleModel, money } from "@/lib/example-trip";

export const alt =
    "Quorum: an example trip of six friends from five cities, with what it actually cost each of them and the 32 hours they are all together.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const fontDir = join(process.cwd(), "node_modules/@fontsource/inter/files");

export default async function OpenGraphImage() {
    const [regular, semibold, bold] = await Promise.all(
        [400, 600, 700].map((w) => readFile(join(fontDir, `inter-latin-${w}-normal.woff`))),
    );

    const m = buildExampleModel("rebooked");
    const max = Math.max(...m.burden.rows.map((r) => r.totalCents));

    return new ImageResponse(
        (
            <div
                style={{
                    width: "100%",
                    height: "100%",
                    display: "flex",
                    background: "#faf9f7",
                    color: "#1f1d24",
                    fontFamily: "Inter",
                    padding: "64px 64px",
                    gap: 56,
                }}
            >
                <div style={{ display: "flex", flexDirection: "column", width: 470 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                        {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse renders <img>, not next/image */}
                        <img src={markDataUri({ size: 52, id: "og" })} width={52} height={52} alt="" />
                        <span style={{ fontSize: 34, fontWeight: 700, letterSpacing: "-0.02em" }}>Quorum</span>
                    </div>
                    <div
                        style={{
                            marginTop: 64,
                            fontSize: 58,
                            fontWeight: 600,
                            lineHeight: 1.05,
                            letterSpacing: "-0.035em",
                        }}
                    >
                        Everyone arrives from somewhere different.
                    </div>
                    <div style={{ marginTop: 26, fontSize: 24, lineHeight: 1.45, color: "#6b6873" }}>
                        Trip planning that knows what it actually cost each person to be there.
                    </div>
                </div>

                <div
                    style={{
                        flex: 1,
                        display: "flex",
                        flexDirection: "column",
                        background: "#ffffff",
                        border: "1px solid #e7e5e0",
                        borderRadius: 16,
                        padding: "28px 30px",
                        boxShadow: "0 2px 6px rgba(38,36,31,0.06)",
                    }}
                >
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 17, color: "#6b6873" }}>
                        <span style={{ fontWeight: 600, color: "#1f1d24" }}>What the trip cost each person</span>
                        <span>Example trip</span>
                    </div>

                    <div style={{ display: "flex", flexDirection: "column", gap: 17, marginTop: 24 }}>
                        {m.burden.rows.map((r) => {
                            const width = 250 * (r.totalCents / max);
                            const seg = (cents: number) => Math.max(0, width * (cents / r.totalCents));
                            return (
                                <div key={r.person.membershipId} style={{ display: "flex", alignItems: "center", gap: 14 }}>
                                    <div
                                        style={{
                                            width: 30,
                                            height: 30,
                                            flexShrink: 0,
                                            borderRadius: 999,
                                            background: memberToneHex(r.person.colorIndex),
                                            display: "flex",
                                            alignItems: "center",
                                            justifyContent: "center",
                                            fontSize: 12,
                                            fontWeight: 600,
                                        }}
                                    >
                                        {initialsOf(r.person.displayName)}
                                    </div>
                                    <span style={{ width: 62, flexShrink: 0, fontSize: 18, fontWeight: 600 }}>{r.person.firstName}</span>
                                    <div style={{ display: "flex", width: 250, flexShrink: 0, height: 18 }}>
                                        <div style={{ width: seg(r.travelCents), background: "#3b2a91", borderRadius: "4px 0 0 4px" }} />
                                        <div style={{ width: seg(r.lodgingCents), background: "#7e68e6" }} />
                                        <div style={{ width: seg(r.sharedCents), background: "#cfc5fa", borderRadius: "0 4px 4px 0" }} />
                                    </div>
                                    <span style={{ marginLeft: "auto", fontSize: 18, fontWeight: 600 }}>
                                        {money(r.totalCents)}
                                    </span>
                                </div>
                            );
                        })}
                    </div>

                    <div
                        style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 18,
                            marginTop: "auto",
                            paddingTop: 20,
                            borderTop: "1px solid #e7e5e0",
                        }}
                    >
                        <span
                            style={{
                                background: "#5b3fd4",
                                color: "#ffffff",
                                borderRadius: 8,
                                padding: "7px 12px",
                                whiteSpace: "nowrap",
                                flexShrink: 0,
                                fontSize: 18,
                                fontWeight: 600,
                            }}
                        >
                            {`Everyone here · ${m.windowLabel}`}
                        </span>
                        {/* Satori needs display: flex on anything with more than one child. */}
                        <div style={{ display: "flex", flexDirection: "column", fontSize: 16, color: "#6b6873", lineHeight: 1.25 }}>
                            <span style={{ fontWeight: 700, fontSize: 20, color: "#1f1d24" }}>{money(m.cost.spreadCents)}</span>
                            <span>between the most and least</span>
                        </div>
                    </div>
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
