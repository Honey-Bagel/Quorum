/**
 * Create a trip.
 */

import { redirect } from "next/navigation";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import { timezoneOptions } from "@/lib/timezones";
import { NewTripForm } from "./NewTripForm";

export const metadata = { title: "New trip · Quorum" };

export default async function NewTripPage() {
    if (!(await getSessionUser())) redirect("/sign-in?next=/trips/new");

    return (
        <main id="main" className="q-app min-h-screen p-5 sm:p-8">
            <div className="mx-auto w-full max-w-[560px]">
                <Link
                    href="/trips"
                    className="q-caption inline-flex items-center gap-1 hover:text-[var(--text)] mb-4"
                >
                    <ChevronLeft size={16} strokeWidth={1.75} aria-hidden="true" />
                    All trips
                </Link>

                <h1 className="q-page-title">New trip</h1>
                <p className="q-caption mt-1.5 mb-7">
                    You will be the organizer. Invite everyone else once it exists.
                </p>

                <div className="q-card p-6">
                    <NewTripForm
                        timezones={timezoneOptions()}
                        defaultTimezone="America/Los_Angeles"
                    />
                </div>
            </div>
        </main>
    );
}
