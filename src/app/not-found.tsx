/**
 * Not found.
 *
 * Also what a non-member sees for a trip they are not in: the two render the
 * same on purpose, so a URL cannot be used to learn which trips exist. That is
 * why the copy allows for both, and why there are two ways out — "Your trips"
 * sends a signed-out visitor to sign in, so the home page is offered too.
 */

import Link from "next/link";
import { MapPinOff } from "lucide-react";
import { Wordmark } from "@/components/BrandMark";

export const metadata = { title: "Not found · Quorum" };

export default function NotFound() {
    return (
        <main id="main" className="min-h-screen grid place-items-center p-5">
            <div className="w-full max-w-[440px]">
                <Link href="/" className="inline-flex mb-6 rounded-md" aria-label="Quorum home">
                    <Wordmark />
                </Link>
                <div className="q-card p-7 text-center">
                    <span className="mx-auto grid place-items-center w-11 h-11 rounded-full bg-[var(--sidebar)] text-[var(--text-muted)]">
                        <MapPinOff size={22} strokeWidth={1.75} aria-hidden="true" />
                    </span>
                    <h1 className="text-[20px] font-semibold mt-4">Nothing here</h1>
                    <p className="q-caption mt-2 max-w-[36ch] mx-auto">
                        This page doesn&apos;t exist, or it belongs to a trip you&apos;re not
                        part of. If someone sent you a link, ask them for the invite link
                        instead.
                    </p>
                    <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                        <Link href="/trips" className="q-btn q-btn-primary">
                            Your trips
                        </Link>
                        <Link href="/" className="q-btn q-btn-secondary">
                            Home page
                        </Link>
                    </div>
                </div>
            </div>
        </main>
    );
}
