"use server";

/**
 * Commitment writes — the quorum mechanic's three verbs (week 8).
 *
 * `savePledge` ("I book if N others do"), `withdrawPledge`, and
 * `setCommitmentState` (interested / committed / out). There is no
 * /commitment page: the controls live on the overview, next to the Quorum card
 * and the roster, because that is the only surface the approved comps draw.
 * The actions live at this route anyway so the write path has its own module
 * rather than growing the overview's.
 *
 * Invariant 5: each action is a POST endpoint reachable without ever loading a
 * page, so each one calls `requireMembership(tripId)` itself. The layout
 * having done so is not enough.
 *
 * WHAT A MEMBER MAY CHANGE. Their own row, and only their own. A commitment is
 * a statement about yourself; letting the organizer mark someone else
 * committed would make the quorum figure a claim nobody made, and the whole
 * mechanic rests on the figure being trustworthy. There is deliberately no
 * organizer override here.
 *
 * THE TWO COLUMNS THAT CAN DISAGREE. `memberships.commitmentState` and the
 * `pledges` row are separate, and a stale pledge under a `committed` state
 * would have the solver counting a condition the member already resolved. So
 * every state change clears the pledge unless it is moving *to* `pledged`, and
 * `savePledge` sets the state in the same transaction as the row. Neither half
 * can land without the other.
 */

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { memberships, messages, pledges, trips, users } from "@/db/schema";
import { requireMembership } from "@/lib/auth";
import { listPledges, quorumIsMet, toQuorumMembers } from "@/lib/commitment";
import { buildQuorumModel, maxThreshold } from "@/lib/quorum";
import { quorumMetMessage, sendEmail } from "@/lib/email";

export interface PledgeFormState {
    error?: string;
    fieldErrors?: Record<string, string>;
    ok?: boolean;
    /** True when this write is what flipped quorum to met. */
    quorumJustMet?: boolean;
}

const PledgeSchema = z.object({
    threshold: z.coerce
        .number()
        .int("Pick a whole number of people.")
        .min(1, "A pledge needs at least one other person.")
        .max(50, "That is more people than a trip."),
});

const StateSchema = z.object({
    // `pledged` is absent on purpose: becoming pledged requires a threshold,
    // which is `savePledge`'s job. A state change cannot create a pledge with
    // no number attached.
    state: z.enum(["interested", "committed", "out"]),
});

/**
 * Record or replace the viewer's pledge.
 *
 * The threshold is capped at the roster size minus one, because a pledge no
 * roster this size could ever satisfy is a dead end rather than a commitment —
 * the picker does not offer one, and the server does not accept one either
 * (invariant 4's reasoning: a number that arrived from outside is a candidate).
 */
export async function savePledge(
    tripId: string,
    _prev: PledgeFormState,
    formData: FormData,
): Promise<PledgeFormState> {
    const { membership } = await requireMembership(tripId);

    const parsed = PledgeSchema.safeParse({
        threshold: String(formData.get("threshold") ?? ""),
    });

    if (!parsed.success) {
        const fieldErrors: Record<string, string> = {};
        for (const issue of parsed.error.issues) {
            const key = String(issue.path[0] ?? "form");
            fieldErrors[key] ??= issue.message;
        }
        return { fieldErrors };
    }

    const rosterSize = await countRoster(tripId);
    const cap = maxThreshold(rosterSize);

    if (parsed.data.threshold > cap) {
        return {
            fieldErrors: {
                threshold:
                    rosterSize <= 1
                        ? "Invite someone before pledging — there is nobody for the condition to count."
                        : `There are only ${rosterSize - 1} other people on this trip.`,
            },
        };
    }

    const wasMet = await quorumIsMet(tripId);

    // One transaction. A pledge row without the `pledged` state is invisible to
    // the solver, and the state without the row is a condition with no number.
    await db.transaction(async (tx) => {
        await tx
            .insert(pledges)
            .values({ membershipId: membership.id, thresholdCount: parsed.data.threshold })
            .onConflictDoUpdate({
                target: pledges.membershipId,
                set: { thresholdCount: parsed.data.threshold },
            });

        await tx
            .update(memberships)
            .set({ commitmentState: "pledged" })
            .where(eq(memberships.id, membership.id));
    });

    const justMet = await announceIfQuorumMet(tripId, wasMet);

    revalidateTrip(tripId);
    return { ok: true, quorumJustMet: justMet };
}

/**
 * Take the pledge back, returning the member to `interested`.
 *
 * Withdrawing can un-meet quorum for other people, which is correct and is why
 * it is a real verb rather than a hidden state: a pledge the member no longer
 * stands behind is worse than no pledge, because other people are counting it.
 */
export async function withdrawPledge(
    tripId: string,
    _prev: PledgeFormState,
    formData: FormData,
): Promise<PledgeFormState> {
    const { membership } = await requireMembership(tripId);

    // Stated intent, like `resetWeights`: this removes something other people's
    // conditions depend on, so an empty POST should not do it.
    if (String(formData.get("confirm") ?? "") !== "withdraw") {
        return { error: "Nothing to withdraw." };
    }

    await db.transaction(async (tx) => {
        await tx.delete(pledges).where(eq(pledges.membershipId, membership.id));

        // Only step back the state if it was the pledge holding it. Someone who
        // has since committed keeps that, and someone who marked themselves out
        // stays out.
        await tx
            .update(memberships)
            .set({ commitmentState: "interested" })
            .where(
                and(eq(memberships.id, membership.id), eq(memberships.commitmentState, "pledged")),
            );
    });

    revalidateTrip(tripId);
    return { ok: true };
}

