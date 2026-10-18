"use client";

/**
 * Chat — phase 4, matching mockups/chat.html.
 *
 * The comp's header names three components and all three are here:
 * `ChatThread` (bubbles, system cards, embedded item cards), `ChatComposer`,
 * and `ChatRail` (members, quick links). On phone the rail becomes its own tab
 * through `q-segmented`, exactly as the comp's `#rail` tabpanel does.
 *
 * This component owns the tab state because the segmented control and both
 * panels are siblings, and it owns the poll because the thread is the thing
 * being refreshed.
 *
 * POLLING, NOT REALTIME. Design doc § 5 puts real-time collaboration out of
 * scope and invariant 7 forbids browser-side `supabase.from(...)`, which rules
 * out Supabase Realtime for data. This calls `router.refresh()` on an
 * interval, which re-runs the server component and its membership guard —
 * strictly better than a client subscription for access control, and a
 * deliberate ceiling rather than an unfinished feature.
 *
 * Invariant 6: a system card is marked by its icon, its heading and its
 * placement, not by colour. Presence in the rail is text with the dot as a
 * redundant cue, which is what the comp's own comment insists on.
 *
 * Invariant 2: no zone logic here. Every timestamp arrives pre-formatted.
 */

import { useActionState, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
    Calendar,
    CalendarCheck,
    Check,
    CircleAlert,
    Receipt,
    Scale,
    Send,
    TriangleAlert,
    UserCheck,
    Users,
    type LucideIcon,
} from "lucide-react";
import { Avatar } from "@/components/Avatar";
import {
    sendMessage,
    type MessageFormState,
} from "@/app/trips/[tripId]/chat/actions";
import type { SystemKind } from "@/lib/messages";

const EMPTY: MessageFormState = {};

/** How often the thread re-reads. Polling, by design — see the note above. */
const POLL_MS = 15_000;

export interface ChatMessageView {
    id: string;
    body: string;
    systemKind: SystemKind | null;
    authorName: string | null;
    authorFirstName: string | null;
    authorColorIndex: number;
    isMine: boolean;
    /** "7:42pm", or "Thu 24 Oct, 7:42pm" for an older message. */
    time: string;
    dayKey: string;
    dayLabel: string;
    ref: {
        kind: "activity";
        id: string;
        title: string;
        meta: string;
        goingCount: number;
    } | null;
}

export interface ChatMemberView {
    displayName: string;
    firstName: string;
    colorIndex: number;
    isViewer: boolean;
    commitmentState: "interested" | "pledged" | "committed" | "out";
}

type Tab = "thread" | "rail";

export function ChatScreen({
    tripId,
    messages,
    hasMore,
    olderThan,
    todayKey,
    members,
}: {
    tripId: string;
    messages: ChatMessageView[];
    hasMore: boolean;
    olderThan: string | null;
    todayKey: string;
    members: ChatMemberView[];
}) {
    const [tab, setTab] = useState<Tab>("thread");
    const router = useRouter();

    // The poll. `router.refresh()` re-runs the server component, which re-runs
    // `requireMembership` — so access is re-checked on every refresh rather
    // than trusted from the first render.
    useEffect(() => {
        const id = setInterval(() => router.refresh(), POLL_MS);
        return () => clearInterval(id);
    }, [router]);

    return (
        <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <h1 className="q-page-title">Chat</h1>
                    <p className="q-caption mt-1.5">
                        Decisions live in the trip&apos;s own screens. This is where the group
                        talks about them.
                    </p>
                </div>
            </div>

            {/* Phone-only tabs: the rail becomes its own tab. */}
            <div
                className="q-segmented w-full lg:hidden"
                role="tablist"
                aria-label="Chat sections"
            >
                <button
                    type="button"
                    className="q-segmented-btn flex-1"
                    role="tab"
                    aria-selected={tab === "thread"}
                    aria-controls="chat-thread"
                    id="tab-thread"
                    onClick={() => setTab("thread")}
                >
                    Thread
                </button>
                <button
                    type="button"
                    className="q-segmented-btn flex-1"
                    role="tab"
                    aria-selected={tab === "rail"}
                    aria-controls="chat-rail"
                    id="tab-rail"
                    onClick={() => setTab("rail")}
                >
                    Members
                </button>
            </div>

            <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(300px,360px)]">
                <ChatThread
                    tripId={tripId}
                    messages={messages}
                    hasMore={hasMore}
                    olderThan={olderThan}
                    todayKey={todayKey}
                    memberCount={members.length}
                    hidden={tab !== "thread"}
                />

                <ChatRail tripId={tripId} members={members} hidden={tab !== "rail"} />
            </div>
        </div>
    );
}

