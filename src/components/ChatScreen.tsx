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
 * REALTIME AS A SIGNAL ONLY. Invariant 7 forbids browser-side
 * `supabase.from(...)`, so nothing is read over the socket. The server
 * broadcasts a content-free "changed" event per trip; `useChatRealtime`
 * answers it with a debounced `router.refresh()`, which re-runs the server
 * component and its membership guard. Falls back to 60s polling.
 *
 * Invariant 6: a system card is marked by its icon, its heading and its
 * placement, not by colour. Presence in the rail is text with the dot as a
 * redundant cue, which is what the comp's own comment insists on.
 *
 * Invariant 2: no zone logic here. Every timestamp arrives pre-formatted.
 *
 * SENDING IS OPTIMISTIC. The server action re-renders the whole trip layout
 * before it returns, behind several auth and database round trips, so waiting
 * for it made every message feel stuck. The bubble now lands the moment Send
 * is pressed, marked "Sending…", and is replaced by the real row when the
 * action's re-render arrives. A failed send removes it and puts the text back
 * in the composer with the error.
 */

import { useEffect, useId, useMemo, useOptimistic, useRef, useState, useTransition } from "react";
import { clearIntent, onIntent, peekIntent } from "@/lib/intent";
import Link from "next/link";
import { useChatRealtime } from "@/components/useChatRealtime";
import {
    AtSign,
    Calendar,
    CalendarCheck,
    Check,
    CircleAlert,
    HandCoins,
    Receipt,
    Scale,
    Send,
    TriangleAlert,
    UserCheck,
    Users,
    type LucideIcon,
} from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { sendMessage } from "@/app/trips/[tripId]/chat/actions";
import type { SystemKind } from "@/lib/messages";
import {
    activeMentionQuery,
    matchMembers,
    mentionHandles,
    preferredHandle,
    splitMentions,
    type MentionHandle,
} from "@/lib/mentions";

/** How often the thread re-reads. Polling, by design — see the note above. */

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
    /** True for an optimistic bubble the server has not confirmed yet. */
    pending?: boolean;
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
    realtimeTopic,
}: {
    tripId: string;
    /** Opaque broadcast channel name for this trip; carries no data. */
    realtimeTopic: string;
    messages: ChatMessageView[];
    hasMore: boolean;
    olderThan: string | null;
    todayKey: string;
    members: ChatMemberView[];
}) {
    const [tab, setTab] = useState<Tab>("thread");

    // Realtime signal, with a 60s poll as the fallback. Either way the thread
    // is refreshed through `router.refresh()`, which re-runs the server
    // component and `requireMembership`, so access is re-checked every time.
    useChatRealtime(realtimeTopic);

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
                    members={members}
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
    members,
    hidden,
}: {
    tripId: string;
    messages: ChatMessageView[];
    hasMore: boolean;
    olderThan: string | null;
    todayKey: string;
    members: ChatMemberView[];
    hidden: boolean;
}) {
    const scroller = useRef<HTMLDivElement>(null);
    const memberCount = members.length;
    const viewer = members.find((m) => m.isViewer) ?? null;
    const handles = useMemo(() => mentionHandles(members), [members]);

    // Messages the viewer has sent that the server has not echoed back yet.
    // They fall away on their own when the send's transition settles, by
    // which point the re-rendered `messages` contains the real row.
    const [thread, addPending] = useOptimistic(
        messages,
        (current: ChatMessageView[], next: ChatMessageView) => [...current, next],
    );
    const [, startTransition] = useTransition();
    const pendingSeq = useRef(0);

    function send(body: string): Promise<string | null> {
        return new Promise((resolve) => {
            startTransition(async () => {
                pendingSeq.current += 1;
                addPending({
                    id: `pending-${pendingSeq.current}`,
                    body,
                    systemKind: null,
                    authorName: viewer?.displayName ?? null,
                    authorFirstName: viewer?.firstName ?? null,
                    authorColorIndex: viewer?.colorIndex ?? 1,
                    isMine: true,
                    time: "Sending…",
                    dayKey: todayKey,
                    dayLabel: "",
                    ref: null,
                    pending: true,
                });

                const formData = new FormData();
                formData.set("body", body);
                try {
                    const result = await sendMessage(tripId, {}, formData);
                    resolve(result.error ?? null);
                } catch {
                    resolve("That message did not send. Check your connection and try again.");
                }
            });
        });
    }

    // Stick to the bottom as new messages arrive, which is what a thread does.
    // Keyed on the newest id so it only fires when the thread actually
    // changed, not on every render.
    const newestId = thread[thread.length - 1]?.id ?? "";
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

                {thread.length === 0 ? (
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
                    thread.map((m, i) => {
                        const previous = thread[i - 1];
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
                                    <Bubble message={m} handles={handles} />
                                )}
                            </div>
                        );
                    })
                )}
            </div>

            <ChatComposer tripId={tripId} members={members} onSend={send} />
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

