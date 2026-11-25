import { describe, expect, it } from "vitest";
import { clearIntent, looksLikePaste, peekIntent, rankPaste, sendIntent } from "../intent";

describe("rankPaste", () => {
    it("ranks a flight confirmation as travel", () => {
        const text = `Your flight is confirmed. Booking reference: QX7K2P
PR 104  MNL → SFO  Departs Thu 12 Nov 11:40pm  Seat 32A`;
        expect(rankPaste(text)[0]).toBe("travel");
    });

    it("ranks a chat-like message as chat", () => {
        expect(rankPaste("can we do karaoke saturday instead of friday night? i'm in either way")[0]).toBe(
            "chat",
        );
    });

    it("offers both options, always", () => {
        expect(rankPaste("hello there everyone, what's the plan")).toHaveLength(2);
    });

    it("returns nothing for blank text", () => {
        expect(rankPaste("   ")).toEqual([]);
    });
});

describe("looksLikePaste", () => {
    it("treats short typed queries as a search", () => {
        expect(looksLikePaste("expen")).toBe(false);
    });
    it("treats long or multi-line text as a paste", () => {
        expect(looksLikePaste("line one\nline two")).toBe(true);
        expect(looksLikePaste("x".repeat(40))).toBe(true);
    });
});

describe("intents", () => {
    it("is scoped to one trip and one screen, and cleared once used", () => {
        sendIntent({ tripId: "t1", target: "journeys", action: "paste", text: "abc" });
        expect(peekIntent("t2", "journeys")).toBeNull();
        expect(peekIntent("t1", "chat")).toBeNull();
        expect(peekIntent("t1", "journeys")?.text).toBe("abc");
        clearIntent("t1", "journeys");
        expect(peekIntent("t1", "journeys")).toBeNull();
    });
});
