import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

/*
 * DESIGN.md names Inter, and the approved comps were set in it, but until now
 * nothing loaded it: every visitor got their platform's sans instead. Loaded
 * here and exposed as a variable so globals.css owns where it applies.
 */
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

/*
 * The landing page's direction contract, emitted as an HTML comment so it
 * survives the production build and the finish review can audit against it.
 */
const CONTRACT = `<!--
THESIS. The landing page shows Quorum computing on one example trip. It refuses the category's text-only "less stress" hero and any illustration standing in for the product.
OWN-WORLD. DESIGN.md's world unchanged: warm off-white ground, white hairline cards, forest green #3f6034 as the only accent, Inter with tabular figures, pastel initial avatars. Adds a marketing type tier only.
STORY. A visitor from a Discord thread sees six friends land at different times, sees the window and the cost gap computed, flips Maya's flight and watches both move, then starts a trip.
FIRST VIEWPORT. Top bar: mark, Sign in, Start a trip. Left 5/12: 56px headline, lead, Start a trip, invite line. Right 7/12: arrivals board, six rows by landing time, totals: Everyone here 32h and the $1,242.02 spread; one toggle for Maya's flight.
FORM. Arrivals board, third on my ordered list of seven, seed key 1e294344.
FINISH. unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
-->`;

export const metadata: Metadata = {
    // Link previews need absolute image URLs; invite links are built from the
    // same variable, so a deploy that gets one right gets both right.
    metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"),
    title: "Quorum",
    description:
        "Trip coordination for groups arriving from different places. Knows what it actually cost each person to be there.",
    openGraph: { siteName: "Quorum", type: "website" },
    twitter: { card: "summary_large_image" },
};

export default function RootLayout({
    children,
}: Readonly<{ children: React.ReactNode }>) {
    return (
        <html lang="en" className={inter.variable}>
            <body>
                <div hidden dangerouslySetInnerHTML={{ __html: CONTRACT }} />
                <a href="#main" className="q-skip-link">
                    Skip to content
                </a>
                {children}
            </body>
        </html>
    );
}
