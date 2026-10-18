/** The home-screen icon: the mark centred on the warm ground, iOS rounds the corners. */

import { ImageResponse } from "next/og";
import { markDataUri } from "@/components/BrandMark";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
    return new ImageResponse(
        (
            <div
                style={{
                    width: "100%",
                    height: "100%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    background: "#faf9f6",
                }}
            >
                {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse renders <img>, not next/image */}
                <img src={markDataUri({ size: 120, id: "apple" })} width={120} height={120} alt="" />
            </div>
        ),
        size,
    );
}