/* --- ChatThread ---------------------------------------------------------- */

function ChatThread({
    tripId,
    messages,
    hasMore,
    olderThan,
    todayKey,
    memberCount,
    hidden,
}: {
    tripId: string;
    messages: ChatMessageView[];
    hasMore: boolean;
    olderThan: string | null;
    todayKey: string;
    memberCount: number;
    hidden: boolean;
}) {
    const scroller = useRef<HTMLDivElement>(null);

    // Stick to the bottom as new messages arrive, which is what a thread does.
    // Keyed on the newest id so it only fires when the thread actually
    // changed, not on every render.
    const newestId = messages[messages.length - 1]?.id ?? "";
    useEffect(() => {
        const el = scroller.current;
        if (el) el.scrollTop = el.scrollHeight;
    }, [newestId]);

    return (
        <section
            className={`q-card flex flex-col min-h-[70vh] lg:h-[calc(100vh-220px)] ${
                hidden ? "hidden lg:flex" : "flex"
            }`}
            id="chat-thread"
            role="tabpanel"
            aria-labelledby="tab-thread"
            aria-label="Trip chat"
        >
            <div className="flex items-center gap-4 px-5 py-4 border-b border-[var(--border)]">
                <div className="flex-1 min-w-0">
                    <h2 className="q-card-title">Trip chat</h2>
                    <p className="q-caption mt-0.5 tabular">
                        {memberCount} {memberCount === 1 ? "member" : "members"} ·{" "}
                        {messages.length} {messages.length === 1 ? "message" : "messages"}
                    </p>
                </div>
                <span className="q-btn q-btn-quiet !py-2 !px-2.5 gap-1.5 pointer-events-none">
                    <Users size={18} strokeWidth={1.75} aria-hidden="true" />
                    <span className="text-[14px] tabular">{memberCount}</span>
                    <span className="q-sr-only">members on this trip</span>
                </span>
            </div>

            <div ref={scroller} className="flex-1 overflow-y-auto p-5 flex flex-col gap-5">
                {hasMore && olderThan && (
                    <div className="flex justify-center">
                        <Link
                            href={`/trips/${tripId}/chat?before=${encodeURIComponent(olderThan)}`}
                            className="q-btn q-btn-secondary !py-2 !px-3.5 text-[13px]"
                        >
                            Load earlier messages
                        </Link>
                    </div>
                )}

                {messages.length === 0 ? (
                    <div className="flex-1 grid place-items-center text-center p-6">
                        <div>
                            <p className="text-[14px] font-medium">No messages yet</p>
                            <p className="q-caption mt-1.5 max-w-[46ch]">
                                The group&apos;s decisions live on the other screens. When quorum
                                closes or the overlap window shrinks, a card lands here as a
                                record.
                            </p>
                        </div>
                    </div>
                ) : (
                    messages.map((m, i) => {
                        const previous = messages[i - 1];
                        const newDay = !previous || previous.dayKey !== m.dayKey;

                        return (
                            <div key={m.id} className="flex flex-col gap-5">
                                {newDay && (
                                    <DayDivider
                                        label={m.dayKey === todayKey ? "Today" : m.dayLabel}
                                    />
                                )}

                                {m.systemKind ? (
                                    <SystemCard tripId={tripId} message={m} />
                                ) : (
                                    <Bubble message={m} />
                                )}
                            </div>
                        );
                    })
                )}
            </div>

            <ChatComposer tripId={tripId} />
        </section>
    );
}

function DayDivider({ label }: { label: string }) {
    return (
        <div className="flex items-center gap-4">
            <span className="flex-1 h-px bg-[var(--border)]" />
            <span className="q-caption">{label}</span>
            <span className="flex-1 h-px bg-[var(--border)]" />
        </div>
    );
}

/* --- A message bubble ---------------------------------------------------- */

