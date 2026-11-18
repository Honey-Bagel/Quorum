import { describe, it, expect } from "vitest";
import { splitCents } from "../burden";
import {
    exactAmountsToWeights,
    formatWeight,
    looksLikeExactAmounts,
    mergeShareWeights,
    parseWeightsField,
    stepWeight,
    WEIGHT_MAX,
    WEIGHT_MIN,
} from "../expense-split";

describe("mergeShareWeights — editing an expense keeps the agreed split", () => {
    const rebalanced = [
        { userId: "maya", weight: 0.62 },
        { userId: "alex", weight: 1.12 },
        { userId: "sam", weight: 1.26 },
    ];

    it("keeps every stored weight when the same people stay on the expense", () => {
        expect(mergeShareWeights(rebalanced, ["maya", "alex", "sam"])).toEqual(rebalanced);
    });

    it("gives a newly added member weight 1 and keeps everyone else's", () => {
        expect(mergeShareWeights(rebalanced, ["maya", "alex", "sam", "noah"])).toEqual([
            ...rebalanced,
            { userId: "noah", weight: 1 },
        ]);
    });

    it("drops a removed member without touching the rest", () => {
        expect(mergeShareWeights(rebalanced, ["maya", "sam"])).toEqual([
            { userId: "maya", weight: 0.62 },
            { userId: "sam", weight: 1.26 },
        ]);
    });

    it("lets the split editor's explicit weights win, for old and new members alike", () => {
        expect(
            mergeShareWeights(rebalanced, ["maya", "alex", "noah"], { maya: 2, noah: 0.5 }),
        ).toEqual([
            { userId: "maya", weight: 2 },
            { userId: "alex", weight: 1.12 },
            { userId: "noah", weight: 0.5 },
        ]);
    });

    it("falls back to 1 for a stored weight that is not usable", () => {
        expect(
            mergeShareWeights(
                [
                    { userId: "a", weight: 0 },
                    { userId: "b", weight: Number.NaN },
                ],
                ["a", "b"],
            ),
        ).toEqual([
            { userId: "a", weight: 1 },
            { userId: "b", weight: 1 },
        ]);
    });

    it("ignores duplicate ids in the request", () => {
        expect(mergeShareWeights([], ["a", "a", "b"])).toHaveLength(2);
    });

    it("produces the same shares as before for an untouched re-save", () => {
        const before = splitCents(31_840, rebalanced);
        const after = splitCents(31_840, mergeShareWeights(rebalanced, ["maya", "alex", "sam"]));
        expect(after).toEqual(before);
    });
});

describe("parseWeightsField", () => {
    const roster = new Set(["a", "b"]);

    it("treats an empty field as no explicit weights", () => {
        expect(parseWeightsField("", roster)).toBeNull();
        expect(parseWeightsField("   ", roster)).toBeNull();
    });

    it("parses a well-formed map", () => {
        expect(parseWeightsField('{"a":1.5,"b":1}', roster)).toEqual({ a: 1.5, b: 1 });
    });

    it.each([
        ["not json", "{a:1"],
        ["an array", "[1,2]"],
        ["a zero weight", '{"a":0}'],
        ["a negative weight", '{"a":-1}'],
        ["a string weight", '{"a":"2"}'],
        ["an id not on the roster", '{"z":1}'],
        ["a null", "null"],
    ])("rejects %s", (_label, raw) => {
        expect(parseWeightsField(raw, roster)).toBe("invalid");
    });
});

