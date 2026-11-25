"use client";

/**
 * The onboarding checklist card. Client component: it owns the per-viewer
 * dismissal, kept in localStorage (every access wrapped in try/catch, and the
 * card simply stays visible when storage is unavailable).
 *
 * Imports only types from `@/lib/checklist`, which is pure.
 *
 * Phone: the single most important incomplete step is shown on its own, and
 * the rest sit behind "All steps". Larger screens show the whole list.
 * Invariant 6: every step says "Done" or "To do" in words beside its icon.
 */

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { ArrowRight, Check, Circle, X } from "lucide-react";
import type { Checklist, ChecklistStep } from "@/lib/checklist";

const EVENT = "quorum:onboarding-dismissed";

function keyFor(tripId: string, userId: string) {
    return `quorum:onboarding-dismissed:${tripId}:${userId}`;
}

function subscribe(callback: () => void) {
    window.addEventListener("storage", callback);
    window.addEventListener(EVENT, callback);
    return () => {
        window.removeEventListener("storage", callback);
        window.removeEventListener(EVENT, callback);
    };
}

function readDismissed(key: string): boolean {
    try {
        return window.localStorage.getItem(key) === "1";
    } catch {
        return false;
    }
}

function writeDismissed(key: string) {
    try {
        window.localStorage.setItem(key, "1");
    } catch {
        // Storage blocked: the card reappears next visit, which is acceptable.
    }
    window.dispatchEvent(new Event(EVENT));
}

export function OnboardingCard({
    tripId,
    userId,
    checklist,
}: {
    tripId: string;
    userId: string;
    checklist: Checklist;
}) {
    const key = keyFor(tripId, userId);
    const dismissed = useSyncExternalStore(
        subscribe,
        () => readDismissed(key),
        () => false,
    );

    const { next } = checklist;
    if (dismissed || !next) return null;

    const rest = checklist.steps.filter((s) => s.id !== next.id);
    const remaining = checklist.total - checklist.doneCount;

    // Nearly done: a full card listing six finished steps was taking the top
    // of the overview to say one thing. One line says it.
    if (remaining <= 2) {
        return (
            <section className="q-setup-strip mb-6" aria-labelledby="onboarding-heading">
                <h2 id="onboarding-heading" className="font-semibold shrink-0">
                    Setup{" "}
                    <span className="font-normal text-[var(--text-muted)] tabular max-sm:hidden">
                        {checklist.doneCount} of {checklist.total} done
                    </span>
                </h2>
                <span className="text-[var(--text-muted)] shrink-0 max-sm:hidden">
                    {remaining === 1 ? "Last step:" : "Next:"}
                </span>
                <Link href={next.href} className="font-semibold text-[var(--primary)] inline-flex items-center gap-1.5 min-w-0 hover:underline underline-offset-4">
                    <span className="truncate">{next.label}</span>
                    <ArrowRight size={15} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
                </Link>
                {next.scope === "organizer" && (
                    <span className="q-caption shrink-0 max-sm:hidden">Organizer</span>
                )}
                <button
                    type="button"
                    className="q-btn q-btn-quiet !p-1.5 ml-auto"
                    onClick={() => writeDismissed(key)}
                    title="Hide setup"
                >
                    <X size={16} strokeWidth={1.75} aria-hidden="true" />
                    <span className="q-sr-only">Hide setup</span>
                </button>
            </section>
        );
    }

    return (
        <section className="q-card p-5 mb-6" aria-labelledby="onboarding-heading">
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <h2 id="onboarding-heading" className="q-card-title">
                        Get this trip set up
                    </h2>
                    <p className="q-caption mt-1 tabular">
                        {checklist.doneCount} of {checklist.total} done
                    </p>
                </div>
                <button
                    type="button"
                    className="q-btn q-btn-quiet !p-2 shrink-0"
                    onClick={() => writeDismissed(key)}
                    title="Hide this checklist"
                >
                    <X size={17} strokeWidth={1.75} aria-hidden="true" />
                    <span className="q-sr-only">Hide this checklist</span>
                </button>
            </div>

            <div className="mt-4 rounded-lg border border-[var(--primary-line)] bg-[var(--primary-tint)] p-4">
                <p className="q-caption">Next</p>
                <p className="font-semibold mt-0.5">{next.label}</p>
                <p className="q-caption mt-1">{next.hint}</p>
                <Link href={next.href} className="q-btn q-btn-primary !py-2 !px-3 text-[13px] mt-3">
                    {next.label}
                    <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
                </Link>
            </div>

            {/* Wide screens: everything, in order. */}
            <ul className="hidden sm:flex flex-col gap-2 mt-4">
                {checklist.steps.map((s) => (
                    <StepRow key={s.id} step={s} />
                ))}
            </ul>

            {/* Phones: the rest, tucked away. */}
            <details className="sm:hidden mt-4">
                <summary className="q-caption cursor-pointer select-none">All steps</summary>
                <ul className="flex flex-col gap-2 mt-3">
                    {rest.map((s) => (
                        <StepRow key={s.id} step={s} />
                    ))}
                </ul>
            </details>
        </section>
    );
}

function StepRow({ step }: { step: ChecklistStep }) {
    return (
        <li className="flex items-center gap-2.5 text-[14px]">
            {step.done ? (
                <Check
                    size={16}
                    strokeWidth={2}
                    className="text-[var(--success)] shrink-0"
                    aria-hidden="true"
                />
            ) : (
                <Circle
                    size={16}
                    strokeWidth={1.75}
                    className="text-[var(--text-muted)] shrink-0"
                    aria-hidden="true"
                />
            )}
            {step.done ? (
                <span className="text-[var(--text-muted)]">{step.label}</span>
            ) : (
                <Link href={step.href} className="hover:underline underline-offset-4">
                    {step.label}
                </Link>
            )}
            <span className="q-caption ml-auto shrink-0">
                {step.done ? "Done" : step.scope === "organizer" ? "Organizer · To do" : "To do"}
            </span>
        </li>
    );
}