function Bubble({ message: m }: { message: ChatMessageView }) {
    return (
        <div className="flex items-start gap-3">
            <Avatar
                name={m.authorName ?? "Former member"}
                colorIndex={m.authorColorIndex}
                size="md"
                decorative
            />
            <div className="min-w-0 flex-1">
                <p className="flex items-baseline gap-2.5 mb-1.5">
                    <span className="text-[14px] font-semibold">
                        {m.authorFirstName ?? "Former member"}
                        {m.isMine && (
                            <span className="text-[var(--text-muted)] font-normal"> (you)</span>
                        )}
                    </span>
                    <span className="text-[13px] text-[var(--text-muted)] tabular">
                        {m.time}
                    </span>
                </p>

                <p className="q-bubble whitespace-pre-wrap break-words">{m.body}</p>

                {m.ref && <InlineItemCard ref_={m.ref} />}
            </div>
        </div>
    );
}

/**
 * The inline item card — PRODUCT.md:68's mechanism.
 *
 * A message can reference a durable object rather than restating it, which is
 * the whole answer to "why not just use Discord": the decision lives in the
 * activity row, and the thread points at it. Editing the activity updates this
 * card, because it is a read of the same row rather than a copy of its text.
 */
function InlineItemCard({
    ref_,
}: {
    ref_: NonNullable<ChatMessageView["ref"]>;
}) {
    return (
        <div className="q-card mt-2 p-3 flex items-start gap-3 max-w-[420px]">
            <span className="w-12 h-12 rounded-md grid place-items-center shrink-0 bg-[var(--primary-tint)] text-[var(--primary)]">
                <Calendar size={22} strokeWidth={1.75} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
                <p className="text-[14px] font-semibold truncate">{ref_.title}</p>
                <p className="q-caption mt-0.5 tabular">{ref_.meta}</p>
                <p className="q-caption mt-2 tabular">{ref_.goingCount} going</p>
            </div>
        </div>
    );
}

/* --- System cards -------------------------------------------------------- */

const SYSTEM_META: Record<
    SystemKind,
    { icon: LucideIcon; title: string; href: (tripId: string) => string; action: string }
> = {
    quorum_met: {
        icon: UserCheck,
        title: "Quorum met",
        href: (t) => `/trips/${t}`,
        action: "See who is in",
    },
    overlap_shrink: {
        icon: TriangleAlert,
        title: "The overlap window changed",
        href: (t) => `/trips/${t}/journeys`,
        action: "See the timeline",
    },
    deadline: {
        icon: CalendarCheck,
        title: "Decision deadline",
        href: (t) => `/trips/${t}`,
        action: "Open the trip",
    },
};

/**
 * A system card: what the app recorded, not what somebody said.
 *
 * `authorId` is null on these rows and they cannot be posted or deleted by a
 * member, which is what makes the thread a trustworthy record of the events
 * behind it.
 */
function SystemCard({ tripId, message: m }: { tripId: string; message: ChatMessageView }) {
    const meta = m.systemKind ? SYSTEM_META[m.systemKind] : null;
    const Icon = meta?.icon ?? CircleAlert;

    return (
        <div className="q-system-card ml-0 sm:ml-[44px]" role="status">
            <span className="w-9 h-9 rounded-lg grid place-items-center shrink-0 bg-[var(--primary)] text-[var(--on-primary)]">
                <Icon size={19} strokeWidth={1.75} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
                <p className="text-[14px] font-semibold">{meta?.title ?? "Update"}</p>
                <p className="q-caption mt-0.5">{m.body}</p>
                <p className="q-caption mt-1 tabular">{m.time}</p>
            </div>
            {meta && (
                <Link
                    href={meta.href(tripId)}
                    className="q-btn q-btn-secondary !py-2 !px-3.5 !text-[13px] shrink-0"
                >
                    {meta.action}
                </Link>
            )}
        </div>
    );
}

/* --- ChatComposer -------------------------------------------------------- */

