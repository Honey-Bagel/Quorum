/**
 * The stage-aware overview's own pieces: the stage track under the title,
 * the stage card (what is true now and the one thing to do about it), and
 * the You card (your arrival, your cost, your money, your to-dos).
 *
 * Server components. Every string arrives preformatted in the destination
 * zone (invariant 2) and every figure is tabular (DESIGN.md).
 *
 * Invariant 6: the stage is a word on the track as well as a filled step;
 * every to-do is a sentence; money states are words, not a red or green.
 */

import Link from "next/link";
import {
    ArrowRight,
    Check,
    CircleDashed,
    Luggage,
    PlaneLanding,
    PlaneTakeoff,
    Receipt,
    type LucideIcon,
} from "lucide-react";
import { Avatar } from "@/components/Avatar";
import type { StageStep, TripStage } from "@/lib/stage";

/* --- Stage track --------------------------------------------------------- */

export function StageTrack({ steps }: { steps: StageStep[] }) {
    const current = steps.find((s) => s.state === "current");
    return (
        <ol className="q-stage-track" aria-label={`Trip stage: ${current?.label ?? ""}`}>
            {steps.map((s) => (
                <li key={s.id} className="q-stage-step" data-state={s.state}>
                    <span className="q-stage-dot" aria-hidden="true">
                        {s.state === "done" ? <Check size={11} strokeWidth={3} /> : null}
                    </span>
                    <span className="q-stage-label">
                        {s.label}
                        {s.state === "current" && <span className="q-sr-only"> (now)</span>}
                        {s.state === "done" && <span className="q-sr-only"> (done)</span>}
                    </span>
                </li>
            ))}
        </ol>
    );
}

/* --- Stage card ---------------------------------------------------------- */

export interface StageFact {
    label: string;
    value: string;
    /** Optional link the fact opens. */
    href?: string;
}

export interface StageCardModel {
    stage: TripStage;
    /** One sentence, the state of the trip in plain words. */
    headline: string;
    /** A second sentence: what it means, or what is next. */
    detail: string | null;
    facts: StageFact[];
    action: { href: string; label: string } | null;
    secondary: { href: string; label: string } | null;
    /** People to show, e.g. who has landed. Empty hides the row. */
    people: { name: string; colorIndex: number; note: string }[];
    peopleLabel: string | null;
}

const STAGE_TITLE: Record<TripStage, string> = {
    forming: "Getting the group together",
    booking: "Booking",
    "on-the-ground": "The trip is on",
    "wrap-up": "Wrapping up",
};

export function StageCard({ model }: { model: StageCardModel }) {
    // No label above the headline: the stage track names the stage, and the
    // headline is the heading. It says the state of the trip in words.
    return (
        <section className="q-card q-stage-card" aria-labelledby="stage-heading">
            <h2 id="stage-heading" className="q-stage-headline tabular">
                <span className="q-sr-only">{STAGE_TITLE[model.stage]}: </span>
                {model.headline}
            </h2>
            {model.detail && <p className="q-stage-detail tabular">{model.detail}</p>}

            {model.facts.length > 0 && (
                <dl className="q-stage-facts">
                    {model.facts.map((f) => (
                        <div key={f.label} className="q-stage-fact">
                            <dt>{f.label}</dt>
                            <dd className="tabular">
                                {f.href ? (
                                    <Link href={f.href} className="hover:underline underline-offset-4">
                                        {f.value}
                                    </Link>
                                ) : (
                                    f.value
                                )}
                            </dd>
                        </div>
                    ))}
                </dl>
            )}

            {model.people.length > 0 && (
                <div className="mt-5">
                    {model.peopleLabel && <p className="q-caption mb-2">{model.peopleLabel}</p>}
                    <ul className="flex flex-wrap gap-2">
                        {model.people.map((p) => (
                            <li key={p.name} className="q-person-pill">
                                <Avatar name={p.name} colorIndex={p.colorIndex} size="xs" decorative />
                                <span className="font-medium">{p.name}</span>
                                <span className="text-[var(--text-muted)] tabular">{p.note}</span>
                            </li>
                        ))}
                    </ul>
                </div>
            )}

            {(model.action || model.secondary) && (
                <div className="flex flex-wrap items-center gap-3 mt-6">
                    {model.action && (
                        <Link href={model.action.href} className="q-btn q-btn-primary">
                            {model.action.label}
                            <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
                        </Link>
                    )}
                    {model.secondary && (
                        <Link href={model.secondary.href} className="q-btn q-btn-secondary">
                            {model.secondary.label}
                        </Link>
                    )}
                </div>
            )}
        </section>
    );
}

