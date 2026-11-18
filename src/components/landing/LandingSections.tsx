/**
 * The landing page's sections below the hero.
 *
 * Every figure is read from an `ExampleModel` the real solvers produced; the
 * copy around a figure only says what the model already established (and
 * `example-trip.test.ts` pins those facts). No section draws an idea the
 * product cannot compute.
 */

import Link from "next/link";
import {
    Car,
    Check,
    CircleAlert,
    ClipboardPaste,
    Minus,
    UserMinus,
} from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { Wordmark } from "@/components/BrandMark";
import { PresenceTimeline } from "@/components/PresenceTimeline";
import { duration, inZone, money } from "@/lib/format";
import { EXAMPLE_TRIP, type ExampleModel } from "@/lib/example-trip";

/* --- Shared pieces ------------------------------------------------------- */

function SectionHead({ id, title, lead }: { id: string; title: string; lead: React.ReactNode }) {
    return (
        <div className="max-w-[640px]">
            <h2 id={id} className="q-section-title">
                {title}
            </h2>
            <p className="q-lead mt-4">{lead}</p>
        </div>
    );
}

const START = "/sign-in?next=/trips/new";

export function LandingHeader() {
    return (
        <header className="mx-auto w-full max-w-[1200px] px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
            <Link href="/" aria-label="Quorum home" className="rounded-md">
                <Wordmark />
            </Link>
            <nav aria-label="Account" className="flex items-center gap-1 sm:gap-2">
                <Link href="/sign-in" className="q-btn q-btn-quiet">
                    Sign in
                </Link>
                <Link href={START} className="q-btn q-btn-primary py-2 px-3.5">
                    Start a trip
                </Link>
            </nav>
        </header>
    );
}

/* --- Cost: two lenses on the same people ------------------------------- */

export function CostSection({ model }: { model: ExampleModel }) {
    const maya = model.burden.rows.find((r) => r.person.firstName === "Maya")!;
    const mayaEven = model.evenSplit.find((r) => r.person.firstName === "Maya")!;
    // One scale for both panels: the left one is visibly a fraction of the
    // right, which is the point.
    const max = Math.max(...model.burden.rows.map((r) => r.totalCents));
    const avgPct = (model.burden.averageCents / max) * 100;

    return (
        <section aria-labelledby="cost-title" className="scroll-mt-20" id="cost">
            <SectionHead
                id="cost-title"
                title="Split evenly, Maya got off lightest. She didn't."
                lead={
                    <>
                        She isn&apos;t in the Airbnb, so her share of what the group paid
                        together is <span className="tabular">{money(mayaEven.sharedCents)}</span>.
                        Count her flight from Manila and her own hotel, and the trip cost her{" "}
                        <span className="tabular text-[var(--text)] font-semibold">{money(maya.totalCents)}</span>,
                        more than anyone.
                    </>
                }
            />

            <div className="mt-10 grid gap-6 lg:grid-cols-2">
                <div className="q-card p-5 sm:p-6">
                    <h3 className="q-card-title">What a split-the-bill app sees</h3>
                    <p className="q-caption mt-1">Only the costs someone entered as shared.</p>
                    <ul className="mt-5 space-y-1" aria-label="Shared costs only, per person">
                        {model.evenSplit.map((r) => (
                            <LensRow
                                key={r.person.membershipId}
                                name={r.person.firstName}
                                displayName={r.person.displayName}
                                colorIndex={r.person.colorIndex}
                                figure={money(r.sharedCents)}
                                label={`${r.person.firstName}: ${money(r.sharedCents)} of shared costs`}
                                segments={[{ cls: "q-burden-shared", pct: (r.sharedCents / max) * 100 }]}
                            />
                        ))}
                    </ul>
                </div>

                <div className="q-card p-5 sm:p-6">
                    <h3 className="q-card-title">What it actually cost</h3>
                    <ul className="flex flex-wrap gap-x-4 gap-y-1 mt-1.5" aria-label="Chart legend">
                        <Legend tone="var(--burden-travel)" label="Getting there" />
                        <Legend tone="var(--burden-lodging)" label="Own lodging" />
                        <Legend tone="var(--burden-shared)" label="Shared" />
                    </ul>
                    <div className="relative mt-5">
                        <div
                            className="q-average-line"
                            style={{ left: `calc(104px + (100% - 104px - 92px) * ${avgPct / 100})` }}
                            aria-hidden="true"
                        />
                        <ul className="space-y-1" aria-label="Total cost per person">
                            {model.burden.rows.map((r) => (
                                <LensRow
                                    key={r.person.membershipId}
                                    name={r.person.firstName}
                                    displayName={r.person.displayName}
                                    colorIndex={r.person.colorIndex}
                                    figure={money(r.totalCents)}
                                    label={`${r.person.firstName}: ${money(r.totalCents)} in total — ${money(r.travelCents)} getting there, ${money(r.lodgingCents)} own lodging, ${money(r.sharedCents)} shared`}
                                    segments={[
                                        { cls: "q-burden-travel", pct: (r.travelCents / max) * 100 },
                                        { cls: "q-burden-lodging", pct: (r.lodgingCents / max) * 100 },
                                        { cls: "q-burden-shared", pct: (r.sharedCents / max) * 100 },
                                    ]}
                                />
                            ))}
                        </ul>
                    </div>
                    <p className="q-caption mt-3 tabular">
                        Dashed line: the average, {money(model.burden.averageCents)}
                    </p>
                </div>
            </div>

            <p className="q-caption mt-5 max-w-[640px]">
                Quorum doesn&apos;t decide what&apos;s fair. It shows the gap, and if the group
                wants to, it can shift who carries the shared costs, with a preview of the
                result before anything changes.
            </p>
        </section>
    );
}

