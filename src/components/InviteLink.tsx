"use client";

/**
 * Copyable invite link.
 *
 * The confirmation is text plus an icon, not a color change, so it is
 * perceivable without color (invariant 6). Falls back to selecting the text
 * when the clipboard API is unavailable or blocked.
 */

import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";

export function InviteLink({ url }: { url: string }) {
    const [copied, setCopied] = useState(false);
    const inputRef = useRef<HTMLInputElement>(null);
    const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

    useEffect(() => () => clearTimeout(timer.current), []);

    async function copy() {
        try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            clearTimeout(timer.current);
            timer.current = setTimeout(() => setCopied(false), 2400);
        } catch {
            // Clipboard blocked: select it so the user can copy by hand.
            inputRef.current?.select();
        }
    }

    return (
        <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
                {/* min-w-0 lets the field shrink inside the flex row instead of
                    forcing the page to scroll sideways on a phone. */}
                <input
                    ref={inputRef}
                    readOnly
                    value={url}
                    aria-label="Invite link"
                    onFocus={(e) => e.currentTarget.select()}
                    className="q-input font-mono text-[13px] min-w-0"
                />
                <button type="button" onClick={copy} className="q-btn q-btn-secondary shrink-0">
                    {copied ? (
                        <Check size={16} strokeWidth={2} aria-hidden="true" />
                    ) : (
                        <Copy size={16} strokeWidth={1.75} aria-hidden="true" />
                    )}
                    <span>{copied ? "Copied" : "Copy"}</span>
                </button>
            </div>
            <p aria-live="polite" className="q-hint">
                {copied
                    ? "Link copied to your clipboard."
                    : "Anyone with this link can join the trip."}
            </p>
        </div>
    );
}
