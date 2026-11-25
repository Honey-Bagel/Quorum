"use client";

/**
 * The command palette: Cmd/Ctrl-K from anywhere in a trip, the search button
 * in the top bar, or "Find or add" on a phone.
 *
 * It is also the trip's universal paste box. Paste with nothing focused and
 * the palette opens holding the text, offering what it can become: a travel
 * confirmation to read (the existing extraction flow, still confirmed field
 * by field before anything is saved, invariant 4) or a message to the group.
 * The text travels to the target screen in client memory (`@/lib/intent`),
 * never in a URL.
 *
 * Keyboard: arrows move, Enter runs, Escape closes, focus returns to where
 * it was. The input is a combobox over a listbox, so a screen reader hears
 * the active option as it moves.
 */

import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import {
    ArrowRight,
    CalendarClock,
    CalendarPlus,
    ClipboardPaste,
    CornerDownLeft,
    MessageCircle,
    Plane,
    Receipt,
    Search,
    Settings,
    Shuffle,
    UserCircle,
    UserPlus,
    type LucideIcon,
} from "lucide-react";
import { TRIP_NAV, hrefFor } from "./nav";
import { looksLikePaste, rankPaste, sendIntent, type IntentTarget } from "@/lib/intent";

const OPEN_EVENT = "quorum:palette";

/** Open the palette from any button. Optional text arrives pre-filled. */
export function openCommandPalette(text?: unknown) {
    window.dispatchEvent(
        new CustomEvent<string | undefined>(OPEN_EVENT, {
            detail: typeof text === "string" ? text : undefined,
        }),
    );
}

interface Command {
    id: string;
    label: string;
    hint?: string;
    group: "Pasted text" | "Add" | "Go to" | "Trips";
    icon: LucideIcon;
    keywords?: string;
    run: () => void;
}

