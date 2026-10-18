"use client";

/**
 * What every error boundary renders.
 *
 * Names what happened and the two ways out — try again, or go somewhere that
 * works — in the app's own voice. Invariant 6: the state is an icon and words,
 * never a red box alone. The digest is shown small so a report can be matched
 * to the server log; the message itself is not, because in production it is a
 * generic string and in development it can leak internals.
 */

import Link from "next/link";
import { CloudOff } from "lucide-react";

export function ErrorState({
    title = "This page didn't load",
    detail = "Something went wrong on our side, not yours. Nothing you entered was lost.",
    digest,
    retry,
    homeHref = "/trips",
    homeLabel = "Go to your trips",
}: {
    title?: string;
    detail?: string;
    digest?: string;
    retry: () => void;
    homeHref?: string;
    homeLabel?: string;
}) {
    return (
        <div className="q-card p-7 sm:p-8 max-w-[480px] w-full mx-auto text-center" role="alert">
            <span className="mx-auto grid place-items-center w-11 h-11 rounded-full bg-[var(--warning-tint)] text-[var(--warning)]">
                <CloudOff size={22} strokeWidth={1.75} aria-hidden="true" />
            </span>
            <h1 className="text-[20px] font-semibold mt-4">{title}</h1>
            <p className="q-caption mt-2 max-w-[38ch] mx-auto">{detail}</p>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <button type="button" className="q-btn q-btn-primary" onClick={() => retry()}>
                    Try again
                </button>
                <Link href={homeHref} className="q-btn q-btn-secondary">
                    {homeLabel}
                </Link>
            </div>

            {digest && <p className="q-caption mt-5 text-[12px] tabular">Reference {digest}</p>}
        </div>
    );
}
