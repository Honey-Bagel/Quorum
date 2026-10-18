/**
 * The favicon, drawn from the same `markSvg` the app renders.
 *
 * On a white rounded tile rather than bare: the brand green alone nearly
 * vanishes on a dark browser tab strip.
 */

import { ImageResponse } from "next/og";
import { markDataUri } from "@/components/BrandMark";

export const size = { width: 32, height: 32 };
export const contentType = "image/png";

export default function Icon() {
    return new ImageResponse(
        (
            <div
                style={{
                    width: "100%",
                    height: "100%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    background: "#ffffff",
                    borderRadius: 7,
                }}
            >
                {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse renders <img>, not next/image */}
                <img src={markDataUri({ size: 28, id: "fav" })} width={28} height={28} alt="" />
            </div>
        ),
        size,
    );
}
