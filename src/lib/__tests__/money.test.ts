/**
 * The form-boundary money conversion.
 *
 * This is the single place dollars become cents (invariant 1), used by all
 * three save actions, so its edge cases are worth pinning down: what counts as
 * empty, what counts as invalid, and that it never returns a float.
 */

import { describe, it, expect } from "vitest";
import { centsToDollarInput, parseDollarsToCents } from "../money";

describe("parseDollarsToCents", () => {
    it("converts plain amounts to integer cents", () => {
        expect(parseDollarsToCents("240")).toBe(24000);
        expect(parseDollarsToCents("240.00")).toBe(24000);
        expect(parseDollarsToCents("318.40")).toBe(31840);
        expect(parseDollarsToCents("0.05")).toBe(5);
    });

    it("tolerates a currency symbol and thousands separators", () => {
        expect(parseDollarsToCents("$1,240.50")).toBe(124050);
    });

    it("treats an empty field as not reported, not as zero", () => {
        // The distinction the lodging and journey screens rely on: nobody has
        // said yet is a different fact from it cost nothing.
        expect(parseDollarsToCents("")).toBeNull();
        expect(parseDollarsToCents("   ")).toBeNull();
    });

    it("rejects anything that is not a plain money amount", () => {
        expect(parseDollarsToCents("12abc")).toBe("invalid");
        expect(parseDollarsToCents("1.2.3")).toBe("invalid");
        expect(parseDollarsToCents("-40")).toBe("invalid");
        expect(parseDollarsToCents("1.234")).toBe("invalid");
        expect(parseDollarsToCents("NaN")).toBe("invalid");
    });

    it("always returns a safe integer, never a float", () => {
        // 0.1 + 0.2 territory: 19.99 * 100 is 1998.9999... in binary float.
        const cents = parseDollarsToCents("19.99");
        expect(cents).toBe(1999);
        expect(Number.isInteger(cents as number)).toBe(true);
    });

    it("rejects an amount too large to hold exactly", () => {
        expect(parseDollarsToCents("99999999999999999999")).toBe("invalid");
    });
});

describe("centsToDollarInput", () => {
    it("round-trips through parseDollarsToCents", () => {
        for (const cents of [0, 5, 1999, 24000, 31840]) {
            expect(parseDollarsToCents(centsToDollarInput(cents))).toBe(cents);
        }
    });

    it("renders an empty string for a missing value", () => {
        expect(centsToDollarInput(null)).toBe("");
        expect(centsToDollarInput(undefined)).toBe("");
    });
});