export function CommandPalette({
    tripId,
    otherTrips,
}: {
    tripId: string;
    otherTrips: { id: string; name: string }[];
}) {
    const router = useRouter();
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState("");
    const [active, setActive] = useState(0);
    const inputRef = useRef<HTMLInputElement>(null);
    const returnFocus = useRef<HTMLElement | null>(null);
    const listId = useId();

    // Mirrors `open` for the window listeners, which are bound once.
    const openRef = useRef(false);
    useEffect(() => {
        openRef.current = open;
        if (open) inputRef.current?.focus();
    }, [open]);

    /** Close and put focus back where it was (Escape, scrim click). */
    function close() {
        setOpen(false);
        setQuery("");
        returnFocus.current?.focus?.();
    }

    // Global listeners: the shortcut, the open event, and paste-anywhere.
    useEffect(() => {
        function show(text: string) {
            returnFocus.current = document.activeElement as HTMLElement | null;
            setQuery(text);
            setActive(0);
            setOpen(true);
        }
        function onKey(e: KeyboardEvent) {
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
                e.preventDefault();
                if (openRef.current) {
                    setOpen(false);
                    setQuery("");
                    returnFocus.current?.focus?.();
                } else {
                    show("");
                }
            }
        }
        function onOpen(e: Event) {
            show((e as CustomEvent<string | undefined>).detail ?? "");
        }
        function onPaste(e: ClipboardEvent) {
            if (openRef.current) return;
            if (isEditable(e.target) || isEditable(document.activeElement)) return;
            const text = e.clipboardData?.getData("text/plain") ?? "";
            if (!text.trim()) return;
            e.preventDefault();
            show(text);
        }
        window.addEventListener("keydown", onKey);
        window.addEventListener(OPEN_EVENT, onOpen);
        window.addEventListener("paste", onPaste);
        return () => {
            window.removeEventListener("keydown", onKey);
            window.removeEventListener(OPEN_EVENT, onOpen);
            window.removeEventListener("paste", onPaste);
        };
    }, []);

    const commands = useMemo<Command[]>(() => {
        const go = (href: string) => () => {
            setOpen(false);
            setQuery("");
            router.push(href);
        };
        const intent = (target: IntentTarget, action: "add" | "paste", text?: string) => () => {
            setOpen(false);
            setQuery("");
            sendIntent({ tripId, target, action, text });
            router.push(`/trips/${tripId}/${target}`);
        };
        const t = `/trips/${tripId}`;

        const add: Command[] = [
            { id: "add-journey", group: "Add", label: "Add your journey", icon: Plane, keywords: "flight train arrival departure", run: intent("journeys", "add") },
            { id: "paste-confirmation", group: "Add", label: "Paste a travel confirmation", icon: ClipboardPaste, keywords: "email booking parse", run: intent("journeys", "paste") },
            { id: "add-expense", group: "Add", label: "Log an expense", icon: Receipt, keywords: "money paid bill cost", run: intent("expenses", "add") },
            { id: "add-activity", group: "Add", label: "Propose an activity", icon: CalendarPlus, keywords: "plan dinner event", run: intent("activities", "add") },
            { id: "invite", group: "Add", label: "Invite people", icon: UserPlus, keywords: "link join friends", run: go(`${t}/invite`) },
        ];

        const pages: Command[] = TRIP_NAV.map((item) => ({
            id: `go-${item.id}`,
            group: "Go to" as const,
            label: item.label,
            icon: item.icon,
            run: go(hrefFor(tripId, item)),
        }));
        pages.push(
            { id: "go-dates", group: "Go to", label: "Date poll", icon: CalendarClock, keywords: "when vote", run: go(`${t}/dates`) },
            { id: "go-settings", group: "Go to", label: "Trip settings", icon: Settings, keywords: "discord deadline currency", run: go(`${t}/settings`) },
            { id: "go-account", group: "Go to", label: "Your account", icon: UserCircle, keywords: "profile venmo paypal", run: go("/account") },
            { id: "go-trips", group: "Go to", label: "All trips", icon: Shuffle, keywords: "switch", run: go("/trips") },
        );

        const trips: Command[] = otherTrips.map((trip) => ({
            id: `trip-${trip.id}`,
            group: "Trips" as const,
            label: trip.name,
            hint: "Switch trip",
            icon: Shuffle,
            run: go(`/trips/${trip.id}`),
        }));

        return [...add, ...pages, ...trips];
    }, [router, tripId, otherTrips]);

    const pasted = looksLikePaste(query);

    const visible = useMemo<Command[]>(() => {
        if (pasted) {
            const t = `/trips/${tripId}`;
            return rankPaste(query).map((kind) =>
                kind === "travel"
                    ? {
                          id: "paste-travel",
                          group: "Pasted text" as const,
                          label: "Read it as a travel confirmation",
                          hint: "You check every field before it saves",
                          icon: Plane,
                          run: () => {
                              setOpen(false);
                              setQuery("");
                              sendIntent({ tripId, target: "journeys", action: "paste", text: query });
                              router.push(`${t}/journeys`);
                          },
                      }
                    : {
                          id: "paste-chat",
                          group: "Pasted text" as const,
                          label: "Send it to the group chat",
                          hint: "Opens the chat with it as a draft",
                          icon: MessageCircle,
                          run: () => {
                              setOpen(false);
                              setQuery("");
                              sendIntent({ tripId, target: "chat", action: "paste", text: query });
                              router.push(`${t}/chat`);
                          },
                      },
            );
        }
        const q = query.trim().toLowerCase();
        if (!q) return commands;
        return commands.filter((c) =>
            `${c.label} ${c.keywords ?? ""} ${c.hint ?? ""}`.toLowerCase().includes(q),
        );
    }, [commands, pasted, query, router, tripId]);

    if (!open) return null;

    const activeIndex = Math.min(active, Math.max(0, visible.length - 1));
    const optionId = (i: number) => `${listId}-opt-${i}`;

    function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
        if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((activeIndex + 1) % Math.max(1, visible.length));
        } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((activeIndex - 1 + visible.length) % Math.max(1, visible.length));
        } else if (e.key === "Enter") {
            e.preventDefault();
            visible[activeIndex]?.run();
        } else if (e.key === "Escape") {
            e.preventDefault();
            close();
        }
    }

    return (
        <div
            className="q-scrim q-palette-scrim"
            onMouseDown={(e) => {
                if (e.target === e.currentTarget) close();
            }}
        >
            <div className="q-palette" role="dialog" aria-modal="true" aria-label="Find or add">
                <div className="q-palette-input">
                    {pasted ? (
                        <ClipboardPaste size={18} strokeWidth={1.75} aria-hidden="true" />
                    ) : (
                        <Search size={18} strokeWidth={1.75} aria-hidden="true" />
                    )}
                    {pasted ? (
                        <div className="min-w-0 flex-1">
                            <p className="text-[14px] font-medium">
                                Pasted {query.length.toLocaleString()} characters
                            </p>
                            <p className="q-caption truncate">{query.trim().split("\n")[0]}</p>
                        </div>
                    ) : null}
                    <input
                        ref={inputRef}
                        role="combobox"
                        aria-expanded="true"
                        aria-controls={listId}
                        aria-activedescendant={visible.length ? optionId(activeIndex) : undefined}
                        aria-autocomplete="list"
                        aria-label={pasted ? "Pasted text" : "Find a page or an action, or paste anything"}
                        placeholder="Find a page or action, or paste a confirmation…"
                        className={pasted ? "q-sr-only" : ""}
                        value={query}
                        onChange={(e) => {
                            setQuery(e.target.value);
                            setActive(0);
                        }}
                        onKeyDown={onKeyDown}
                    />
                    {pasted && (
                        <button
                            type="button"
                            className="q-btn q-btn-quiet !py-1.5 !px-2.5 !text-[13px]"
                            onClick={() => {
                                setQuery("");
                                inputRef.current?.focus();
                            }}
                        >
                            Clear
                        </button>
                    )}
                </div>

                <ul id={listId} role="listbox" aria-label="Results" className="q-palette-list">
                    {visible.length === 0 && (
                        <li className="q-caption px-4 py-6 text-center" role="presentation">
                            Nothing matches “{query}”.
                        </li>
                    )}
                    {visible.map((c, i) => {
                        const heading = c.group !== visible[i - 1]?.group ? c.group : null;
                        const Icon = c.icon;
                        return (
                            <li key={c.id} role="presentation">
                                {heading && (
                                    <p className="q-palette-group" aria-hidden="true">
                                        {heading}
                                    </p>
                                )}
                                <div
                                    id={optionId(i)}
                                    role="option"
                                    aria-selected={i === activeIndex}
                                    className="q-palette-option"
                                    onMouseMove={() => i !== activeIndex && setActive(i)}
                                    onClick={() => c.run()}
                                >
                                    <Icon size={17} strokeWidth={1.75} aria-hidden="true" />
                                    <span className="min-w-0 flex-1 truncate">
                                        {c.label}
                                        {c.hint && (
                                            <span className="q-palette-hint"> · {c.hint}</span>
                                        )}
                                    </span>
                                    {i === activeIndex ? (
                                        <CornerDownLeft size={15} strokeWidth={1.75} aria-hidden="true" />
                                    ) : (
                                        <ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" className="opacity-0" />
                                    )}
                                </div>
                            </li>
                        );
                    })}
                </ul>

                <div className="q-palette-foot" aria-hidden="true">
                    <span><kbd>↑</kbd><kbd>↓</kbd> move</span>
                    <span><kbd>↵</kbd> open</span>
                    <span><kbd>esc</kbd> close</span>
                    <span className="ml-auto">Paste anywhere in a trip to start here</span>
                </div>
            </div>
        </div>
    );
}

