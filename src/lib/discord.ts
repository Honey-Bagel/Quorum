/**
 * Discord channel webhooks — outbound only, no bot.
 *
 * An organizer pastes a webhook URL; Quorum posts rich embeds to that channel.
 * The URL is a secret (anyone holding it can post to the channel), so it is
 * stored server-side only, never sent to a browser, and shown masked.
 *
 * Degrades like email: a failed post is logged and reported, never thrown, so
 * a Discord outage cannot fail the user's action. A 401/404 means the webhook
 * was deleted or its token rotated; callers mark it invalid instead of
 * retrying forever.
 *
 * Pure helpers (validation, masking, embed building) have no I/O and are
 * covered by tests. This module imports nothing server-only.
 */

/** DESIGN.md `primary` (#5b3fd4) as the integer Discord wants. */
export const BRAND_COLOR = 0x5b3fd4;

const ALLOWED_HOSTS = new Set([
    "discord.com",
    "ptb.discord.com",
    "canary.discord.com",
    "discordapp.com",
]);

/** Stored value prefix once Discord has said the webhook is gone. */
const INVALID_PREFIX = "invalid:";

export interface ParsedWebhook {
    id: string;
    token: string;
    /** Canonical URL: https, the host as given, no query or fragment. */
    url: string;
}

/**
 * Validate `https://discord.com/api/webhooks/<id>/<token>` (and the
 * discordapp.com / ptb / canary hosts). The host allow-list is also what keeps
 * this from being a way to make the server POST to arbitrary URLs.
 */
export function parseWebhookUrl(input: string): ParsedWebhook | null {
    let url: URL;
    try {
        url = new URL(input.trim());
    } catch {
        return null;
    }

    if (url.protocol !== "https:" || !ALLOWED_HOSTS.has(url.hostname)) return null;
    if (url.port || url.username || url.password) return null;

    const match = /^\/api\/webhooks\/(\d{15,25})\/([A-Za-z0-9_-]{20,200})\/?$/.exec(url.pathname);
    if (!match) return null;

    return {
        id: match[1],
        token: match[2],
        url: `https://${url.hostname}/api/webhooks/${match[1]}/${match[2]}`,
    };
}

/** "…/webhooks/123456…/••••abcd" — enough to recognise, not enough to use. */
export function maskWebhookUrl(stored: string): string {
    const parsed = parseWebhookUrl(storedWebhook(stored).url ?? "");
    if (!parsed) return "Discord webhook";
    return `discord.com/api/webhooks/${parsed.id}/••••${parsed.token.slice(-4)}`;
}

/** Split the stored column into the URL and whether Discord rejected it. */
export function storedWebhook(value: string | null): { url: string | null; invalid: boolean } {
    if (!value) return { url: null, invalid: false };
    if (value.startsWith(INVALID_PREFIX)) {
        return { url: value.slice(INVALID_PREFIX.length), invalid: true };
    }
    return { url: value, invalid: false };
}

export function markWebhookInvalid(url: string): string {
    return `${INVALID_PREFIX}${url}`;
}

export interface DiscordEmbed {
    title: string;
    description: string;
    url?: string;
    color: number;
    timestamp: string;
    footer: { text: string };
    /** The trip status card, shown under the text. */
    image?: { url: string };
}

export function buildEmbed(args: {
    title: string;
    description: string;
    /** Absolute link to the page the embed is about. */
    url?: string | null;
    /** Absolute URL of the status card image, when one can be issued. */
    imageUrl?: string | null;
    at?: Date;
}): DiscordEmbed {
    return {
        // Discord limits: title 256, description 4096.
        title: args.title.slice(0, 256),
        description: args.description.slice(0, 4000),
        ...(args.url ? { url: args.url } : {}),
        ...(args.imageUrl ? { image: { url: args.imageUrl } } : {}),
        color: BRAND_COLOR,
        timestamp: (args.at ?? new Date()).toISOString(),
        footer: { text: "Quorum" },
    };
}

export type DiscordResult =
    | { ok: true }
    | { ok: false; invalid: boolean; detail: string };

/** Post one embed. Never throws. 5-second timeout. */
export async function postDiscordEmbed(
    webhookUrl: string,
    embed: DiscordEmbed,
): Promise<DiscordResult> {
    const parsed = parseWebhookUrl(webhookUrl);
    if (!parsed) return { ok: false, invalid: true, detail: "Not a Discord webhook URL." };

    try {
        const res = await fetch(parsed.url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            // No @everyone / role pings from anything a member typed.
            body: JSON.stringify({
                username: "Quorum",
                embeds: [embed],
                allowed_mentions: { parse: [] },
            }),
            signal: AbortSignal.timeout(5000),
        });

        if (res.ok) return { ok: true };

        const invalid = res.status === 401 || res.status === 404;
        console.error(`[discord] webhook ${parsed.id} answered ${res.status}`);
        return { ok: false, invalid, detail: `Discord answered ${res.status}.` };
    } catch (err) {
        console.error("[discord] post failed", err instanceof Error ? err.message : err);
        return { ok: false, invalid: false, detail: "Could not reach Discord." };
    }
}
