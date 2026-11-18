import { describe, expect, it } from "vitest";
import {
    deadlineText,
    missingSetup,
    moneyPosition,
    netAfterSettlements,
    quorumText,
    viewerNetCents,
} from "../trip-status";
import type { ExpenseInput } from "../burden";

const equal = (userIds: string[]) => userIds.map((userId) => ({ userId, weight: 1 }));

describe("viewerNetCents", () => {
    const expenses: ExpenseInput[] = [
        { id: "e1", payerId: "a", amountCents: 9000, shares: equal(["a", "b", "c"]) },
    ];

    it("credits the payer with what the others owe", () => {
        expect(viewerNetCents(expenses, "a")).toBe(6000);
    });
    it("debits a sharer with their share", () => {
        expect(viewerNetCents(expenses, "b")).toBe(-3000);
    });
    it("is zero for someone not involved", () => {
        expect(viewerNetCents(expenses, "z")).toBe(0);
    });
    it("is zero when everyone paid their own", () => {
        const own: ExpenseInput[] = [{ id: "e", payerId: "a", amountCents: 100, shares: equal(["a"]) }];
        expect(viewerNetCents(own, "a")).toBe(0);
    });
});

describe("netAfterSettlements", () => {
    it("reduces what the viewer owes when they paid", () => {
        const s = [{ fromUserId: "b", toUserId: "a", amountCents: 1000 }];
        expect(netAfterSettlements(-3000, "b", s)).toBe(-2000);
    });
    it("reduces what the viewer is owed when they were paid", () => {
        const s = [{ fromUserId: "b", toUserId: "a", amountCents: 3000 }];
        expect(netAfterSettlements(6000, "a", s)).toBe(3000);
    });
});

describe("moneyPosition", () => {
    it("words the three states", () => {
        expect(moneyPosition(-4200, "USD", true).text).toBe("You owe $42.00");
        expect(moneyPosition(1800, "USD", true).text).toBe("You're owed $18.00");
        expect(moneyPosition(0, "USD", true).text).toBe("All square");
    });
    it("uses the trip currency", () => {
        expect(moneyPosition(-4200, "JPY", true).text).toBe("You owe ¥4,200");
    });
    it("says so when there are no expenses", () => {
        expect(moneyPosition(0, "USD", false).kind).toBe("none");
    });
});

describe("text helpers", () => {
    const now = Date.UTC(2026, 0, 10, 12);
    it("quorum", () => expect(quorumText(4, 6)).toBe("4 of 6 in"));
    it("no deadline", () => expect(deadlineText(null, now)).toBeNull());
    it("upcoming", () => {
        expect(deadlineText(new Date(now + 3 * 86_400_000 - 1000), now)?.text).toBe("Decide in 3 days");
    });
    it("rounds partial days up", () => {
        expect(deadlineText(new Date(now + 1.5 * 86_400_000), now)?.text).toBe("Decide in 2 days");
    });
    it("today", () => {
        expect(deadlineText(new Date(now + 3600_000), now)?.text).toBe("Decide today");
    });
    it("passed", () => {
        expect(deadlineText(new Date(now - 1000), now)).toEqual({ text: "Deadline passed", state: "passed" });
    });
    it("missing setup order", () => {
        expect(missingSetup({ hasJourney: false, hasLodging: false })).toBe("Add your journey");
        expect(missingSetup({ hasJourney: true, hasLodging: false })).toBe("Set your lodging");
        expect(missingSetup({ hasJourney: true, hasLodging: true })).toBeNull();
    });
});
