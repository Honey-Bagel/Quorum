import { describe, expect, it } from "vitest";
import {
    deadlineText,
    missingSetup,
    moneyPosition,
    quorumText,
    viewerNetCents,
} from "../trip-status";
import { simplifyDebts, type ExpenseInput } from "../burden";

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

describe("viewerNetCents with recorded settlements", () => {
    const expenses: ExpenseInput[] = [
        { id: "e1", payerId: "a", amountCents: 9000, shares: equal(["a", "b", "c"]) },
    ];

    it("reduces what the viewer owes when they paid", () => {
        const s = [{ fromMemberId: "b", toMemberId: "a", amountCents: 1000 }];
        expect(viewerNetCents(expenses, "b", s)).toBe(-2000);
    });
    it("reduces what the viewer is owed when they were paid", () => {
        const s = [{ fromMemberId: "b", toMemberId: "a", amountCents: 3000 }];
        expect(viewerNetCents(expenses, "a", s)).toBe(3000);
    });
    it("agrees with the settle-up transfers the viewer is part of", () => {
        const s = [{ fromMemberId: "c", toMemberId: "a", amountCents: 500 }];
        const { transfers } = simplifyDebts(expenses, s);
        for (const id of ["a", "b", "c"]) {
            const fromTransfers = transfers.reduce(
                (sum, t) =>
                    sum +
                    (t.toMemberId === id ? t.amountCents : 0) -
                    (t.fromMemberId === id ? t.amountCents : 0),
                0,
            );
            expect(viewerNetCents(expenses, id, s)).toBe(fromTransfers);
        }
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
