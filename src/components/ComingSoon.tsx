/**
 * Placeholder for a section whose UI is scheduled for a later week.
 *
 * Exists so the navigation is honest: every item leads somewhere that says
 * what it will hold and when, rather than to a dead link or a blank screen.
 */

import type { LucideIcon } from "lucide-react";

export function ComingSoon({
    title,
    icon: Icon,
    week,
    children,
}: {
    title: string;
    icon: LucideIcon;
    week: string;
    children: React.ReactNode;
}) {
    return (
        <div className="max-w-[640px]">
            <h1 className="q-page-title">{title}</h1>

            <div className="q-dashed p-8 mt-6 text-center">
                <Icon
                    size={28}
                    strokeWidth={1.5}
                    className="mx-auto text-[var(--text-muted)]"
                    aria-hidden="true"
                />
                <p className="font-semibold mt-3">Not built yet</p>
                <p className="q-caption mt-1.5 mx-auto max-w-[42ch]">{children}</p>
                <p className="q-caption mt-3">
                    <span className="q-tag q-tag-neutral">{week}</span>
                </p>
            </div>
        </div>
    );
}