/** Text fields keep their own paste; the palette only catches the rest. */
function isEditable(el: EventTarget | Element | null): boolean {
    if (!(el instanceof HTMLElement)) return false;
    if (el.isContentEditable) return true;
    const tag = el.tagName;
    if (tag === "TEXTAREA") return true;
    if (tag === "INPUT") {
        const type = (el as HTMLInputElement).type;
        return !["button", "checkbox", "radio", "range", "submit", "reset", "file", "color"].includes(type);
    }
    return tag === "SELECT";
}

const noop = () => () => {};

/** "⌘K" on Apple platforms, "Ctrl K" elsewhere and during the server render. */
function useShortcutLabel() {
    return useSyncExternalStore(
        noop,
        () => (/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? "⌘K" : "Ctrl K"),
        () => "Ctrl K",
    );
}

/** The trigger in the top bar: looks like a search field, opens the palette. */
export function CommandPaletteTrigger() {
    const shortcut = useShortcutLabel();
    return (
        <button type="button" className="q-palette-trigger" onClick={() => openCommandPalette()}>
            <Search size={16} strokeWidth={1.75} aria-hidden="true" />
            <span className="flex-1 text-left truncate">Find, add or paste…</span>
            <kbd className="q-kbd" aria-hidden="true">{shortcut}</kbd>
            <span className="q-sr-only">(Control or Command plus K)</span>
        </button>
    );
}