/**
 * One message. The viewer's own sit on the right without an avatar, everyone
 * else's on the left with one — the convention every chat app uses, so the
 * reader can scan for what they said without reading names. Side is the cue,
 * and the screen-reader text says "You" so it is never position alone.
 */
function Bubble({ message: m, handles }: { message: ChatMessageView; handles: MentionHandle[] }) {
    const parts = splitMentions(m.body, handles);
    const mentionsMe = !m.isMine && parts.some((p) => p.kind === "mention" && p.isViewer);

    const body = (
        <p
            className={`q-bubble whitespace-pre-wrap break-words text-left ${
                m.isMine ? "q-bubble-mine" : ""
            } ${m.pending ? "q-bubble-pending" : ""}`}
        >
            {parts.map((p, i) =>
                p.kind === "text" ? (
                    p.text
                ) : (
                    <span
                        key={i}
                        className={`q-mention ${p.isViewer ? "q-mention-me" : ""}`}
                        title={p.displayName}
                    >
                        {p.text}
                    </span>
                ),
            )}
        </p>
    );

    if (m.isMine) {
        return (
            <div className="flex justify-end">
                <div className="min-w-0 max-w-[85%] flex flex-col items-end">
                    <p className="mb-1.5 text-[13px] text-[var(--text-muted)] tabular">
                        <span className="q-sr-only">You, </span>
                        {m.time}
                    </p>
                    {body}
                    {m.ref && <InlineItemCard ref_={m.ref} />}
                </div>
            </div>
        );
    }

    return (
        <div className="flex items-start gap-3">
            <Avatar
                name={m.authorName ?? "Former member"}
                colorIndex={m.authorColorIndex}
                size="md"
                decorative
            />
            <div className="min-w-0 max-w-[85%] flex flex-col items-start">
                <p className="flex flex-wrap items-baseline gap-x-2.5 mb-1.5">
                    <span className="text-[14px] font-semibold">
                        {m.authorFirstName ?? "Former member"}
                    </span>
                    <span className="text-[13px] text-[var(--text-muted)] tabular">
                        {m.time}
                    </span>
                    {mentionsMe && (
                        <span className="text-[12px] font-medium text-[var(--primary)] inline-flex items-center gap-1">
                            <AtSign size={12} strokeWidth={2} aria-hidden="true" />
                            Mentioned you
                        </span>
                    )}
                </p>

                {body}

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
    dates_set: {
        icon: CalendarCheck,
        title: "Trip dates set",
        href: (t) => `/trips/${t}/dates`,
        action: "See the poll",
    },
    settlement: {
        icon: HandCoins,
        title: "Payment recorded",
        href: (t) => `/trips/${t}/balance`,
        action: "See the balance",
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

/**
 * The composer, with @mention autocomplete.
 *
 * Typing "@" opens the member list, filtered by what follows; arrow keys move,
 * Enter or Tab picks, Escape dismisses. Picking inserts the member's handle as
 * plain text (see `src/lib/mentions.ts` for why plain text). The input is a
 * WAI-ARIA combobox so the list is announced and navigable without a mouse.
 *
 * The field clears the moment a message is sent, because the bubble has
 * already appeared optimistically; a failed send puts the text back.
 */
function ChatComposer({
    tripId,
    members,
    onSend,
}: {
    tripId: string;
    members: ChatMemberView[];
    onSend: (body: string) => Promise<string | null>;
}) {
    const inputRef = useRef<HTMLInputElement>(null);
    const listId = useId();
    // Text pasted into the command palette arrives here as a draft. It is
    // never sent on the reader's behalf: they read it and press Send.
    const [text, setText] = useState(() => peekIntent(tripId, "chat")?.text ?? "");
    useEffect(() => {
        clearIntent(tripId, "chat");
        return onIntent(tripId, "chat", (intent) => {
            setText(intent.text ?? "");
            requestAnimationFrame(() => inputRef.current?.focus());
        });
    }, [tripId]);
    const [caret, setCaret] = useState(0);
    const [active, setActive] = useState(0);
    // The "@" position the viewer pressed Escape on, so the list stays shut
    // for that mention but opens again for the next one.
    const [dismissedAt, setDismissedAt] = useState<number | null>(null);
    const [error, setError] = useState<string | null>(null);

    const mention = activeMentionQuery(text, caret);
    const others = members.filter((m) => !m.isViewer);
    const options = mention ? matchMembers(others, mention.query).slice(0, 6) : [];
    const open = Boolean(mention) && options.length > 0 && dismissedAt !== mention?.start;
    const activeIndex = Math.min(active, Math.max(0, options.length - 1));

    function syncCaret() {
        const el = inputRef.current;
        if (el) setCaret(el.selectionStart ?? el.value.length);
    }

    function pick(member: ChatMemberView) {
        if (!mention) return;
        const insert = `@${preferredHandle(member, members)} `;
        const next = text.slice(0, mention.start) + insert + text.slice(caret);
        const pos = mention.start + insert.length;
        setText(next);
        setCaret(pos);
        setActive(0);
        requestAnimationFrame(() => {
            inputRef.current?.focus();
            inputRef.current?.setSelectionRange(pos, pos);
        });
    }

    function insertAt() {
        const el = inputRef.current;
        const at = el?.selectionStart ?? text.length;
        // A leading space keeps "@" from gluing onto the previous word, which
        // would read as an email address and not open the list.
        const needsSpace = at > 0 && !/\s/.test(text[at - 1]);
        const insert = `${needsSpace ? " " : ""}@`;
        const next = text.slice(0, at) + insert + text.slice(at);
        const pos = at + insert.length;
        setText(next);
        setCaret(pos);
        setDismissedAt(null);
        requestAnimationFrame(() => {
            el?.focus();
            el?.setSelectionRange(pos, pos);
        });
    }

    function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
        if (!open) return;

        if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((activeIndex + 1) % options.length);
        } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((activeIndex - 1 + options.length) % options.length);
        } else if (e.key === "Enter" || e.key === "Tab") {
            e.preventDefault();
            pick(options[activeIndex]);
        } else if (e.key === "Escape") {
            e.preventDefault();
            setDismissedAt(mention?.start ?? null);
        }
    }

    function onSubmit(e: React.FormEvent<HTMLFormElement>) {
        e.preventDefault();
        const body = text.trim();
        if (!body) {
            setError("Write something first.");
            return;
        }

        setError(null);
        setText("");
        setCaret(0);
        setDismissedAt(null);
        inputRef.current?.focus();

        void onSend(body).then((failure) => {
            if (!failure) return;
            setError(failure);
            // Only restore if they have not started typing something new.
            setText((current) => current || body);
        });
    }

    const optionId = (i: number) => `${listId}-option-${i}`;

    return (
        <div className="p-4 border-t border-[var(--border)]">
            <form
                onSubmit={onSubmit}
                className="relative flex items-center gap-1 p-1.5 pl-4 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)]"
            >
                {open && (
                    <ul id={listId} role="listbox" aria-label="Mention someone" className="q-mention-menu">
                        {options.map((m, i) => (
                            <li
                                key={m.displayName}
                                id={optionId(i)}
                                role="option"
                                aria-selected={i === activeIndex}
                                className="q-mention-option"
                                // mousedown, not click: keep focus in the input.
                                onMouseDown={(e) => {
                                    e.preventDefault();
                                    pick(m);
                                }}
                                onMouseEnter={() => setActive(i)}
                            >
                                <Avatar
                                    name={m.displayName}
                                    colorIndex={m.colorIndex}
                                    size="xs"
                                    decorative
                                />
                                <span className="min-w-0 truncate">{m.displayName}</span>
                            </li>
                        ))}
                    </ul>
                )}

                <label className="q-sr-only" htmlFor="chat-composer">
                    Message the group. Type @ to mention someone.
                </label>
                <input
                    ref={inputRef}
                    id="chat-composer"
                    name="body"
                    type="text"
                    role="combobox"
                    aria-autocomplete="list"
                    aria-expanded={open}
                    aria-controls={open ? listId : undefined}
                    aria-activedescendant={open ? optionId(activeIndex) : undefined}
                    autoComplete="off"
                    placeholder="Message the group, @ to mention"
                    value={text}
                    maxLength={4000}
                    onChange={(e) => {
                        setText(e.target.value);
                        setCaret(e.target.selectionStart ?? e.target.value.length);
                        setActive(0);
                    }}
                    onSelect={syncCaret}
                    onKeyDown={onKeyDown}
                    className="flex-1 min-w-0 bg-transparent border-0 outline-0 text-[14px] py-2"
                />
                <button
                    type="button"
                    className="q-btn q-btn-quiet !p-2.5 !rounded-full"
                    onClick={insertAt}
                >
                    <AtSign size={18} strokeWidth={1.75} aria-hidden="true" />
                    <span className="q-sr-only">Mention someone</span>
                </button>
                <button type="submit" className="q-btn q-btn-primary !p-2.5 !rounded-full">
                    <Send size={18} strokeWidth={1.75} aria-hidden="true" />
                    <span className="q-sr-only">Send message</span>
                </button>
            </form>

            {error && (
                <p className="q-form-error mt-2" role="alert">
                    <CircleAlert size={15} strokeWidth={1.75} aria-hidden="true" />
                    {error}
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
