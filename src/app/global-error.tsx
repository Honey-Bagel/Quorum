"use client";

/**
 * The root layout itself failed.
 *
 * Replaces the whole document, so it brings its own `<html>`, `<body>` and
 * stylesheet. Kept to the one component every other boundary uses.
 */

import "./globals.css";
import { ErrorState } from "@/components/ErrorState";

export default function GlobalError({
    error,
    retry,
}: {
    error: Error & { digest?: string };
    retry: () => void;
}) {
    return (
        <html lang="en">
            <body>
                <title>Something went wrong · Quorum</title>
                <main id="main" className="min-h-screen grid place-items-center p-5">
                    <ErrorState
                        digest={error.digest}
                        retry={retry}
                        homeHref="/"
                        homeLabel="Go to the home page"
                    />
                </main>
            </body>
        </html>
    );
}