/**
 * Set the viewer's commitment state directly: interested, committed, or out.
 *
 * `committed` means booked — the strongest state, and the one that anchors the
 * stable set for everyone else. `out` removes the member from the quorum
 * roster entirely, which can un-meet it for the people who were counting them.
 */
export async function setCommitmentState(
    tripId: string,
    _prev: PledgeFormState,
    formData: FormData,
): Promise<PledgeFormState> {
    const { membership } = await requireMembership(tripId);

    const parsed = StateSchema.safeParse({ state: String(formData.get("state") ?? "") });
    if (!parsed.success) {
        return { error: "That is not a commitment state." };
    }

    const { state } = parsed.data;
    const wasMet = await quorumIsMet(tripId);

    await db.transaction(async (tx) => {
        await tx
            .update(memberships)
            .set({ commitmentState: state })
            .where(eq(memberships.id, membership.id));

        // Leaving `pledged` for any other state retires the condition. A
        // committed member has already resolved it; an out member is not in the
        // set at all; an interested member has withdrawn it. In none of those
        // cases should the solver still be counting a threshold.
        await tx.delete(pledges).where(eq(pledges.membershipId, membership.id));
    });

    const justMet = await announceIfQuorumMet(tripId, wasMet);

    revalidateTrip(tripId);
    return { ok: true, quorumJustMet: justMet };
}

/* --- The quorum-met announcement ----------------------------------------- */

/**
 * Emit the notice if this write is what closed quorum.
 *
 * Fires on the *transition* only, by solving before the write and after. A
 * notice on every subsequent pledge would train the group to ignore the one
 * that matters, and the design doc's "everyone is pinged to book at the same
 * time" is a single moment, not a status.
 *
 * Best-effort throughout, in the same shape as `segment_changes`: the pledge
 * has already committed and is the user's actual intent, so a failed card or a
 * failed email must not fail their action. Returns whether the transition
 * happened so the UI can say so.
 */
async function announceIfQuorumMet(tripId: string, wasMet: boolean): Promise<boolean> {
    let isMet: boolean;
    try {
        isMet = await quorumIsMet(tripId);
    } catch (err) {
        console.error("[quorum] could not re-solve after write", err);
        return false;
    }

    if (!isMet || wasMet) return isMet && !wasMet;

    // The durable in-app notice. `messages.systemKind` already reserves
    // "quorum_met" in the schema; phase 4's chat screen renders it, and writing
    // it now means the card exists for every quorum that closes before that
    // screen does, rather than only for ones that close after.
    try {
        const met = await quorumSummary(tripId);

        await db.insert(messages).values({
            tripId,
            authorId: null,
            systemKind: "quorum_met",
            // Deliberately no names and no thresholds: the system card crosses
            // the same privacy boundary the screen does (design doc § 4).
            body:
                `Quorum met — ${met.setSize} ${met.setSize === 1 ? "person is" : "people are"} in ` +
                "and every pledge in that group is satisfied. Time to book.",
        });
    } catch (err) {
        console.error("[quorum] could not write the system card", err);
    }

    // Email, which is a no-op until RESEND_API_KEY is set and says so in the
    // log rather than throwing (PLAN.md decision 2).
    try {
        const [trip] = await db
            .select({ name: trips.name })
            .from(trips)
            .where(eq(trips.id, tripId));

        const recipients = await db
            .select({ email: users.email })
            .from(memberships)
            .innerJoin(users, eq(users.id, memberships.userId))
            .where(eq(memberships.tripId, tripId));

        const met = await quorumSummary(tripId);
        const base = process.env.NEXT_PUBLIC_APP_URL ?? "";

        await sendEmail(
            quorumMetMessage({
                tripName: trip?.name ?? "Your trip",
                setSize: met.setSize,
                tripUrl: `${base}/trips/${tripId}`,
                recipients: recipients.map((r) => r.email).filter(Boolean),
            }),
        );
    } catch (err) {
        console.error("[quorum] could not send the quorum-met notice", err);
    }

    return true;
}

/** Just the set size, for the notice copy. */
async function quorumSummary(tripId: string): Promise<{ setSize: number }> {
    const roster = await db
        .select({
            membershipId: memberships.id,
            commitmentState: memberships.commitmentState,
        })
        .from(memberships)
        .where(eq(memberships.tripId, tripId));

    const pledgeRows = await listPledges(tripId);
    const model = buildQuorumModel(toQuorumMembers(roster, pledgeRows));

    return { setSize: model.setSize };
}

/* --- Helpers ------------------------------------------------------------- */

async function countRoster(tripId: string): Promise<number> {
    const rows = await db
        .select({ id: memberships.id })
        .from(memberships)
        .where(eq(memberships.tripId, tripId));
    return rows.length;
}

function revalidateTrip(tripId: string) {
    revalidatePath(`/trips/${tripId}`);
    revalidatePath(`/trips/${tripId}/chat`);
}
