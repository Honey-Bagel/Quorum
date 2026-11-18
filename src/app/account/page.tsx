/**
 * Account — profile, payment handles, notifications, data, deletion.
 *
 * Reachable from the trip list header and from the viewer's avatar in the trip
 * shell. `#notifications` is the anchor email footers link to.
 */

import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getSessionUser, requireUser } from "@/lib/auth";
import { timezoneOptions } from "@/lib/timezones";
import { AccountForms } from "./AccountForms";

export const metadata = { title: "Account · Quorum" };

export default async function AccountPage() {
    if (!(await getSessionUser())) redirect("/sign-in?next=/account");

    const user = await requireUser();

    return (
        <main id="main" className="q-app min-h-screen p-5 sm:p-8">
            <div className="mx-auto w-full max-w-[720px]">
                <Link href="/trips" className="q-btn q-btn-quiet !px-2 -ml-2 mb-4">
                    <ArrowLeft size={17} strokeWidth={1.75} aria-hidden="true" />
                    Your trips
                </Link>

                <h1 className="q-page-title">Account</h1>
                <p className="q-caption mt-1.5 mb-7">{user.email || "Signed in"}</p>

                <AccountForms
                    profile={{
                        displayName: user.displayName,
                        homeTimezone: user.homeTimezone,
                        venmoHandle: user.venmoHandle ?? "",
                        paypalHandle: user.paypalHandle ?? "",
                    }}
                    notifications={{
                        mentions: user.notifyMentions,
                        expenses: user.notifyExpenses,
                        tripUpdates: user.notifyTripUpdates,
                    }}
                    timezones={timezoneOptions()}
                />
            </div>
        </main>
    );
}
