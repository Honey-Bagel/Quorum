import { describe, it, expect } from "vitest";
import {
    activeMentionQuery,
    matchMembers,
    mentionHandles,
    preferredHandle,
    splitMentions,
} from "../mentions";

const members = [
    { displayName: "Maya Chen", isViewer: true },
    { displayName: "Dev Patel", isViewer: false },
    { displayName: "Sam Ortiz", isViewer: false },
];

describe("preferredHandle", () => {
    it("uses the first name when it is unique on the trip", () => {
        expect(preferredHandle(members[1], members)).toBe("Dev");
    });

    it("falls back to the full name when two members share a first name", () => {
        const twoSams = [...members, { displayName: "Sam Lee", isViewer: false }];
        expect(preferredHandle(twoSams[2], twoSams)).toBe("Sam Ortiz");
        expect(preferredHandle(twoSams[3], twoSams)).toBe("Sam Lee");
    });
});

describe("splitMentions", () => {
    const handles = mentionHandles(members);

    it("finds a first-name mention and marks the viewer", () => {
        expect(splitMentions("@Maya can you book it?", handles)).toEqual([
            { kind: "mention", text: "@Maya", displayName: "Maya Chen", isViewer: true },
            { kind: "text", text: " can you book it?" },
        ]);
    });

    it("prefers the full name over the first name", () => {
        const parts = splitMentions("thanks @Dev Patel!", handles);
        expect(parts[1]).toMatchObject({ kind: "mention", text: "@Dev Patel" });
        expect(parts[2]).toEqual({ kind: "text", text: "!" });
    });

    it("is case-insensitive but keeps what was typed", () => {
        expect(splitMentions("@sam", handles)[0]).toMatchObject({ text: "@sam", isViewer: false });
    });

    it("leaves email addresses alone", () => {
        expect(splitMentions("mail maya@dev.com", handles)).toEqual([
            { kind: "text", text: "mail maya@dev.com" },
        ]);
    });

    it("does not match a longer word that starts with a name", () => {
        expect(splitMentions("@Samwise", handles)).toEqual([{ kind: "text", text: "@Samwise" }]);
    });

    it("leaves an unknown handle as text", () => {
        expect(splitMentions("@everyone hi", handles)).toEqual([
            { kind: "text", text: "@everyone hi" },
        ]);
    });
});

describe("activeMentionQuery", () => {
    it("reads the handle being typed at the caret", () => {
        expect(activeMentionQuery("hey @ma", 7)).toEqual({ query: "ma", start: 4 });
        expect(activeMentionQuery("@", 1)).toEqual({ query: "", start: 0 });
    });

    it("is null once a space ends the word, or inside an email", () => {
        expect(activeMentionQuery("hey @maya ", 10)).toBeNull();
        expect(activeMentionQuery("maya@ex", 7)).toBeNull();
    });
});

describe("matchMembers", () => {
    it("matches the start of any word in the name", () => {
        expect(matchMembers(members, "pa").map((m) => m.displayName)).toEqual(["Dev Patel"]);
        expect(matchMembers(members, "")).toHaveLength(3);
    });
});
