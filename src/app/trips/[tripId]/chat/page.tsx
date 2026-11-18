/**
 * Chat — phase 4, ported from mockups/chat.html.
 *
 * The comp's header names three components: `ChatThread`, `ChatComposer` and
 * `ChatRail`, with the rail becoming its own tab on phone via `q-segmented`.
 * All three live in `src/components/ChatScreen.tsx`, which owns the tab state
 * the segmented control drives.
 *
 * Invariant 2: every instant is formatted here, server-side, in the trip's
 * destination zone. The client receives strings it only prints.
 *
 * Invariant 5: `listMessages` runs `requireMembership` itself.
 *
 * Polling, not realtime: design doc § 5 puts real-time collaboration out of
 * scope, and invariant 7 forbids browser-side `supabase.from(...)`, which
 * rules out Realtime subscriptions for data. `ChatScreen` refreshes on an
 * interval through the router.
 */

import { listMessages } from "@/lib/messages";
import { chatTopic } from "@/lib/realtime";
import { getTripContext } from "@/lib/trips";
import { inZone, relativeOrTime } from "@/lib/format";
import { ChatScreen, type ChatMessageView } from "@/components/ChatScreen";

export const metadata = { title: "Chat" };

export default async function ChatPage({
    params,
    searchParams,
}: {
    params: Promise<{ tripId: string }>;
    searchParams: Promise<{ before?: string }>;
}) {
    const { tripId } = await params;
    const { before } = await searchParams;

    const beforeDate = before ? new Date(before) : undefined;

    const [result, { trip, members, user }] = await Promise.all([
        listMessages(tripId, {
            before:
                beforeDate && !Number.isNaN(beforeDate.getTime()) ? beforeDate : undefined,
        }),
        getTripContext(tripId),
    ]);

    const zone = trip.destinationTimezone;

    const views: ChatMessageView[] = result.rows.map((m) => ({
        id: m.id,
        body: m.body,
        systemKind: m.systemKind,
        authorName: m.author?.displayName ?? null,
        authorFirstName: m.author ? firstName(m.author.displayName) : null,
        authorColorIndex: m.author?.colorIndex ?? 1,
        isMine: m.author?.userId === user.id,
        // "7:42pm" for today, "Thu 24 Oct, 7:42pm" for older — the comp shows
        // a bare time, which only reads right inside the current day.
        time: relativeOrTime(m.createdAt, zone),
        // The day divider the comp draws between groups.
        dayKey: inZone(m.createdAt, zone, "yyyy-MM-dd"),
        dayLabel: inZone(m.createdAt, zone, "EEE d MMM"),
        ref: m.ref
            ? {
                  kind: "activity" as const,
                  id: m.ref.id,
                  title: m.ref.title,
                  meta: m.ref.startsAtUtc
                      ? `${inZone(m.ref.startsAtUtc, zone, "EEE d MMM, h:mmaaa")}${
                            m.ref.placeName ? ` · ${m.ref.placeName}` : ""
                        }`
                      : (m.ref.placeName ?? "No time set yet"),
                  goingCount: m.ref.goingCount,
              }
            : null,
    }));

    return (
        <ChatScreen
            tripId={tripId}
            realtimeTopic={chatTopic(tripId)}
            messages={views}
            hasMore={result.hasMore}
            olderThan={result.olderThan?.toISOString() ?? null}
            todayKey={result.todayKey}
            members={members.map((m) => ({
                displayName: m.displayName,
                firstName: firstName(m.displayName),
                colorIndex: m.colorIndex,
                isViewer: m.userId === user.id,
                commitmentState: m.commitmentState,
            }))}
        />
    );
}

function firstName(displayName: string) {
    return displayName.trim().split(/\s+/)[0] || displayName;
}