function LensRow({
    name,
    displayName,
    colorIndex,
    figure,
    label,
    segments,
}: {
    name: string;
    /** Full name, so the avatar shows real initials ("SO", not "SA"). */
    displayName: string;
    colorIndex: number;
    figure: string;
    label: string;
    segments: { cls: string; pct: number }[];
}) {
    const total = segments.reduce((s, x) => s + x.pct, 0);
    return (
        <li className="grid grid-cols-[104px_1fr_92px] items-center gap-0 py-1.5">
            <span className="flex items-center gap-2.5 min-w-0">
                <Avatar name={displayName} colorIndex={colorIndex} size="sm" decorative />
                <span className="text-[14px] font-medium truncate">{name}</span>
            </span>
            <span className="block" role="img" aria-label={label}>
                <span className="q-burden-track" style={{ width: `${Math.max(total, 0.6)}%` }}>
                    {segments.map((s) => (
                        <span
                            key={s.cls}
                            className={`q-burden-seg ${s.cls}`}
                            style={{ width: total > 0 ? `${(s.pct / total) * 100}%` : 0 }}
                        />
                    ))}
                </span>
            </span>
            <span className="text-right text-[14px] font-semibold tabular">{figure}</span>
        </li>
    );
}

function Legend({ tone, label }: { tone: string; label: string }) {
    return (
        <li className="flex items-center gap-2 text-[13px]">
            <span className="q-legend-dot" style={{ background: tone }} aria-hidden="true" />
            {label}
        </li>
    );
}

/* --- Window -------------------------------------------------------------- */

/**
 * The window section for one version of the trip. Rendered once per version
 * on the server; `ByVariant` mounts the one the hero's toggle is showing.
 * `shrinkFrom` is the version before Maya rebooked, when there is one, and
 * produces the shrink warning.
 */