describe("exactAmountsToWeights", () => {
    it("stores amounts that splitCents reproduces to the minor unit", () => {
        const amounts = [
            { userId: "a", minor: 4_000 },
            { userId: "b", minor: 6_000 },
        ];
        const result = exactAmountsToWeights(10_000, amounts);
        expect(result.ok).toBe(true);
        if (!result.ok) return;

        // Reduced by the common divisor: 2 : 3.
        expect(result.weights).toEqual([
            { userId: "a", weight: 2 },
            { userId: "b", weight: 3 },
        ]);
        expect(splitCents(10_000, result.weights)).toEqual({ a: 4_000, b: 6_000 });
    });

    it("reproduces awkward amounts exactly, with no remainder pennies moving", () => {
        const amounts = [
            { userId: "a", minor: 3_333 },
            { userId: "b", minor: 3_334 },
            { userId: "c", minor: 1 },
            { userId: "d", minor: 25_172 },
        ];
        const total = amounts.reduce((s, a) => s + a.minor, 0);
        const result = exactAmountsToWeights(total, amounts);
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(splitCents(total, result.weights)).toEqual({
            a: 3_333,
            b: 3_334,
            c: 1,
            d: 25_172,
        });
    });

    it("survives the round trip through a single-precision column", () => {
        // ¥ amounts on a JPY trip: whole yen, large numbers.
        const amounts = [
            { userId: "a", minor: 123_457 },
            { userId: "b", minor: 98_765 },
        ];
        const result = exactAmountsToWeights(222_222, amounts);
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        const stored = result.weights.map((w) => ({ ...w, weight: Math.fround(w.weight) }));
        expect(splitCents(222_222, stored)).toEqual({ a: 123_457, b: 98_765 });
    });

    it("refuses amounts too large to store exactly rather than storing them approximately", () => {
        const amounts = [
            { userId: "a", minor: 100_000_001 },
            { userId: "b", minor: 100_000_002 },
        ];
        const result = exactAmountsToWeights(200_000_003, amounts);
        expect(result).toMatchObject({ ok: false, reason: "unrepresentable" });
    });

    it("reports how far off a total that does not add up is", () => {
        expect(
            exactAmountsToWeights(10_000, [
                { userId: "a", minor: 4_000 },
                { userId: "b", minor: 5_000 },
            ]),
        ).toEqual({ ok: false, reason: "mismatch", differenceMinor: 1_000 });

        expect(
            exactAmountsToWeights(10_000, [
                { userId: "a", minor: 4_000 },
                { userId: "b", minor: 7_000 },
            ]),
        ).toEqual({ ok: false, reason: "mismatch", differenceMinor: -1_000 });
    });

    it("refuses a zero or fractional amount — exclusion is removing the person", () => {
        expect(
            exactAmountsToWeights(1_000, [
                { userId: "a", minor: 1_000 },
                { userId: "b", minor: 0 },
            ]),
        ).toMatchObject({ ok: false, reason: "nonpositive" });
        expect(
            exactAmountsToWeights(1_000, [
                { userId: "a", minor: 999.5 },
                { userId: "b", minor: 0.5 },
            ]),
        ).toMatchObject({ ok: false, reason: "nonpositive" });
    });

    it("refuses an empty split", () => {
        expect(exactAmountsToWeights(1_000, [])).toMatchObject({ ok: false, reason: "empty" });
    });
});

describe("the stepper", () => {
    it("moves in half steps within bounds", () => {
        expect(stepWeight(1, 1)).toBe(1.5);
        expect(stepWeight(1, -1)).toBe(0.5);
        expect(stepWeight(WEIGHT_MIN, -1)).toBe(WEIGHT_MIN);
        expect(stepWeight(WEIGHT_MAX, 1)).toBe(WEIGHT_MAX);
    });

    it("lands on the nearest step from a rebalanced, off-grid weight", () => {
        expect(stepWeight(0.83, 1)).toBe(1);
        expect(stepWeight(0.83, -1)).toBe(0.5);
        expect(stepWeight(1.26, 1)).toBe(1.5);
        expect(stepWeight(1.26, -1)).toBe(1);
    });

    it("prints weights briefly", () => {
        expect(formatWeight(1)).toBe("1");
        expect(formatWeight(1.5)).toBe("1.5");
        expect(formatWeight(0.8312)).toBe("0.83");
    });

    it("recognises stored exact amounts", () => {
        expect(looksLikeExactAmounts([{ userId: "a", weight: 1.5 }])).toBe(false);
        expect(looksLikeExactAmounts([{ userId: "a", weight: 4_000 }])).toBe(true);
    });
});
