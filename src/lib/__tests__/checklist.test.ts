import { describe, expect, it } from "vitest";
import { deriveChecklist, type ChecklistInput } from "../checklist";

const base: ChecklistInput = {
    tripId: "t1",
    isOrganizer: false,
    memberCount: 1,
    hasJourney: false,
    hasLodging: false,
    hasCommitment: false,
    hasDeadline: false,
    hasDates: false,
    hasDatePoll: false,
    hasDiscord: false,
};

describe("deriveChecklist", () => {
    it("gives a member three personal steps and no organizer steps", () => {
        const c = deriveChecklist(base);
        expect(c.steps.map((s) => s.id)).toEqual(["journey", "lodging", "commitment"]);
        expect(c.total).toBe(3);
    });

    it("gives the organizer seven steps", () => {
        expect(deriveChecklist({ ...base, isOrganizer: true }).total).toBe(7);
    });

    it("puts the journey first for everyone", () => {
        expect(deriveChecklist(base).next?.id).toBe("journey");
        expect(deriveChecklist({ ...base, isOrganizer: true }).next?.id).toBe("journey");
    });

    it("moves on to invite for an organizer with a journey and no group", () => {
        const c = deriveChecklist({ ...base, isOrganizer: true, hasJourney: true });
        expect(c.next?.id).toBe("invite");
    });

    it("counts the organizer plus two as invited", () => {
        const two = deriveChecklist({ ...base, isOrganizer: true, memberCount: 2 });
        const three = deriveChecklist({ ...base, isOrganizer: true, memberCount: 3 });
        expect(two.steps.find((s) => s.id === "invite")?.done).toBe(false);
        expect(three.steps.find((s) => s.id === "invite")?.done).toBe(true);
    });

    it("treats an open date poll like set dates", () => {
        const c = deriveChecklist({ ...base, isOrganizer: true, hasDatePoll: true });
        expect(c.steps.find((s) => s.id === "dates")?.done).toBe(true);
    });

    it("links the dates step to the date page", () => {
        const c = deriveChecklist({ ...base, isOrganizer: true });
        expect(c.steps.find((s) => s.id === "dates")?.href).toBe("/trips/t1/dates");
    });

    it("is complete, with no next step, when everything is done", () => {
        const c = deriveChecklist({
            ...base,
            isOrganizer: true,
            memberCount: 5,
            hasJourney: true,
            hasLodging: true,
            hasCommitment: true,
            hasDeadline: true,
            hasDates: true,
            hasDiscord: true,
        });
        expect(c.complete).toBe(true);
        expect(c.next).toBeNull();
        expect(c.doneCount).toBe(7);
    });

    it("a member is complete without organizer steps", () => {
        const c = deriveChecklist({ ...base, hasJourney: true, hasLodging: true, hasCommitment: true });
        expect(c.complete).toBe(true);
    });
});
