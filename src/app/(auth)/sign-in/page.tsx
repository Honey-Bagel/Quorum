/**
 * Sign in.
 *
 * Already-signed-in users are sent on rather than shown the form again.
 */

import Link from "next/link";
import { redirect } from "next/navigation";
import { CircleAlert } from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import { safeNext } from "@/lib/safe-next";
import { Wordmark } from "@/components/BrandMark";
import { SignInForm } from "./SignInForm";

export const metadata = { title: "Sign in · Quorum" };

export default async function SignInPage({
    searchParams,
}: {
    searchParams: Promise<{ next?: string; error?: string }>;
}) {
    const { next, error } = await searchParams;

    if (await getSessionUser()) redirect(safeNext(next));

    return (
        <div className="q-card p-7">
            <Link href="/" className="inline-flex mb-6 rounded-md" aria-label="Quorum home">
                <Wordmark />
            </Link>

            <h1 className="text-[22px] font-semibold tracking-[-0.01em]">Sign in</h1>
            <p className="q-caption mt-1.5 mb-6">
                Plan a trip where everyone arrives from somewhere different.
            </p>

            {error && (
                <p role="alert" className="q-form-error mb-5">
                    <CircleAlert size={16} strokeWidth={1.75} className="shrink-0 mt-px" aria-hidden="true" />
                    {/* Already decoded by Next. Decoding again threw on any
                        "%" in the message and turned the page into a 500. */}
                    <span>{error}</span>
                </p>
            )}

            <SignInForm next={next} />

            <p className="q-caption mt-6">
                New here? Signing in creates your account.{" "}
                <Link href="/" className="underline hover:text-[var(--text)]">
                    What is Quorum?
                </Link>
            </p>
            <p className="q-caption mt-2">
                By signing in you agree to the{" "}
                <Link href="/terms" className="underline hover:text-[var(--text)]">
                    Terms
                </Link>{" "}
                and{" "}
                <Link href="/privacy" className="underline hover:text-[var(--text)]">
                    Privacy Policy
                </Link>
                .
            </p>
        </div>
    );
}
