import { describe, expect, it } from "vitest";
import {
    excerptOf,
    renderEvent,
    selectRecipients,
    type NotifyContext,
    type NotifyMember,
} from "../notify-events";
import {
    BRAND_COLOR,
    buildEmbed,
    markWebhookInvalid,
    maskWebhookUrl,
    parseWebhookUrl,
    storedWebhook,
} from "../discord";
import { generateCalendarToken, isWellFormedToken, tokensMatch, calendarFeedUrls } from "../calendar-token";
import { parseInviteEmails } from "../invite-emails";
import { mentionedMembers } from "../mentions";
import { renderNotice } from "../email";

const member = (userId: string, over: Partial<NotifyMember> = {}): NotifyMember => ({
    userId,
    email: `${userId}@example.com`,
    commitmentState: "interested",
    notifyMentions: true,
    notifyExpenses: true,
    notifyTripUpdates: true,
    ...over,
});

const ctx: NotifyContext = {
    tripId: "t1",
    tripName: "Lisbon",
    currency: "USD",
    tripUrl: "https://app.test/trips/t1",
};

describe("selectRecipients", () => {
    const roster = [
        member("a"),
        member("b", { commitmentState: "out" }),
        member("c", { notifyTripUpdates: false }),
        member("d", { commitmentState: "pledged" }),
    ];

    it("sends trip-wide updates to everyone not out and not opted out", () => {
        const ids = selectRecipients({ type: "quorum_met", setSize: 3 }, roster).map((m) => m.userId);
        expect(ids).toEqual(["a", "d"]);
    });

    it("does not tell a joiner about their own join", () => {
        const ids = selectRecipients(
            { type: "member_joined", userId: "a", displayName: "A" },
            roster,
        ).map((m) => m.userId);
        expect(ids).toEqual(["d"]);
    });

    it("sends an expense only to people in the split, minus the actor, honouring notifyExpenses", () => {
        const people = [member("a"), member("b", { notifyExpenses: false }), member("c"), member("d")];
        const ids = selectRecipients(
            {
                type: "expense_added",
                actorUserId: "a",
                description: "Dinner",
                amountCents: 9000,
                payerName: "A",
                shareUserIds: ["a", "b", "c"],
            },
            people,
        ).map((m) => m.userId);
        expect(ids).toEqual(["c"]);
    });

    it("reaches an out member when an expense names them", () => {
        const ids = selectRecipients(
            {
                type: "expense_added",
                actorUserId: "a",
                description: "Taxi",
                amountCents: 100,
                payerName: "A",
                shareUserIds: ["b"],
            },
            roster,
        ).map((m) => m.userId);
        expect(ids).toEqual(["b"]);
    });

    it("sends a mention only to the mentioned, never the author, honouring notifyMentions", () => {
        const people = [member("a"), member("b", { notifyMentions: false }), member("c")];
        const ids = selectRecipients(
            {
                type: "mention",
                authorUserId: "a",
                authorName: "A",
                mentionedUserIds: ["a", "b", "c"],
                excerpt: "hi",
            },
            people,
        ).map((m) => m.userId);
        expect(ids).toEqual(["c"]);
    });
});

describe("renderEvent", () => {
    it("quorum_met carries a count and no pledge identities", () => {
        const n = renderEvent({ type: "quorum_met", setSize: 4 }, ctx);
        expect(n.paragraphs.join(" ")).toContain("4 people are in");
        expect(JSON.stringify(n)).not.toMatch(/threshold|pledged by/i);
    });

    it("formats money in the trip currency", () => {
        const n = renderEvent(
            {
                type: "expense_added",
                actorUserId: "a",
                description: "Dinner",
                amountCents: 12345,
                payerName: "Maya",
                shareUserIds: [],
            },
            { ...ctx, currency: "EUR" },
        );
        expect(n.paragraphs[0]).toContain("€123.45");
    });

    it("never mirrors chat mentions to Discord", () => {
        const n = renderEvent(
            { type: "mention", authorUserId: "a", authorName: "A", mentionedUserIds: [], excerpt: "x" },
            ctx,
        );
        expect(n.discord).toBe(false);
    });
});

describe("excerptOf", () => {
    it("collapses whitespace and truncates on a word", () => {
        expect(excerptOf("a  b\n c")).toBe("a b c");
        const long = "word ".repeat(100);
        const out = excerptOf(long, 50);
        expect(out.length).toBeLessThanOrEqual(51);
        expect(out.endsWith("…")).toBe(true);
    });
});

describe("mentionedMembers", () => {
    it("finds each mentioned member once", () => {
        const members = [
            { displayName: "Maya Chen", isViewer: false },
            { displayName: "Sam", isViewer: false },
            { displayName: "Lee", isViewer: true },
        ];
        const found = mentionedMembers("hey @Maya and @Sam, @maya again; me@sam.com", members);
        expect(found.map((m) => m.displayName)).toEqual(["Maya Chen", "Sam"]);
    });
});