function ChatComposer({ tripId }: { tripId: string }) {
    const action = sendMessage.bind(null, tripId);
    const [state, formAction, pending] = useActionState(action, EMPTY);
    const inputRef = useRef<HTMLInputElement>(null);

    // Clear the field after a successful send. Keyed on `ok` rather than done
    // in the action, because the action returns to a form React still owns.
    useEffect(() => {
        if (state.ok && inputRef.current) {
            inputRef.current.value = "";
            inputRef.current.focus();
        }
    }, [state.ok]);

    return (
        <div className="p-4 border-t border-[var(--border)]">
            <form
                action={formAction}
                className="flex items-center gap-2 p-1.5 pl-4 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)]"
            >
                <label className="q-sr-only" htmlFor="chat-composer">
                    Message the group
                </label>
                <input
                    ref={inputRef}
                    id="chat-composer"
                    name="body"
                    type="text"
                    placeholder="Message the group"
                    defaultValue={state.draft}
                    maxLength={4000}
                    className="flex-1 min-w-0 bg-transparent border-0 outline-0 text-[14px] py-2"
                />
                <button
                    type="submit"
                    className="q-btn q-btn-primary !p-2.5 !rounded-full"
                    disabled={pending}
                >
                    <Send size={18} strokeWidth={1.75} aria-hidden="true" />
                    <span className="q-sr-only">Send message</span>
                </button>
            </form>

            {state.error && (
                <p className="q-form-error mt-2">
                    <CircleAlert size={15} strokeWidth={1.75} aria-hidden="true" />
                    {state.error}
                </p>
            )}
        </div>
    );
}

/* --- ChatRail ------------------------------------------------------------ */

/**
 * Members and quick links.
 *
 * The comp also draws a "Pinned" card with two hard-coded items. There is no
 * pinning mechanism in the schema and PLAN.md adds no table, so inventing one
 * would be a feature nobody asked for — the card is left out rather than
 * rendered with placeholder content. The members card and quick links are
 * real.
 *
 * Commitment state is shown as text (invariant 6 and design doc § 4: the
 * state is public, the pledge threshold is not).
 */
function ChatRail({
    tripId,
    members,
    hidden,
}: {
    tripId: string;
    members: ChatMemberView[];
    hidden: boolean;
}) {
    const links: { href: string; label: string; icon: LucideIcon }[] = [
        { href: `/trips/${tripId}`, label: "Timeline", icon: Calendar },
        { href: `/trips/${tripId}/expenses`, label: "Expenses", icon: Receipt },
        { href: `/trips/${tripId}/balance`, label: "Balance", icon: Scale },
    ];

    return (
        <div
            className={`gap-6 content-start ${hidden ? "hidden lg:grid" : "grid"}`}
            id="chat-rail"
            role="tabpanel"
            aria-labelledby="tab-rail"
        >
            <section className="q-card p-5" aria-labelledby="chat-members-heading">
                <h2 id="chat-members-heading" className="q-card-title mb-4">
                    Members
                </h2>
                <ul className="flex flex-col gap-3">
                    {members.map((m) => (
                        <li key={m.displayName} className="flex items-center gap-3">
                            <Avatar
                                name={m.displayName}
                                colorIndex={m.colorIndex}
                                size="sm"
                                decorative
                            />
                            <span className="min-w-0 flex-1">
                                <span className="block text-[14px] font-medium truncate">
                                    {m.firstName}
                                    {m.isViewer && (
                                        <span className="text-[var(--text-muted)] font-normal">
                                            {" "}
                                            (you)
                                        </span>
                                    )}
                                </span>
                                <span className="q-caption flex items-center gap-1.5">
                                    {m.commitmentState === "committed" && (
                                        <Check
                                            size={13}
                                            strokeWidth={2}
                                            className="text-[var(--success)]"
                                            aria-hidden="true"
                                        />
                                    )}
                                    {commitmentWord(m.commitmentState)}
                                </span>
                            </span>
                        </li>
                    ))}
                </ul>
            </section>

            <section className="q-card p-5" aria-labelledby="chat-links-heading">
                <h2 id="chat-links-heading" className="q-card-title mb-4">
                    Quick links
                </h2>
                <ul className="flex flex-col gap-1">
                    {links.map((l) => (
                        <li key={l.href}>
                            <Link
                                href={l.href}
                                className="flex items-center gap-3 py-2 px-2 -mx-2 rounded-lg hover:bg-[var(--sidebar)] transition-colors text-[14px]"
                            >
                                <span className="text-[var(--text-muted)]">
                                    <l.icon size={18} strokeWidth={1.75} aria-hidden="true" />
                                </span>
                                {l.label}
                            </Link>
                        </li>
                    ))}
                </ul>
            </section>
        </div>
    );
}

function commitmentWord(state: ChatMemberView["commitmentState"]) {
    if (state === "committed") return "Booked";
    if (state === "pledged") return "Pledged";
    if (state === "out") return "Not coming";
    return "Interested";
}
