/**
 * Email, degraded by default.
 *
 * Without `RESEND_API_KEY` (and `RESEND_FROM`) every feature that wants email
 * still works in-app: a send logs once and returns
 * `{ sent: false, reason: "not_configured" }`. It never throws, because the
 * caller is always a side effect of something the user already did, and a
 * notice that did not send is a missing email while a notice that threw is a
 * lost pledge.
 *
 * Each recipient gets their own message. Members of a trip never see each
 * other's addresses in To or CC.
 */

import { isExampleEmail } from "./example-seed";

export type SendResult =
    | { sent: true; id: string | null }
    | { sent: false; reason: "not_configured" | "no_recipients" | "failed"; detail?: string };

export interface EmailMessage {
    /** Sent individually: no recipient sees another's address. */
    to: string[];
    subject: string;
    /** Plain-text alternative; always present. */
    text: string;
    /** HTML body, built by `renderNotice`. */
    html?: string;
}

/**
 * Whether email can actually be sent right now.
 *
 * Exported so a screen can say "email notices are off" rather than implying a
 * send happened.
 */
export function emailConfigured(): boolean {
    return Boolean(process.env.RESEND_API_KEY && process.env.RESEND_FROM);
}

/** Logged once per process rather than once per send, so dev output stays readable. */
let warnedMissingKey = false;

