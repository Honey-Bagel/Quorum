import { describe, it, expect } from "vitest";
import { safeNext } from "../safe-next";

describe("safeNext", () => {
    it("allows same-origin paths", () => {
        expect(safeNext("/trips/abc?x=1#y")).toBe("/trips/abc?x=1#y");
        expect(safeNext("/trips/new")).toBe("/trips/new");
    });

    it("falls back when empty", () => {
        expect(safeNext(null)).toBe("/trips");
        expect(safeNext("")).toBe("/trips");
        expect(safeNext(undefined)).toBe("/trips");
    });

    it.each([
        "//evil.com",
        "///evil.com",
        "/\\evil.com",
        "\\\\evil.com",
        "/\\/evil.com",
        "https://evil.com",
        "javascript:alert(1)",
        "evil.com",
        "/\t/evil.com",
        "/\n/evil.com",
        "/ /evil.com",
    ])("rejects %j", (bad) => {
        expect(safeNext(bad)).toBe("/trips");
    });

    it("accepts a custom fallback", () => {
        expect(safeNext("//x", "/")).toBe("/");
    });
});
