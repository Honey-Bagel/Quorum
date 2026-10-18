"use server";

/**
 * Chat writes — phase 4.
 *
 * One verb that matters: sending a message. System cards are written by the
 * events that cause them (`writeSystemCard` in `src/lib/messages.ts`), not
 * from here — a system card nobody can post by hand is the point of the
 * distinction, because `authorId: null` is what makes the thread trustworthy
 * about which cards the app emitted.
 *
 * Invariant 5: `requireMembership(tripId)` on every action.
 */

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { messages } from "@/db/schema";
import { requireMembership } from "@/lib/auth";
import { activityInTrip } from "@/lib/activities";

export interface MessageFormState {
    error?: string;
    ok?: boolean;
    /** Echoed back so the composer can restore a message that failed to send. */
    draft?: string;
}

const MessageSchema = z.object({
    body: z
        .string()
        .trim()
        .min(1, "Write something first.")
        .max(4000, "That is longer than a chat message should be."),
    /** Optional inline reference, e.g. sharing an activity into the thread. */
    refType: z.enum(["activity"]).optional().or(z.literal("")),
    refId: z.string().uuid().optional().or(z.literal("")),
});

export async function sendMessage(
    tripId: string,
    _prev: MessageFormState,
    formData: FormData,
): Promise<MessageFormState> {
    const { user } = await requireMembership(tripId);

    const raw = {
        body: String(formData.get("body") ?? ""),
        refType: String(formData.get("refType") ?? ""),
        refId: String(formData.get("refId") ?? ""),
    };

    const parsed = MessageSchema.safeParse(raw);
    if (!parsed.success) {
        return {
            error: parsed.error.issues[0]?.message ?? "That message cannot be sent.",
            draft: raw.body,
        };
    }

    const v = parsed.data;

    // A reference is only stored once the target is confirmed to be on this
    // trip. Otherwise the thread would render an inline card for something the
    // reader cannot open — or, worse, name an activity from a trip they are
    // not in.
    let refType: string | null = null;
    let refId: string | null = null;

    if (v.refType === "activity" && v.refId) {
        const activity = await activityInTrip(tripId, v.refId);
        if (activity) {
            refType = "activity";
            refId = v.refId;
        }
    }

    await db.insert(messages).values({
        tripId,
        authorId: user.id,
        body: v.body,
        systemKind: null,
        refType,
        refId,
    });

    revalidatePath(`/trips/${tripId}/chat`);
    return { ok: true };
}

/**
 * Delete your own message.
 *
 * Only the author's own, and never a system card: a system card is the
 * record that something happened, and letting a member delete one would make
 * the thread a worse record than the tables behind it. The organizer has no
 * override here for the same reason they cannot mark someone else committed —
 * the thread reports what people actually said.
 */
export async function deleteMessage(
    tripId: string,
    _prev: MessageFormState,
    formData: FormData,
): Promise<MessageFormState> {
    const { user } = await requireMembership(tripId);

    if (String(formData.get("confirm") ?? "") !== "delete") {
        return { error: "Nothing to delete." };
    }

    const messageId = String(formData.get("messageId") ?? "");
    if (!messageId) return { error: "Pick a message." };

    const [row] = await db
        .select({ id: messages.id, authorId: messages.authorId })
        .from(messages)
        .where(and(eq(messages.id, messageId), eq(messages.tripId, tripId)));

    if (!row) return { error: "That message is not in this thread." };
    if (row.authorId === null) return { error: "System cards cannot be deleted." };
    if (row.authorId !== user.id) return { error: "You can only delete your own messages." };

    await db.delete(messages).where(eq(messages.id, messageId));

    revalidatePath(`/trips/${tripId}/chat`);
    return { ok: true };
}
