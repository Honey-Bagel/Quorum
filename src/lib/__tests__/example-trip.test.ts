import { describe, expect, it } from "vitest";
import { buildExampleModel } from "../example-trip";

/*
 * The landing page prints these figures as fact, so they are pinned here. If a
 * solver change moves one, this fails and the copy beside it gets re-read
 * rather than silently drifting from the numbers it describes.
 */

describe("example trip", () => {
    const original = buildExampleModel("original");
    const rebooked = buildExampleModel("rebooked");

    it("loses 17 hours of the window when Maya rebooks", () => {
        expect(original.windowHours).toBe(49);
        expect(rebooked.windowHours).toBe(32);
        expect(rebooked.windowRange).toBe("Fri 1:00pm → Sat 9:00pm");
    });

    it("names who gates each end of the window", () => {
        const last = rebooked.board.find((r) => r.isLastToArrive);
        const first = rebooked.board.find((r) => r.isFirstToLeave);
        expect(last?.firstName).toBe("Liz");
        expect(first?.firstName).toBe("Maya");
        expect(original.board.find((r) => r.isFirstToLeave)?.firstName).toBe("Jae");
    });

    it("ranks the board by landing time", () => {
        expect(rebooked.board.map((r) => r.firstName)).toEqual([
            "Sam",
            "Maya",
            "Alex",
            "Jae",
            "Noah",
            "Liz",
        ]);
    });

    it("matches the seeded demo trip's spread", () => {
        expect(rebooked.cost.spreadCents).toBe(124202);
        expect(rebooked.burden.highest?.firstName).toBe("Maya");
        expect(rebooked.burden.lowest?.firstName).toBe("Noah");
    });

    it("shows Maya lowest on an even split and highest on total burden", () => {
        const evenLowest = rebooked.evenSplit[rebooked.evenSplit.length - 1];
        expect(evenLowest.person.firstName).toBe("Maya");
        expect(evenLowest.sharedCents).toBe(6311);
    });

    it("splits every shared cent, and only shared cents, in the even view", () => {
        const shared = rebooked.evenSplit.reduce((s, r) => s + r.sharedCents, 0);
        expect(shared).toBe(114000 + 14260 + 23600 + 4840);
    });

    it("reads the same shared shares in both views (invariant 3)", () => {
        for (const row of rebooked.burden.rows) {
            const even = rebooked.evenSplit.find(
                (r) => r.person.membershipId === row.person.membershipId,
            );
            expect(row.sharedCents).toBe(even?.sharedCents);
        }
    });

    it("suggests one shared pickup at PDX", () => {
        expect(rebooked.pickups).toHaveLength(1);
        expect(rebooked.pickups[0].memberNames).toEqual(["Alex", "Jae"]);
        expect(rebooked.pickups[0].location).toBe("PDX");
    });

    it("meets quorum without exposing anyone else's threshold", () => {
        expect(rebooked.quorum.met).toBe(true);
        expect(rebooked.quorum.viewer?.thresholdCount).toBe(3);
        const others = rebooked.quorum.members.filter(
            (m) => m.memberId !== rebooked.quorum.viewer?.memberId,
        );
        expect(others.every((m) => m.thresholdCount === null)).toBe(true);
    });
});
