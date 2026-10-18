import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
    title: "Quorum",
    description:
        "Trip coordination for groups arriving from different places. Knows what it actually cost each person to be there.",
};

export default function RootLayout({
    children,
}: Readonly<{ children: React.ReactNode }>) {
    return (
        <html lang="en">
            <body>
                <a href="#main" className="q-skip-link">
                    Skip to content
                </a>
                {children}
            </body>
        </html>
    );
}
