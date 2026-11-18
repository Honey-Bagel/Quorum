import { describe, expect, it } from "vitest";
import { generateInviteCode, nextColorIndex } from "../invite";

describe("nextColorIndex", () => {
    it("starts at 1", () => {
        expect(nextColorIndex([])).toBe(1);
    });

    it("takes the lowest free colour", () => {
        expect(nextColorIndex([1, 2, 4])).toBe(3);
    });

    it("hands out all ten before repeating", () => {
        const taken: number[] = [];
        for (let i = 0; i < 10; i++) taken.push(nextColorIndex(taken));
        expect(new Set(taken).size).toBe(10);
        expect(Math.max(...taken)).toBe(10);
    });

    it("wraps at ten, never past it", () => {
        const full = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
        expect(nextColorIndex(full)).toBe(1);
        expect(nextColorIndex([...full, 1])).toBe(2);
        for (let n = 10; n < 40; n++) {
            const i = nextColorIndex(Array.from({ length: n }, (_, k) => (k % 10) + 1));
            expect(i).toBeGreaterThanOrEqual(1);
            expect(i).toBeLessThanOrEqual(10);
        }
    });
});

describe("generateInviteCode", () => {
    it("is 10 characters from the unambiguous alphabet", () => {
        expect(generateInviteCode()).toMatch(/^[a-hjkmnp-z2-9]{10}$/);
    });
});
