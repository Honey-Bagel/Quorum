/**
 * Sign in.
 *
 * Already-signed-in users are sent on rather than shown the form again.
 */

import Link from "next/link";
import { redirect } from "next/navigation";
import { CircleAlert } from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import { SignInForm } from "./SignInForm";

export const metadata = { title: "Sign in · Quorum" };

export default async function SignInPage({
    searchParams,
}: {
    searchParams: Promise<{ next?: string; error?: string }>;
}) {
    const { next, error } = await searchParams;

    if (await getSessionUser()) redirect(next && next.startsWith("/") ? next : "/trips");

    return (
        <div className="q-card p-7">
            <div className="q-wordmark mb-6 p-0">
                <span className="q-wordmark-badge" aria-hidden="true">
                    Q
                </span>
                <span className="q-wordmark-text">Quorum</span>
            </div>

            <h1 className="text-[22px] font-semibold tracking-[-0.01em]">Sign in</h1>
            <p className="q-caption mt-1.5 mb-6">
                Plan a trip where everyone arrives from somewhere different.
            </p>

            {error && (
                <p role="alert" className="q-form-error mb-5">
                    <CircleAlert size={16} strokeWidth={1.75} className="shrink-0 mt-px" aria-hidden="true" />
                    <span>{decodeURIComponent(error)}</span>
                </p>
            )}

            <SignInForm next={next} />

            <p className="q-caption mt-6">
                New here? Signing in creates your account.{" "}
                <Link href="/" className="underline hover:text-[var(--text)]">
                    What is Quorum?
                </Link>
            </p>
        </div>
    );
}