export function WindowSection({ model, shrinkFrom }: { model: ExampleModel; shrinkFrom?: ExampleModel }) {
    const gate = model.dropOne.find((d) => d.isConstraint);
    const pickup = model.pickups[0];
    const mayaLeaves = model.board.find((r) => r.firstName === "Maya")?.leaves;

    return (
        <section aria-labelledby="window-title">
            <SectionHead
                id="window-title"
                title="When is everyone actually there?"
                lead="Quorum works it out from each person's real arrival and departure, on the destination's clock, and says so the moment a change cuts into it."
            />
            <p className="q-caption mt-3 tabular">
                Showing Maya on the {mayaLeaves} flight home.{" "}
                <a href="#board-heading" className="underline underline-offset-4 hover:text-[var(--text)]">
                    Change it on the board above
                </a>
            </p>

            <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(280px,1fr)] items-start">
                <PresenceTimeline model={model.timeline} timezoneLabel={EXAMPLE_TRIP.zoneLabel} />

                <ul className="q-card divide-y divide-[var(--border)]" aria-label="What Quorum noticed">
                    {shrinkFrom && (
                        <Finding icon={<CircleAlert size={18} strokeWidth={1.75} aria-hidden="true" />} tone="warning">
                            Maya&apos;s new flight cuts the full-group window from{" "}
                            <span className="tabular">{shrinkFrom.windowLabel}</span> to{" "}
                            <span className="tabular">{model.windowLabel}</span>.
                        </Finding>
                    )}
                    {gate?.without && (
                        <Finding icon={<UserMinus size={18} strokeWidth={1.75} aria-hidden="true" />}>
                            {gate.displayName.split(" ")[0]} sets one end of the window. Without them
                            the group would have{" "}
                            <span className="tabular font-semibold">{duration(gate.without.hours)}</span>.
                        </Finding>
                    )}
                    {pickup && (
                        <Finding icon={<Car size={18} strokeWidth={1.75} aria-hidden="true" />}>
                            {pickup.memberNames.join(" and ")} land at {pickup.location} within{" "}
                            <span className="tabular">{pickup.spanMinutes} min</span> of each other,{" "}
                            <span className="tabular">
                                {inZone(pickup.startsAt, EXAMPLE_TRIP.timezone, "h:mmaaa")}–
                                {inZone(pickup.endsAt, EXAMPLE_TRIP.timezone, "h:mmaaa")}
                            </span>
                            . One ride from the airport.
                        </Finding>
                    )}
                </ul>
            </div>
        </section>
    );
}

function Finding({
    icon,
    tone,
    children,
}: {
    icon: React.ReactNode;
    tone?: "warning";
    children: React.ReactNode;
}) {
    return (
        <li className="flex gap-3 p-5 text-[14px] leading-relaxed">
            <span
                className={`mt-0.5 shrink-0 ${tone === "warning" ? "text-[var(--warning)]" : "text-[var(--primary)]"}`}
            >
                {icon}
            </span>
            <span className={tone === "warning" ? "text-[var(--warning)] font-medium" : undefined}>
                {children}
            </span>
        </li>
    );
}

/* --- Pledges ------------------------------------------------------------- */

export function PledgeSection({ model }: { model: ExampleModel }) {
    const q = model.quorum;

    return (
        <section aria-labelledby="pledge-title" className="grid gap-10 lg:grid-cols-2 lg:items-center">
            <SectionHead
                id="pledge-title"
                title="Nobody wants to book first."
                lead={`Each person can pledge “I'll book if ${model.viewerPledge} others do.” Quorum counts the pledges without showing who is waiting on whom, and when enough line up, everyone is told to book at the same time.`}
            />

            <div className="q-card p-5 sm:p-6 max-w-[440px] w-full lg:justify-self-end">
                <p className="q-stat-label">Quorum</p>
                {q.met && q.bindingThreshold !== null ? (
                    <>
                        <p className="q-stat-figure mt-2.5 tabular">
                            {q.setSize} <span className="font-normal text-[var(--text-muted)]">people in</span>
                        </p>
                        <p className="q-caption mt-1.5 flex items-center gap-1.5 text-[var(--success)] font-medium tabular">
                            <Check size={15} strokeWidth={2} aria-hidden="true" />
                            {q.bindingThreshold} needed. Everyone gets the go to book.
                        </p>
                    </>
                ) : null}
                <p className="q-caption mt-1 tabular">
                    {q.committedCount} booked · {q.pledgeCount} pledged · {q.interestedCount} interested
                </p>

                <div className="mt-4 pt-4 border-t border-[var(--border)] flex items-center gap-3">
                    <Avatar name="Alex Lee" colorIndex={3} size="sm" decorative />
                    <p className="text-[13px]">
                        <span className="font-semibold">Alex sees only their own pledge:</span>{" "}
                        <span className="tabular">book if {model.viewerPledge} others do</span>, met.
                    </p>
                </div>
            </div>
        </section>
    );
}

