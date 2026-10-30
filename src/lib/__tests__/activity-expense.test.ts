import { describe, it, expect } from "vitest";
import { activityExpenseCategory, planActivityExpense } from "../activity-expense";
import { splitCents } from "../burden";

const base = {
    status: "confirmed",
    costEachCents: 4_000,
    goingUserIds: ["maya", "dev", "sam"],
    existingShares: [],
};

describe("planActivityExpense", () => {
    it("charges cost each times the people going, split between them", () => {
        const plan = planActivityExpense(base);
        expect(plan).toEqual({
            amountCents: 12_000,
            shares: [
                { userId: "maya", weight: 1 },
                { userId: "dev", weight: 1 },
                { userId: "sam", weight: 1 },
            ],
        });
    });

    it("gives each person going exactly the cost each", () => {
        const plan = planActivityExpense({ ...base, costEachCents: 3_333 })!;
        const split = splitCents(plan.amountCents, plan.shares);
        expect(Object.values(split)).toEqual([3_333, 3_333, 3_333]);
    });

    it("makes no expense for an activity that is not confirmed", () => {
        expect(planActivityExpense({ ...base, status: "proposed" })).toBeNull();
        expect(planActivityExpense({ ...base, status: "cancelled" })).toBeNull();
    });

    it("makes no expense without a cost", () => {
        expect(planActivityExpense({ ...base, costEachCents: null })).toBeNull();
        expect(planActivityExpense({ ...base, costEachCents: 0 })).toBeNull();
    });

    it("makes no expense when nobody is going", () => {
        expect(planActivityExpense({ ...base, goingUserIds: [] })).toBeNull();
    });

    it("counts a duplicated RSVP once", () => {
        const plan = planActivityExpense({ ...base, goingUserIds: ["maya", "maya"] })!;
        expect(plan.amountCents).toBe(4_000);
        expect(plan.shares).toHaveLength(1);
    });

    it("keeps a rebalanced weight for someone still going, and starts newcomers at 1", () => {
        const plan = planActivityExpense({
            ...base,
            goingUserIds: ["maya", "dev", "sam"],
            existingShares: [
                { userId: "maya", weight: 0.8 },
                { userId: "dev", weight: 1.2 },
                { userId: "left", weight: 1.5 },
            ],
        })!;

        expect(plan.shares).toEqual([
            { userId: "maya", weight: 0.8 },
            { userId: "dev", weight: 1.2 },
            { userId: "sam", weight: 1 },
        ]);
    });
});

describe("activityExpenseCategory", () => {
    it("files meals under food and shows under tickets", () => {
        expect(activityExpenseCategory("Dinner at Nodoguro")).toBe("Food");
        expect(activityExpenseCategory("Karaoke night")).toBe("Tickets");
        expect(activityExpenseCategory("Forest Park hike")).toBe("Other");
    });
});