describe("discord webhooks", () => {
    const good = "https://discord.com/api/webhooks/123456789012345678/abcDEF_ghi-JKLmno0123456789xyz";

    it("accepts the documented hosts", () => {
        for (const host of ["discord.com", "discordapp.com", "ptb.discord.com", "canary.discord.com"]) {
            expect(parseWebhookUrl(good.replace("discord.com", host))).not.toBeNull();
        }
    });

    it("rejects other hosts, http, extra parts and junk", () => {
        expect(parseWebhookUrl("http://discord.com/api/webhooks/123456789012345678/abcdefghijklmnopqrstuv")).toBeNull();
        expect(parseWebhookUrl("https://evil.com/api/webhooks/123456789012345678/abcdefghijklmnopqrstuv")).toBeNull();
        expect(parseWebhookUrl("https://discord.com.evil.com/api/webhooks/123456789012345678/abcdefghijklmnopqrstuv")).toBeNull();
        expect(parseWebhookUrl("https://discord.com/api/webhooks/abc/def")).toBeNull();
        expect(parseWebhookUrl("not a url")).toBeNull();
    });

    it("drops query strings when canonicalising", () => {
        expect(parseWebhookUrl(`${good}?wait=true`)?.url).toBe(good);
    });

    it("masks the token", () => {
        const masked = maskWebhookUrl(good);
        expect(masked).not.toContain("abcDEF_ghi");
        expect(masked).not.toContain("JKLmno");
        expect(masked.endsWith("9xyz")).toBe(true);
        expect(masked).toContain("••••");
    });

    it("round-trips the invalid marker", () => {
        expect(storedWebhook(markWebhookInvalid(good))).toEqual({ url: good, invalid: true });
        expect(storedWebhook(good)).toEqual({ url: good, invalid: false });
        expect(storedWebhook(null)).toEqual({ url: null, invalid: false });
        expect(maskWebhookUrl(markWebhookInvalid(good))).toContain("••••");
    });

    it("builds a branded embed", () => {
        const e = buildEmbed({ title: "T", description: "D", url: "https://x/y", at: new Date(0) });
        expect(e.color).toBe(BRAND_COLOR);
        expect(BRAND_COLOR).toBe(0x5b3fd4);
        expect(e.timestamp).toBe("1970-01-01T00:00:00.000Z");
        expect(e.url).toBe("https://x/y");
        expect(e.image).toBeUndefined();
    });

    it("attaches the status card when one is given", () => {
        const e = buildEmbed({ title: "T", description: "D", imageUrl: "https://x/card.png" });
        expect(e.image).toEqual({ url: "https://x/card.png" });
    });
});

describe("calendar token", () => {
    it("is 32 bytes of base64url and unique", () => {
        const a = generateCalendarToken();
        expect(a).toHaveLength(43);
        expect(isWellFormedToken(a)).toBe(true);
        expect(generateCalendarToken()).not.toBe(a);
    });

    it("rejects malformed tokens and compares safely", () => {
        expect(isWellFormedToken("short")).toBe(false);
        expect(isWellFormedToken("../".repeat(20))).toBe(false);
        const t = generateCalendarToken();
        expect(tokensMatch(t, t)).toBe(true);
        expect(tokensMatch(t, generateCalendarToken())).toBe(false);
        expect(tokensMatch(t, null)).toBe(false);
    });

    it("builds webcal and https forms", () => {
        const { https, webcal } = calendarFeedUrls("tok", "https://quorum.test");
        expect(https).toBe("https://quorum.test/api/calendar/tok");
        expect(webcal).toBe("webcal://quorum.test/api/calendar/tok");
    });
});

describe("parseInviteEmails", () => {
    it("splits, lowercases, dedupes and flags bad entries", () => {
        const r = parseInviteEmails("A@x.com, b@x.com;\n a@x.com nope");
        expect(r.valid).toEqual(["a@x.com", "b@x.com"]);
        expect(r.invalid).toEqual(["nope"]);
    });

    it("caps at ten and says so", () => {
        const many = Array.from({ length: 12 }, (_, i) => `u${i}@x.com`).join(",");
        const r = parseInviteEmails(many);
        expect(r.valid).toHaveLength(10);
        expect(r.overLimit).toBe(true);
    });
});

describe("renderNotice", () => {
    it("escapes interpolated text and links the notification settings", () => {
        const { html, text } = renderNotice({
            heading: "<b>Hi</b>",
            paragraphs: ["a & b"],
            cta: { label: "Go", url: "https://x/y" },
        });
        expect(html).toContain("&lt;b&gt;Hi&lt;/b&gt;");
        expect(html).toContain("a &amp; b");
        expect(html).toContain("/account#notifications");
        expect(text).toContain("/account#notifications");
    });
});
