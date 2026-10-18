"use client";

/**
 * A trip tab that failed to render.
 *
 * Sits inside the trip layout, so the sidebar and tab bar stay usable: the
 * reader can retry, or move to a section that does load.
 */

import { ErrorState } from "@/components/ErrorState";

export default function TripError({
    error,
    retry,
}: {
    error: Error & { digest?: string };
    retry: () => void;
}) {
    return (
        <div className="py-10 sm:py-16">
            <ErrorState
                title="This part of the trip didn't load"
                detail="The rest of the trip is still here. Try again, or pick another section."
                digest={error.digest}
                retry={retry}
            />
        </div>
    );
}
