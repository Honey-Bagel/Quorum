/**
 * Web app manifest: lets phones install Quorum to the home screen. No service
 * worker; this is only the install metadata.
 *
 * Colours are the light-theme tokens from globals.css (`--primary`, `--ground`).
 * Icons are the generated icon routes (`icon.tsx`, `apple-icon.tsx`).
 */

import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
    return {
        name: "Quorum",
        short_name: "Quorum",
        description: "When your whole group is together, and what the trip cost each person.",
        start_url: "/trips",
        scope: "/",
        display: "standalone",
        background_color: "#faf9f6",
        theme_color: "#3f6034",
        icons: [
            { src: "/icon", sizes: "32x32", type: "image/png" },
            { src: "/apple-icon", sizes: "180x180", type: "image/png" },
        ],
    };
}
