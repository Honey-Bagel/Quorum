/**
 * Landing page.
 *
 * Signed-in users go straight to their trips; everyone else gets the pitch and
 * a way in. Replaces the week-1 scaffold status page, whose job — proving the
 * tokens and solvers were wired up — is now done by the test suite.
 */

import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";

export default async function Home() {
    if (await getSessionUser()) redirect("/trips");

    return (
        <main id="main" className="min-h-screen flex items-center justify-center p-5">
            <div className="w-full max-w-[560px]">
                <div className="q-wordmark p-0 mb-7">
                    <span className="q-wordmark-badge" aria-hidden="true">
                        Q
                    </span>
                    <span className="q-wordmark-text">Quorum</span>
                </div>

                <h1 className="text-[34px] leading-[1.15] font-semibold tracking-[-0.02em]">
                    Everyone arrives from somewhere different.
                </h1>

                <p className="text-[16px] text-[var(--text-muted)] mt-4 max-w-[46ch]">
                    Other tools split the bill evenly and call it fair. Quorum knows what it
                    actually cost each person to be there — and when everyone is genuinely in
                    the same place at the same time.
                </p>

                <div className="flex flex-wrap items-center gap-3 mt-8">
                    <Link href="/sign-in" className="q-btn q-btn-primary">
                        Get started
                    </Link>
                    <Link href="/sign-in" className="q-btn q-btn-secondary">
                        I have an invite
                    </Link>
                </div>
            </div>
        </main>
    );
}