/* --- What each tool can see ---------------------------------------------- */

type Cell = { yes: boolean; text: string };
const y = (text: string): Cell => ({ yes: true, text });
const n = (text: string): Cell => ({ yes: false, text });

const TOOLS = ["Group chat", "Spreadsheet", "Split-the-bill app", "Quorum"] as const;
const ROWS: { question: string; cells: Cell[] }[] = [
    {
        question: "Each person's own flight, train or gas",
        cells: [n("No"), n("If someone keeps it up"), n("Only if entered as shared"), y("Yes, per person")],
    },
    {
        question: "When the whole group is there at once",
        cells: [n("No"), n("Worked out by hand"), n("No"), y("Computed, with warnings")],
    },
    {
        question: "Who will commit, without naming who's unsure",
        cells: [n("No"), n("No"), n("No"), y("Pledge counts")],
    },
    {
        question: "Fewest payments to settle up",
        cells: [n("No"), n("Worked out by hand"), y("Yes"), y("Yes")],
    },
    {
        question: "Decisions that outlive the thread",
        cells: [n("Scrolls away"), y("Yes"), n("Expenses only"), y("Yes")],
    },
];

export function ToolsSection() {
    return (
        <section aria-labelledby="tools-title">
            <SectionHead
                id="tools-title"
                title="What each tool can see"
                lead="Most groups run a trip across three of these. Each one knows part of it."
            />

            {/* Phone: one question per block, Quorum's answer first. A five-
                column table at 390px is a sideways scroll nobody finishes. */}
            <ul className="mt-8 q-card divide-y divide-[var(--border)] sm:hidden">
                {ROWS.map((row) => (
                    <li key={row.question} className="p-4">
                        <p className="font-medium">{row.question}</p>
                        <p className="mt-2 flex items-start gap-1.5 text-[14px] text-[var(--primary)] font-medium">
                            <Check size={15} strokeWidth={2} className="mt-0.5 shrink-0" aria-hidden="true" />
                            Quorum: {row.cells[3].text}
                        </p>
                        <ul className="mt-1.5 space-y-0.5">
                            {TOOLS.slice(0, 3).map((t, i) => (
                                <li key={t} className="q-caption">
                                    {t}: {row.cells[i].text}
                                </li>
                            ))}
                        </ul>
                    </li>
                ))}
            </ul>

            <div className="mt-10 q-card overflow-x-auto hidden sm:block">
                <table className="w-full min-w-[680px] text-[14px]">
                    <thead>
                        <tr className="border-b border-[var(--border)]">
                            <th scope="col" className="q-th p-4 pl-5 w-[30%]">
                                <span className="q-sr-only">Question</span>
                            </th>
                            {TOOLS.map((t) => (
                                <th
                                    key={t}
                                    scope="col"
                                    className={`q-th p-4 ${t === "Quorum" ? "text-[var(--primary)]" : ""}`}
                                >
                                    {t}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {ROWS.map((row) => (
                            <tr key={row.question} className="border-b border-[var(--border)] last:border-b-0">
                                <th scope="row" className="p-4 pl-5 text-left font-medium">
                                    {row.question}
                                </th>
                                {row.cells.map((c, i) => (
                                    <td
                                        key={TOOLS[i]}
                                        className={`p-4 align-top ${i === 3 ? "bg-[var(--primary-tint)]/50" : ""}`}
                                    >
                                        <span
                                            className={`inline-flex items-start gap-1.5 ${c.yes ? "" : "text-[var(--text-muted)]"}`}
                                        >
                                            {c.yes ? (
                                                <Check size={15} strokeWidth={2} className="mt-0.5 shrink-0 text-[var(--primary)]" aria-hidden="true" />
                                            ) : (
                                                <Minus size={15} strokeWidth={2} className="mt-0.5 shrink-0" aria-hidden="true" />
                                            )}
                                            {c.text}
                                        </span>
                                    </td>
                                ))}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </section>
    );
}

/* --- How the group already works ---------------------------------------- */

export function WorksSection() {
    return (
        <section aria-labelledby="works-title" className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:items-center">
            <div>
                <h2 id="works-title" className="q-section-title">
                    Paste the confirmation email.
                </h2>
                <p className="q-lead mt-4 max-w-[520px]">
                    Quorum reads the carrier, times, airport and fare out of it. Anything it
                    isn&apos;t sure about is flagged, and nothing is saved until a person has
                    checked it.
                </p>
                <p className="q-caption mt-5 max-w-[520px]">
                    Everyone signs in with Discord or a one-time email link, and the plans
                    the group confirms export straight to their calendars.
                </p>
            </div>

            <div className="q-card p-5 sm:p-6" aria-label="Example: fields read from a pasted confirmation">
                <p className="q-caption flex items-center gap-1.5">
                    <ClipboardPaste size={15} strokeWidth={1.75} aria-hidden="true" />
                    Example, read from Alex&apos;s pasted United email
                </p>
                <dl className="mt-4 grid gap-3 sm:grid-cols-2">
                    <Parsed label="Carrier" value="United" />
                    <Parsed label="From" value="ORD, Chicago O'Hare" />
                    <Parsed label="Lands" value="Fri 13 Nov, 9:15am PST" tabular />
                    <Parsed label="Fare" value="$412.00" tabular />
                    <Parsed
                        label="Confirmation code"
                        value="K7Q2XM"
                        flag="Two codes in the email. Check this one."
                    />
                </dl>
            </div>
        </section>
    );
}

function Parsed({
    label,
    value,
    flag,
    tabular,
}: {
    label: string;
    value: string;
    flag?: string;
    tabular?: boolean;
}) {
    return (
        <div className={flag ? "sm:col-span-2" : undefined}>
            <dt className="q-label">{label}</dt>
            <dd className="mt-1.5">
                <span
                    className={`q-input block ${flag ? "q-input-warning" : ""} ${tabular ? "tabular" : ""}`}
                >
                    {value}
                </span>
                {flag && (
                    <span className="mt-1.5 flex items-center gap-1.5 text-[13px] font-medium text-[var(--warning)]">
                        <CircleAlert size={14} strokeWidth={1.75} aria-hidden="true" />
                        {flag}
                    </span>
                )}
            </dd>
        </div>
    );
}

/* --- Close --------------------------------------------------------------- */

export function CloseSection() {
    return (
        <section aria-labelledby="close-title" className="text-center">
            <h2 id="close-title" className="q-display">
                Do we have quorum yet?
            </h2>
            <p className="q-lead mt-4 mx-auto max-w-[520px]">
                Start the trip, drop the link in your group chat, and find out.
            </p>
            <Link href={START} className="q-btn q-btn-primary mt-8 px-5 py-3 text-[15px]">
                Start a trip
            </Link>
        </section>
    );
}

export function LandingFooter() {
    return (
        <footer className="border-t border-[var(--border)]">
            <div className="mx-auto w-full max-w-[1200px] px-4 sm:px-8 py-8 flex flex-wrap items-center justify-between gap-4">
                <Wordmark size="sm" />
                <nav aria-label="Footer" className="flex items-center gap-5">
                    <Link href="/privacy" className="q-caption hover:text-[var(--text)] underline-offset-4 hover:underline">
                        Privacy
                    </Link>
                    <Link href="/terms" className="q-caption hover:text-[var(--text)] underline-offset-4 hover:underline">
                        Terms
                    </Link>
                    <Link href="/sign-in" className="q-caption hover:text-[var(--text)] underline-offset-4 hover:underline">
                        Sign in
                    </Link>
                </nav>
            </div>
        </footer>
    );
}