/** Send a message to each recipient individually. Never throws. */
export async function sendEmail(message: EmailMessage): Promise<SendResult> {
    // De-duplicated; blank (anonymized account) and `.invalid` (example-trip
    // placeholder) addresses never receive mail.
    const recipients = [
        ...new Set(
            message.to.map((t) => t.trim()).filter((t) => t && !isExampleEmail(t)),
        ),
    ];

    if (recipients.length === 0) {
        return { sent: false, reason: "no_recipients" };
    }

    if (!emailConfigured()) {
        if (!warnedMissingKey) {
            warnedMissingKey = true;
            console.info(
                "[email] RESEND_API_KEY is not set; notices are in-app only. " +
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

        const results = await Promise.all(
            recipients.map(async (to) => {
                try {
                    const { data, error } = await resend.emails.send({
                        from: process.env.RESEND_FROM as string,
                        to,
                        subject: message.subject,
                        text: message.text,
                        ...(message.html ? { html: message.html } : {}),
                    });
                    if (error) {
                        console.error("[email] send failed", error);
                        return { id: null as string | null, error: error.message };
                    }
                    return { id: data?.id ?? null, error: null };
                } catch (err) {
                    console.error("[email] send threw", err);
                    return {
                        id: null as string | null,
                        error: err instanceof Error ? err.message : String(err),
                    };
                }
            }),
        );

        const delivered = results.find((r) => !r.error);
        if (delivered) return { sent: true, id: delivered.id };
        return { sent: false, reason: "failed", detail: results[0]?.error ?? undefined };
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

/* --- Template ------------------------------------------------------------- */

// DESIGN.md tokens, inlined: email clients do not read our stylesheet.
const INK = "#26241f";
const MUTED = "#6e6a60";
const GROUND = "#faf9f6";
const SURFACE = "#ffffff";
const BORDER = "#e6e2d9";
const PRIMARY = "#3f6034";

export function escapeHtml(value: string): string {
    return value
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function appBase(): string {
    return process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
}

/** Where a recipient manages what they are sent. */
export function notificationSettingsUrl(): string {
    return new URL("/account#notifications", appBase()).toString();
}

/** Absolute link to a trip page. */
export function tripLink(tripId: string, path = ""): string {
    return new URL(`/trips/${tripId}${path}`, appBase()).toString();
}

/**
 * One transactional notice as HTML plus a plain-text alternative.
 *
 * Inline styles only, a single column, no images: it has to survive every mail
 * client. All interpolated text is escaped. `footerNote` is the "why you got
 * this" line; the manage-notifications link is always present.
 */
export function renderNotice(args: {
    heading: string;
    paragraphs: string[];
    cta?: { label: string; url: string };
    footerNote?: string;
}): { text: string; html: string } {
    const settings = notificationSettingsUrl();
    const note = args.footerNote ?? "You are getting this because you are on this trip.";

    const text = [
        args.heading,
        "",
        ...args.paragraphs.flatMap((p) => [p, ""]),
        ...(args.cta ? [`${args.cta.label}: ${args.cta.url}`, ""] : []),
        "--",
        `${note} Manage what Quorum emails you: ${settings}`,
    ].join("\n");

    const paragraphs = args.paragraphs
        .map(
            (p) =>
                `<p style="margin:0 0 14px;font-size:15px;line-height:1.55;color:${INK};">${escapeHtml(p)}</p>`,
        )
        .join("");

    const button = args.cta
        ? `<p style="margin:22px 0 4px;"><a href="${escapeHtml(args.cta.url)}" style="display:inline-block;background:${PRIMARY};color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:11px 18px;border-radius:8px;">${escapeHtml(args.cta.label)}</a></p>`
        : "";

    const html =
        `<!doctype html><html><body style="margin:0;padding:0;background:${GROUND};">` +
        `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${GROUND};padding:24px 12px;"><tr><td align="center">` +
        `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">` +
        `<tr><td style="padding:0 4px 12px;font-size:14px;font-weight:700;letter-spacing:.02em;color:${PRIMARY};">Quorum</td></tr>` +
        `<tr><td style="background:${SURFACE};border:1px solid ${BORDER};border-radius:12px;padding:24px;">` +
        `<h1 style="margin:0 0 14px;font-size:20px;line-height:1.3;color:${INK};">${escapeHtml(args.heading)}</h1>` +
        paragraphs +
        button +
        `</td></tr>` +
        `<tr><td style="padding:14px 4px 0;font-size:12px;line-height:1.5;color:${MUTED};">${escapeHtml(note)} ` +
        `<a href="${escapeHtml(settings)}" style="color:${MUTED};">Manage email notifications</a>.</td></tr>` +
        `</table></td></tr></table></body></html>`;

    return { text, html };
}

/* --- The notices ---------------------------------------------------------- */

/**
 * "Quorum is met, book now."
 *
 * One send to everyone in the set, because simultaneity is the mechanic. It
 * does not say whose pledge closed it or anyone's threshold: the email crosses
 * the same privacy boundary the screen does.
 */
export function quorumMetMessage(args: {
    tripName: string;
    setSize: number;
    tripUrl: string;
    recipients: string[];
}): EmailMessage {
    const { text, html } = renderNotice({
        heading: `Quorum is met for ${args.tripName}`,
        paragraphs: [
            `${args.setSize} ${args.setSize === 1 ? "person is" : "people are"} in, and every ` +
                "pledge in that group is satisfied. Nobody has to go first: book now and the " +
                "rest of the group is booking alongside you.",
        ],
        cta: { label: "Open the trip", url: args.tripUrl },
        footerNote: "You are getting this because quorum was met on a trip you are in.",
    });

    return {
        to: args.recipients,
        subject: `${args.tripName}: quorum met, time to book`,
        text,
        html,
    };
}

/** "The decision deadline is here." Sent by the deadline sweep. */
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

    const { text, html } = renderNotice({
        heading: `The decision deadline for ${args.tripName} is ${when}`,
        paragraphs: [
            args.quorumMet
                ? "Quorum is already met. If you have not booked yet, now is the moment."
                : "Quorum is not met yet. A pledge counts toward everyone else's threshold.",
        ],
        cta: { label: "Open the trip", url: args.tripUrl },
        footerNote: "You are getting this because a decision deadline is near on a trip you are in.",
    });

    return { to: args.recipients, subject: `${args.tripName}: decide by ${when}`, text, html };
}

/** A member inviting someone by address. Individual send, link only. */
export function inviteMessage(args: {
    tripName: string;
    inviterName: string;
    inviteUrl: string;
    recipient: string;
}): EmailMessage {
    const { text, html } = renderNotice({
        heading: `${args.inviterName} invited you to ${args.tripName}`,
        paragraphs: [
            "Quorum helps a group work out when everyone is in the same place and who is " +
                "actually coming. Follow the link, sign in, and you are on the trip.",
        ],
        cta: { label: "Join the trip", url: args.inviteUrl },
        footerNote: `${args.inviterName} sent you this invitation.`,
    });

    return {
        to: [args.recipient],
        subject: `${args.inviterName} invited you to ${args.tripName}`,
        text,
        html,
    };
}
