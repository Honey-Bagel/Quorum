/**
 * Email, degraded by default.
 *
 * `RESEND_API_KEY` is blank and staying blank for now (PLAN.md decision 2:
 * every feature that wants an external key ships working without it, the way
 * Discord sign-in already does). So this module is built around the missing
 * key rather than around the key: a send with no key configured logs once and
 * returns `{ sent: false, reason: "not_configured" }`. It never throws.
 *
 * WHY NOT THROW. The caller is always a side effect of something the user
 * already did — they pledged, and the pledge committed. Throwing here would
 * turn a successful write into a failed action and lose the thing they
 * actually asked for, which is the same reasoning behind the best-effort
 * try/catch around `segment_changes`. A notice that did not send is a missing
 * email; a notice that threw is a lost pledge.
 *
 * The quorum-met and deadline notices therefore work in-app today and gain
 * email the moment a key is set, with no code change.
 */

import { isExampleEmail } from "./example-seed";

export type SendResult =
    | { sent: true; id: string | null }
    | { sent: false; reason: "not_configured" | "no_recipients" | "failed"; detail?: string };

export interface EmailMessage {
    to: string[];
    subject: string;
    /** Plain text. Deliberately not HTML — see the note below. */
    text: string;
}

/**
 * Whether email can actually be sent right now.
 *
 * Exported so a screen can say "email notices are off" rather than implying a
 * send happened. Invariant 6's spirit: a state the reader cares about gets
 * words, not silence.
 */
export function emailConfigured(): boolean {
    return Boolean(process.env.RESEND_API_KEY && process.env.RESEND_FROM);
}

/** Logged once per process rather than once per send, so dev output stays readable. */
let warnedMissingKey = false;

/**
 * Send one message.
 *
 * Plain text only, on purpose. These are short transactional notices — "quorum
 * met, book now" — and an HTML template is a maintenance surface with no
 * reader-visible payoff at this stage. When the key is set and the notices are
 * exercised for real, templating is a contained change to this one file.
 */
export async function sendEmail(message: EmailMessage): Promise<SendResult> {
    // Blank (anonymized account) and `.invalid` (example-trip placeholder)
    // addresses never receive mail.
    const recipients = message.to
        .map((t) => t.trim())
        .filter((t) => t && !isExampleEmail(t));

    if (recipients.length === 0) {
        return { sent: false, reason: "no_recipients" };
    }

    if (!emailConfigured()) {
        if (!warnedMissingKey) {
            warnedMissingKey = true;
            console.info(
                "[email] RESEND_API_KEY is not set — notices are in-app only. " +
                    "Set RESEND_API_KEY and RESEND_FROM to enable email.",
            );
        }
        console.info(`[email] would send "${message.subject}" to ${recipients.length} recipient(s)`);
        return { sent: false, reason: "not_configured" };
    }

    try {
        // Imported lazily so the dependency is never loaded in the common case
        // where there is no key to use it with.
        const { Resend } = await import("resend");
        const resend = new Resend(process.env.RESEND_API_KEY);

        const { data, error } = await resend.emails.send({
            from: process.env.RESEND_FROM as string,
            to: recipients,
            subject: message.subject,
            text: message.text,
        });

        if (error) {
            console.error("[email] send failed", error);
            return { sent: false, reason: "failed", detail: error.message };
        }

        return { sent: true, id: data?.id ?? null };
    } catch (err) {
        // Never let a mail failure surface as a failed user action.
        console.error("[email] send threw", err);
        return {
            sent: false,
            reason: "failed",
            detail: err instanceof Error ? err.message : String(err),
        };
    }
}

/* --- The notices ---------------------------------------------------------- */

/**
 * "Quorum is met — book now."
 *
 * Design doc § 4: "When the threshold is met, everyone is pinged to book at
 * the same time." Simultaneity is the whole mechanic — the point is that
 * nobody has to go first — so this is one send to everyone, not a per-person
 * drip.
 *
 * Note what it does not say: whose pledge closed it, or anyone's threshold.
 * The email crosses the same privacy boundary the screen does.
 */
export function quorumMetMessage(args: {
    tripName: string;
    setSize: number;
    tripUrl: string;
    recipients: string[];
}): EmailMessage {
    return {
        to: args.recipients,
        subject: `${args.tripName}: quorum met — time to book`,
        text: [
            `Quorum is met for ${args.tripName}.`,
            "",
            `${args.setSize} ${args.setSize === 1 ? "person is" : "people are"} in, and every ` +
                "pledge in that group is satisfied. That means nobody has to go first — " +
                "book now and the rest of the group is booking alongside you.",
            "",
            args.tripUrl,
        ].join("\n"),
    };
}

/**
 * "The decision deadline is here."
 *
 * Sent by the deadline sweep (phase 6's cron route). Built now because the
 * deadline is phase 1's other half and a notice with no sender is easier to
 * get wrong later than a sender with no caller is to wire up.
 */
export function deadlineMessage(args: {
    tripName: string;
    daysLeft: number;
    quorumMet: boolean;
    tripUrl: string;
    recipients: string[];
}): EmailMessage {
    const when =
        args.daysLeft <= 0
            ? "today"
            : `in ${args.daysLeft} ${args.daysLeft === 1 ? "day" : "days"}`;

    return {
        to: args.recipients,
        subject: `${args.tripName}: decide by ${when}`,
        text: [
            `The decision deadline for ${args.tripName} is ${when}.`,
            "",
            args.quorumMet
                ? "Quorum is already met — if you have not booked yet, now is the moment."
                : "Quorum is not met yet. If you are in, say so: a pledge counts toward " +
                  "everyone else's threshold, which is how the group gets off the fence.",
            "",
            args.tripUrl,
        ].join("\n"),
    };
}
