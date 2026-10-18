/**
 * Upcoming — the right column's lower card in mockups/overview.html.
 *
 * Phase 3 filled this in. The shape is the one the comp draws — icon tile,
 * title, time, who is going — and the week-4 note predicted that filling it
 * would be a query rather than a redesign, which is what happened.
 *
 * Invariant 2: times arrive pre-formatted from the server in the trip's
 * destination zone. No zone logic lives here.
 *
 * Invariant 6: an activity outside the everyone-here window carries an icon
 * and the words, the same as on the activities board. The overview is where
 * someone is most likely to notice it.
 */

import Link from "next/link";
import {
    Beer,
    Calendar,
    CalendarPlus,
    CircleAlert,
    Coffee,
    Film,
    Gamepad2,
    Landmark,
    Music,
    ShoppingBag,
    Trees,
    Utensils,
    type LucideIcon,
} from "lucide-react";
import { AvatarStack } from "./Avatar";

const ICONS: Record<string, LucideIcon> = {
    utensils: Utensils,
    music: Music,
    trees: Trees,
    beer: Beer,
    landmark: Landmark,
    gamepad: Gamepad2,
    coffee: Coffee,
    shoppingBag: ShoppingBag,
    film: Film,
    calendar: Calendar,
};

export interface UpcomingActivity {
    id: string;
    title: string;
    iconName: string;
    /** "Fri 25 Oct, 7:00pm", pre-formatted in the destination zone. */
    when: string | null;
    going: { displayName: string; colorIndex: number }[];
    goingCount: number;
    outsideWindow: boolean;
    confirmed: boolean;
}

export function UpcomingCard({
    tripId,
    activities = [],
}: {
    tripId: string;
    activities?: UpcomingActivity[];
}) {
    return (
        <section className="q-card p-5 sm:p-6" aria-labelledby="upcoming-heading">
            <div className="flex items-center justify-between gap-4 mb-4">
                <h2 id="upcoming-heading" className="q-card-title">
                    Upcoming
                </h2>
                <Link
                    href={`/trips/${tripId}/activities`}
                    className="text-[13px] font-medium text-[var(--primary)] hover:underline"
                >
                    All activities
                </Link>
            </div>

            {activities.length === 0 ? (
                <div className="flex items-start gap-3">
                    <span
                        className="w-9 h-9 rounded-lg grid place-items-center shrink-0
                                   bg-[var(--primary-tint)] text-[var(--primary)]"
                        aria-hidden="true"
                    >
                        <CalendarPlus size={18} strokeWidth={1.75} />
                    </span>
                    <div className="min-w-0">
                        <p className="text-[14px] font-medium">Nothing planned yet</p>
                        <p className="q-caption mt-1">
                            Activities land here once someone proposes one.
                        </p>
                    </div>
                </div>
            ) : (
                <ul className="flex flex-col gap-4">
                    {activities.map((a) => {
                        const Icon = ICONS[a.iconName] ?? Calendar;

                        return (
                            <li key={a.id} className="flex items-start gap-3">
                                <span
                                    className="w-9 h-9 rounded-lg grid place-items-center shrink-0
                                               bg-[var(--primary-tint)] text-[var(--primary)]"
                                    aria-hidden="true"
                                >
                                    <Icon size={18} strokeWidth={1.75} />
                                </span>

                                <div className="min-w-0 flex-1">
                                    <p className="text-[14px] font-medium truncate">
                                        {a.title}
                                        {!a.confirmed && (
                                            <span className="text-[var(--text-muted)] font-normal">
                                                {" "}
                                                · proposed
                                            </span>
                                        )}
                                    </p>

                                    {a.when && <p className="q-caption mt-0.5 tabular">{a.when}</p>}

                                    {a.outsideWindow && (
                                        <p className="q-caption mt-1 flex items-start gap-1.5">
                                            <CircleAlert
                                                size={14}
                                                strokeWidth={1.75}
                                                className="text-[var(--warning)] shrink-0 mt-px"
                                                aria-hidden="true"
                                            />
                                            <span>Outside everyone-here window</span>
                                        </p>
                                    )}

                                    <div className="flex items-center gap-2 mt-2">
                                        {a.going.length > 0 && (
                                            <AvatarStack
                                                people={a.going.slice(0, 4).map((g) => ({
                                                    name: g.displayName,
                                                    colorIndex: g.colorIndex,
                                                }))}
                                                size="xs"
                                            />
                                        )}
                                        <span className="q-caption tabular">
                                            {a.goingCount} going
                                        </span>
                                    </div>
                                </div>
                            </li>
                        );
                    })}
                </ul>
            )}
        </section>
    );
}
