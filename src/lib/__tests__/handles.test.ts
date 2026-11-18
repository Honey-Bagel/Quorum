import { describe, expect, it } from "vitest";
import { parsePaypalHandle, parseVenmoHandle } from "../handles";

describe("parseVenmoHandle", () => {
    it("accepts 5-30 of [A-Za-z0-9_-]", () => {
        expect(parseVenmoHandle("maya-chen_1")).toEqual({ ok: true, value: "maya-chen_1" });
        expect(parseVenmoHandle("a".repeat(30)).ok).toBe(true);
    });
    it("strips @ and venmo URLs", () => {
        expect(parseVenmoHandle("@mayachen")).toEqual({ ok: true, value: "mayachen" });
        expect(parseVenmoHandle("https://venmo.com/u/mayachen")).toEqual({ ok: true, value: "mayachen" });
    });
    it("rejects too short, too long and bad characters", () => {
        expect(parseVenmoHandle("abcd").ok).toBe(false);
        expect(parseVenmoHandle("a".repeat(31)).ok).toBe(false);
        expect(parseVenmoHandle("maya chen").ok).toBe(false);
        expect(parseVenmoHandle("maya.chen").ok).toBe(false);
    });
    it("blank clears", () => {
        expect(parseVenmoHandle("  ")).toEqual({ ok: true, value: null });
    });
});

describe("parsePaypalHandle", () => {
    it("accepts 1-20 alphanumerics", () => {
        expect(parsePaypalHandle("m")).toEqual({ ok: true, value: "m" });
        expect(parsePaypalHandle("a".repeat(20)).ok).toBe(true);
    });
    it("strips @ and paypal.me URLs", () => {
        expect(parsePaypalHandle("@mayachen")).toEqual({ ok: true, value: "mayachen" });
        expect(parsePaypalHandle("paypal.me/mayachen/")).toEqual({ ok: true, value: "mayachen" });
    });
    it("rejects hyphens, underscores and overlong", () => {
        expect(parsePaypalHandle("maya-chen").ok).toBe(false);
        expect(parsePaypalHandle("maya_chen").ok).toBe(false);
        expect(parsePaypalHandle("a".repeat(21)).ok).toBe(false);
    });
    it("blank clears", () => {
        expect(parsePaypalHandle("")).toEqual({ ok: true, value: null });
    });
});
