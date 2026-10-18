"use client";

/** Any page outside a trip that failed to render. */

import { ErrorState } from "@/components/ErrorState";

export default function RootError({
    error,
    retry,
}: {
    error: Error & { digest?: string };
    retry: () => void;
}) {
    return (
        <main id="main" className="min-h-screen grid place-items-center p-5">
            <ErrorState digest={error.digest} retry={retry} homeHref="/" homeLabel="Go to the home page" />
        </main>
    );
}
