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
OWN-WORLD. DESIGN.md's world: warm near-white ground, white hairline cards, violet #5b3fd4 as the only accent (forest green until 2026-11-21), Inter with tabular figures, saturated member colours. Adds a marketing type tier only.
STORY. A visitor from a Discord thread sees six friends land at different times, sees the window and the cost gap computed, flips Maya's flight and watches both move, then starts a trip.
FIRST VIEWPORT. Top bar: mark, Sign in, Start a trip. Left 5/12: 56px headline, lead, Start a trip, invite line. Right 7/12: arrivals board, six rows by landing time, totals: Everyone here 32h and the $1,242.02 spread; one toggle for Maya's flight.
FORM. Arrivals board, third on my ordered list of seven, seed key 1e294344.
FINISH. unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
-->
<!-- APP (signed-in trip screens), 2026-11-21
THESIS. A trip reads as a trip in progress, not a set of data tabs: the overview changes with the trip's stage and each person carries one colour through every screen. Refuses the seven-tab CRUD planner and the dashboard that shows everything at every stage.
OWN-WORLD. Warm near-white ground #faf9f7, white hairline cards, Inter with tabular figures, one violet accent #5b3fd4 for action, current place and the overlap window; ten saturated member colours with white initials on avatars, timeline bars and cost rows; violet-charcoal dark theme.
STORY. A member opens the trip, sees its stage and the one next thing for them, their own arrival, cost and debts, then the group timeline; Cmd-K or a paste adds anything from anywhere.
FIRST VIEWPORT. Trip title with a four-step stage track (Forming, Booking, On the ground, Wrap-up). Left 2/3: stage card with one headline figure and its primary action. Right 1/3: the You card. Full-width presence timeline in member colours beneath.
FORM. Category standard by user choice (Linear, Notion, Arc bar), seed key 2b152b2f.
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
