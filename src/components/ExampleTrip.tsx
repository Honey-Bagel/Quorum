"use client";

/**
 * The example-trip controls: the button on the empty trip list and the banner
 * on an example trip's overview. Client component importing only server
 * actions.
 */

import { useActionState } from "react";
import Link from "next/link";
import { CircleAlert, Compass, FlaskConical } from "lucide-react";
import {
    createExampleTrip,
    deleteExampleTrip,
    type ExampleState,
} from "@/app/trips/example-actions";

const EMPTY: ExampleState = {};

export function ExploreExampleButton() {
    const [state, formAction, pending] = useActionState(createExampleTrip, EMPTY);

    return (
        <form action={formAction} className="inline-flex flex-col items-center gap-2">
            <button type="submit" className="q-btn q-btn-secondary" disabled={pending}>
                <Compass size={18} strokeWidth={1.75} aria-hidden="true" />
                {pending ? "Setting up the example…" : "Explore an example trip"}
            </button>
            {state.error && (
                <p className="q-form-error" role="alert">
                    <CircleAlert size={15} strokeWidth={1.75} aria-hidden="true" />
                    {state.error}
                </p>
            )}
        </form>
    );
}

export function ExampleBanner({ tripId }: { tripId: string }) {
    const remove = deleteExampleTrip.bind(null, tripId);

    return (
        <div className="q-banner-info mb-6 flex-wrap items-center gap-3" role="status">
            <FlaskConical
                size={18}
                strokeWidth={1.75}
                className="shrink-0 text-[var(--text-muted)]"
                aria-hidden="true"
            />
            <span className="text-[14px] min-w-0 flex-1">
                <strong className="font-semibold">This is an example trip.</strong> The people,
                flights and expenses are made up, and every figure is computed from them. Add
                your own journey to see how it works.
            </span>
            <span className="flex flex-wrap gap-2">
                <form action={remove}>
                    <button type="submit" className="q-btn q-btn-secondary !py-2 !px-3 text-[13px]">
                        Delete example
                    </button>
                </form>
                <Link href="/trips/new" className="q-btn q-btn-primary !py-2 !px-3 text-[13px]">
                    Start your own trip
                </Link>
            </span>
        </div>
    );
}