/* --- You card ------------------------------------------------------------ */

export interface YouCardModel {
    tripId: string;
    name: string;
    colorIndex: number;
    commitmentLabel: string;
    arrive: { when: string; from: string | null } | null;
    leave: { when: string } | null;
    /** "$835.30", the viewer's total burden. */
    cost: string | null;
    /** "$706.83", the group average, for context, never judgement. */
    average: string | null;
    money: { text: string; kind: "owe" | "owed" | "square" | "none" };
    todos: { id: string; label: string; href: string }[];
}

export function YouCard({ model }: { model: YouCardModel }) {
    return (
        <section className="q-card p-5 flex flex-col" aria-labelledby="you-heading">
            <div className="flex items-center gap-3">
                <Avatar name={model.name} colorIndex={model.colorIndex} size="lg" decorative />
                <div className="min-w-0">
                    <h2 id="you-heading" className="q-card-title leading-tight">
                        You
                    </h2>
                    <p className="q-caption">{model.commitmentLabel}</p>
                </div>
            </div>

            <dl className="q-you-list mt-4">
                <YouRow icon={PlaneLanding} label="You arrive">
                    {model.arrive ? (
                        <>
                            {model.arrive.when}
                            {model.arrive.from && (
                                <span className="text-[var(--text-muted)]"> from {model.arrive.from}</span>
                            )}
                        </>
                    ) : (
                        <Link href={`/trips/${model.tripId}/journeys`} className="q-you-missing">
                            Not added yet
                        </Link>
                    )}
                </YouRow>
                <YouRow icon={PlaneTakeoff} label="You leave">
                    {model.leave ? (
                        model.leave.when
                    ) : (
                        <Link href={`/trips/${model.tripId}/journeys`} className="q-you-missing">
                            Not added yet
                        </Link>
                    )}
                </YouRow>
                <YouRow icon={Luggage} label="Your trip costs">
                    {model.cost ? (
                        <>
                            {model.cost}
                            {model.average && (
                                <span className="text-[var(--text-muted)]"> · group average {model.average}</span>
                            )}
                        </>
                    ) : (
                        <span className="text-[var(--text-muted)]">Nothing entered yet</span>
                    )}
                </YouRow>
                <YouRow icon={Receipt} label="Settle-up">
                    <Link
                        href={`/trips/${model.tripId}/balance`}
                        className="hover:underline underline-offset-4"
                        data-money={model.money.kind}
                    >
                        {model.money.text}
                    </Link>
                </YouRow>
            </dl>

            <div className="mt-5 pt-4 border-t border-[var(--border)]">
                {model.todos.length > 0 ? (
                    <>
                        <p className="text-[13px] font-semibold">
                            Left for you <span className="tabular text-[var(--text-muted)] font-normal">{model.todos.length}</span>
                        </p>
                        <ul className="flex flex-col gap-1 mt-2">
                            {model.todos.map((t) => (
                                <li key={t.id}>
                                    <Link href={t.href} className="q-todo">
                                        <CircleDashed size={15} strokeWidth={1.75} aria-hidden="true" />
                                        <span className="flex-1">{t.label}</span>
                                        <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </>
                ) : (
                    <p className="flex items-center gap-2 text-[13px] text-[var(--text-muted)]">
                        <Check size={15} strokeWidth={2} className="text-[var(--success)]" aria-hidden="true" />
                        Nothing left for you to do right now.
                    </p>
                )}
            </div>
        </section>
    );
}

function YouRow({
    icon: Icon,
    label,
    children,
}: {
    icon: LucideIcon;
    label: string;
    children: React.ReactNode;
}) {
    return (
        <div className="q-you-row">
            <dt>
                <Icon size={15} strokeWidth={1.75} aria-hidden="true" />
                {label}
            </dt>
            <dd className="tabular">{children}</dd>
        </div>
    );
}
