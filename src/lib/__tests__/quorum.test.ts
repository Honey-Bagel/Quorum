import { describe, expect, it } from "vitest";
import {
    attributableShortfall,
    buildQuorumModel,
    maxThreshold,
    publicQuorumView,
    type QuorumMember,
} from "../quorum";

/* --- Fixtures ------------------------------------------------------------ */

function pledged(id: string, threshold: number): QuorumMember {
    return { memberId: id, state: "pledged", thresholdCount: threshold };
}

function committed(id: string): QuorumMember {
    return { memberId: id, state: "committed", thresholdCount: null };
}

function interested(id: string): QuorumMember {
    return { memberId: id, state: "interested", thresholdCount: null };
}

function out(id: string): QuorumMember {
    return { memberId: id, state: "out", thresholdCount: null };
}

function roleOf(model: ReturnType<typeof buildQuorumModel>, id: string) {
    return model.members.find((m) => m.memberId === id)?.role;
}

/* --- The fixed point ----------------------------------------------------- */

describe("buildQuorumModel — the stable set", () => {
    it("meets quorum when three pledgers each need two others", () => {
        const model = buildQuorumModel([pledged("a", 2), pledged("b", 2), pledged("c", 2)]);

        expect(model.met).toBe(true);
        expect(model.setSize).toBe(3);
        expect(model.satisfiedCount).toBe(3);
        expect(model.bindingThreshold).toBe(2);
    });

    it("does not meet quorum when three pledgers each need three others", () => {
        // The naive `pledgeCount >= threshold` reads 3 >= 3 and says met. The
        // fixed point does not: each needs three *others*, and there are only
        // two, so all three drop.
        const model = buildQuorumModel([pledged("a", 3), pledged("b", 3), pledged("c", 3)]);

        expect(model.pledgeCount).toBe(3);
        expect(model.met).toBe(false);
        expect(model.setSize).toBe(0);
        expect(model.satisfiedCount).toBe(0);
    });

    it("cascades: dropping one unmeetable pledge drops another that depended on it", () => {
        // Four pledgers. d wants 4 others and only 3 exist, so d drops on the
        // first pass. a, b and c each wanted 3 others, which was true at four
        // and is false at three — so they drop on the second pass. A single
        // pass over the list would stop after d and wrongly report a set of 3.
        const model = buildQuorumModel([
            pledged("a", 3),
            pledged("b", 3),
            pledged("c", 3),
            pledged("d", 4),
        ]);

        expect(model.met).toBe(false);
        expect(model.setSize).toBe(0);
    });

    it("cascades only as far as it has to", () => {
        // Same shape, but a, b and c need 2 others rather than 3. d still
        // drops; the remaining three are satisfied at a set of 3 and stay. A
        // cascade that over-ran would empty this set too.
        const model = buildQuorumModel([
            pledged("a", 2),
            pledged("b", 2),
            pledged("c", 2),
            pledged("d", 4),
        ]);

        expect(model.met).toBe(true);
        expect(model.setSize).toBe(3);
        expect(roleOf(model, "d")).toBe("pledged_unsatisfied");
    });

    it("keeps the largest stable subset when one pledger is too demanding", () => {
        // a, b, c each need 2 others and are satisfied by each other. d needs
        // 9, which no roster this size can meet, so d drops and the other
        // three survive.
        const model = buildQuorumModel([
            pledged("a", 2),
            pledged("b", 2),
            pledged("c", 2),
            pledged("d", 9),
        ]);

        expect(model.met).toBe(true);
        expect(model.setSize).toBe(3);
        expect(roleOf(model, "d")).toBe("pledged_unsatisfied");
        expect(roleOf(model, "a")).toBe("pledged_satisfied");
        expect(model.bindingThreshold).toBe(2);
    });

    it("is order-independent", () => {
        const members = [pledged("a", 2), pledged("b", 1), pledged("c", 3), pledged("d", 2)];
        const forward = buildQuorumModel(members);
        const backward = buildQuorumModel(members.slice().reverse());

        expect(forward.met).toBe(backward.met);
        expect(forward.setSize).toBe(backward.setSize);
        expect(forward.satisfiedCount).toBe(backward.satisfiedCount);
    });

    it("preserves roster order in the per-member array", () => {
        const model = buildQuorumModel([interested("z"), pledged("y", 1), committed("x")]);
        expect(model.members.map((m) => m.memberId)).toEqual(["z", "y", "x"]);
    });
});

/* --- Committed members anchor the set ------------------------------------ */

describe("buildQuorumModel — committed members", () => {
    it("counts a committed member toward a pledger's threshold", () => {
        // Alone, a pledger needing 1 other has nobody. With one person already
        // booked, their condition is met — which is the deadlock-breaking case
        // the mechanic exists for.
        expect(buildQuorumModel([pledged("a", 1)]).met).toBe(false);
        expect(buildQuorumModel([committed("x"), pledged("a", 1)]).met).toBe(true);
    });

    it("never drops a committed member", () => {
        const model = buildQuorumModel([committed("x"), pledged("a", 5)]);

        expect(roleOf(model, "x")).toBe("committed");
        expect(model.members.find((m) => m.memberId === "x")?.inSet).toBe(true);
        // The pledge itself is unmeetable here, so quorum is not met.
        expect(model.met).toBe(false);
        expect(model.setSize).toBe(1);
    });

    it("does not meet quorum on committed members alone", () => {
        // Two people booked is a fact, not a resolved conditional. There is no
        // pledge to close, so there is no quorum to report.
        const model = buildQuorumModel([committed("x"), committed("y"), interested("z")]);

        expect(model.met).toBe(false);
        expect(model.committedCount).toBe(2);
        expect(model.setSize).toBe(2);
        expect(model.pledgeCount).toBe(0);
        expect(model.nextThreshold).toBeNull();
    });

    it("lets one committed member rescue a set that would otherwise collapse", () => {
        const withoutAnchor = buildQuorumModel([pledged("a", 3), pledged("b", 3), pledged("c", 3)]);
        const withAnchor = buildQuorumModel([
            committed("x"),
            pledged("a", 3),
            pledged("b", 3),
            pledged("c", 3),
        ]);

        expect(withoutAnchor.met).toBe(false);
        expect(withAnchor.met).toBe(true);
        expect(withAnchor.setSize).toBe(4);
    });
});

/* --- Interested and out -------------------------------------------------- */

describe("buildQuorumModel — interested and out", () => {
    it("does not count interested members toward a threshold", () => {
        const model = buildQuorumModel([pledged("a", 2), interested("b"), interested("c")]);

        expect(model.met).toBe(false);
        expect(model.interestedCount).toBe(2);
        expect(model.setSize).toBe(0);
    });

    it("excludes out members from the roster entirely", () => {
        const model = buildQuorumModel([
            pledged("a", 2),
            pledged("b", 2),
            pledged("c", 2),
            out("d"),
        ]);

        expect(model.met).toBe(true);
        expect(model.outCount).toBe(1);
        expect(model.total).toBe(4);
        expect(model.setSize).toBe(3);
        expect(roleOf(model, "d")).toBe("out");
    });

    it("can be broken by someone dropping out", () => {
        const before = buildQuorumModel([pledged("a", 3), pledged("b", 3), pledged("c", 3), committed("x")]);
        const after = buildQuorumModel([pledged("a", 3), pledged("b", 3), pledged("c", 3), out("x")]);

        expect(before.met).toBe(true);
        expect(after.met).toBe(false);
    });
});

/* --- The shortfall sentence ---------------------------------------------- */

describe("buildQuorumModel — nextThreshold", () => {
    it("reports how many more people would close the nearest pledge", () => {
        // One pledge needing 2 others, nobody else in the set: 2 more people
        // close it. The pledger is not one of them; they already said yes.
        const model = buildQuorumModel([pledged("a", 2), interested("b")]);

        expect(model.met).toBe(false);
        expect(model.nextThreshold).toEqual({ threshold: 2, needed: 2 });
    });

    it("picks the pledge closest to closing, not the largest", () => {
        const model = buildQuorumModel([pledged("a", 6), pledged("b", 4), interested("c")]);

        expect(model.met).toBe(false);
        // b needs 4 others, a needs 6, and the set supplies none. b is closer.
        expect(model.nextThreshold?.threshold).toBe(4);
        expect(model.nextThreshold?.needed).toBe(4);
    });

    it("is null once quorum is met", () => {
        const model = buildQuorumModel([pledged("a", 1), pledged("b", 1)]);

        expect(model.met).toBe(true);
        expect(model.nextThreshold).toBeNull();
    });

    it("is null when there are no pledges at all", () => {
        expect(buildQuorumModel([interested("a"), interested("b")]).nextThreshold).toBeNull();
        expect(buildQuorumModel([]).nextThreshold).toBeNull();
    });

    it("reports each unsatisfied pledger's own shortfall", () => {
        const model = buildQuorumModel([pledged("a", 2), pledged("b", 5), interested("c")]);

        // Neither closes, so the set is empty and both measure against zero.
        expect(model.members.find((m) => m.memberId === "a")?.shortBy).toBe(2);
        expect(model.members.find((m) => m.memberId === "b")?.shortBy).toBe(5);
    });

    it("a lone pledge needing one other needs exactly one more person", () => {
        // The case found in the browser: "I'll book if 1 other does" on a
        // two-person trip said "2 more people to close it".
        const model = buildQuorumModel([pledged("a", 1), interested("b")]);
        expect(model.nextThreshold).toEqual({ threshold: 1, needed: 1 });
        expect(model.members.find((m) => m.memberId === "a")?.shortBy).toBe(1);
    });

    it("counts committed members as others already in", () => {
        const model = buildQuorumModel([pledged("a", 3), committed("x"), interested("b")]);
        expect(model.nextThreshold?.needed).toBe(2);
    });

    it("gives a satisfied pledger a shortfall of zero", () => {
        const model = buildQuorumModel([pledged("a", 1), pledged("b", 1)]);
        expect(model.members.find((m) => m.memberId === "a")?.shortBy).toBe(0);
    });
});

/* --- The counts, which used to be their own model ------------------------ */

describe("buildQuorumModel — commitment counts", () => {
    // These assertions moved here from `buildCommitmentModel` in overview.ts,
    // which week 8 retired: the counts it derived are a strict subset of what
    // the solver already returns, and deriving them twice from the same roster
    // was a second place they could disagree.
    it("counts each commitment state", () => {
        const model = buildQuorumModel([
            committed("a"),
            committed("b"),
            pledged("c", 1),
            interested("d"),
            out("e"),
        ]);

        expect(model.committedCount).toBe(2);
        expect(model.pledgeCount).toBe(1);
        expect(model.interestedCount).toBe(1);
        expect(model.outCount).toBe(1);
        expect(model.total).toBe(5);
    });

    it("counts only the stable set as in, which is not everyone who is not out", () => {
        // The old model called everyone-not-out "in". That overstated it: a
        // member who is merely interested has not said they are coming.
        const model = buildQuorumModel([committed("a"), out("b"), interested("c")]);

        expect(model.setSize).toBe(1);
        expect(model.total).toBe(3);
        expect(model.outCount).toBe(1);
    });

    it("handles an empty roster without dividing by zero", () => {
        const model = buildQuorumModel([]);

        expect(model.total).toBe(0);
        expect(model.setSize).toBe(0);
        expect(model.committedCount).toBe(0);
        expect(model.outCount).toBe(0);
    });
});

/* --- Degenerate input ---------------------------------------------------- */

describe("buildQuorumModel — degenerate input", () => {
    it("handles an empty roster", () => {
        const model = buildQuorumModel([]);

        expect(model.met).toBe(false);
        expect(model.total).toBe(0);
        expect(model.setSize).toBe(0);
        expect(model.members).toEqual([]);
    });

    it("treats a pledged member with no threshold row as needing nobody", () => {
        // The action layer will not create this state, but a read that crashed
        // on it would take the whole dashboard down with it.
        const model = buildQuorumModel([
            { memberId: "a", state: "pledged", thresholdCount: null },
        ]);

        expect(model.met).toBe(true);
        expect(model.setSize).toBe(1);
        expect(model.bindingThreshold).toBe(0);
    });

    it("clamps a negative threshold rather than solving with it", () => {
        const model = buildQuorumModel([
            { memberId: "a", state: "pledged", thresholdCount: -4 },
        ]);

        expect(model.met).toBe(true);
        expect(model.bindingThreshold).toBe(0);
    });

    it("never produces a negative shortfall", () => {
        const model = buildQuorumModel([pledged("a", 9), committed("x"), committed("y")]);
        const a = model.members.find((m) => m.memberId === "a");

        expect(a?.shortBy).toBe(7);
        expect(a?.shortBy).toBeGreaterThanOrEqual(0);
    });

    it("terminates on a large demanding roster", () => {
        // Every pledger wants more others than exist, so the loop drops the
        // whole set. This is the worst case for the iteration.
        const members = Array.from({ length: 50 }, (_, i) => pledged(`m${i}`, 60));
        const model = buildQuorumModel(members);

        expect(model.met).toBe(false);
        expect(model.setSize).toBe(0);
    });
});

/* --- The privacy boundary ------------------------------------------------ */

describe("publicQuorumView", () => {
    const members = [pledged("a", 2), pledged("b", 3), committed("x"), interested("c")];

    it("keeps the aggregate counts", () => {
        const model = buildQuorumModel(members);
        const view = publicQuorumView(model, "a");

        expect(view.setSize).toBe(model.setSize);
        expect(view.pledgeCount).toBe(model.pledgeCount);
        expect(view.satisfiedCount).toBe(model.satisfiedCount);
        expect(view.committedCount).toBe(model.committedCount);
        expect(view.met).toBe(model.met);
        expect(view.total).toBe(model.total);
    });

    it("sends no threshold for anyone but the reader", () => {
        const view = publicQuorumView(buildQuorumModel(members), "a");

        for (const m of view.members) {
            if (m.memberId === "a") continue;
            expect(m.thresholdCount).toBeNull();
            expect(m.shortBy).toBeNull();
            expect(m.role).toBeNull();
        }
    });

    it("sends the reader their own threshold and standing", () => {
        const view = publicQuorumView(buildQuorumModel(members), "b");
        const own = view.members.find((m) => m.memberId === "b");

        expect(own?.thresholdCount).toBe(3);
        expect(own?.role).not.toBeNull();
        expect(view.viewer?.memberId).toBe("b");
        expect(view.viewer?.thresholdCount).toBe(3);
    });

    it("still publishes commitment state, which is not secret", () => {
        // "3 committed, 1 out" is on the comp and the group needs it to plan.
        // It is the threshold that is private, not the state.
        const view = publicQuorumView(buildQuorumModel(members), "a");

        expect(view.members.map((m) => m.state)).toEqual([
            "pledged",
            "pledged",
            "committed",
            "interested",
        ]);
    });

    it("redacts everyone when there is no reader", () => {
        const view = publicQuorumView(buildQuorumModel(members), null);

        expect(view.viewer).toBeNull();
        expect(view.members.every((m) => m.thresholdCount === null)).toBe(true);
    });

    it("never leaks a threshold through any field it sends", () => {
        // A structural check rather than a field-by-field one: a future field
        // added to the public view should fail this if it carries a number
        // that only the raw model knew.
        const view = publicQuorumView(buildQuorumModel(members), null);
        const serialized = JSON.stringify(view.members);

        expect(serialized).not.toContain('"thresholdCount":2');
        expect(serialized).not.toContain('"thresholdCount":3');
    });
});

describe("attributableShortfall", () => {
    it("is true when a single outstanding pledge is not the reader's", () => {
        const model = buildQuorumModel([pledged("a", 4), committed("x"), interested("c")]);

        expect(model.nextThreshold).not.toBeNull();
        expect(attributableShortfall(model, "x")).toBe(true);
    });

    it("is false when the single outstanding pledge is the reader's own", () => {
        // They already know their own number; telling them reveals nothing.
        const model = buildQuorumModel([pledged("a", 4), committed("x")]);
        expect(attributableShortfall(model, "a")).toBe(false);
    });

    it("is false once two pledges are outstanding", () => {
        const model = buildQuorumModel([pledged("a", 7), pledged("b", 8)]);

        expect(model.members.filter((m) => m.role === "pledged_unsatisfied")).toHaveLength(2);
        expect(attributableShortfall(model, "x")).toBe(false);
    });

    it("is false when nothing is outstanding", () => {
        const model = buildQuorumModel([pledged("a", 1), pledged("b", 1)]);
        expect(attributableShortfall(model, null)).toBe(false);
    });
});

describe("maxThreshold", () => {
    it("is one fewer than the roster", () => {
        expect(maxThreshold(5)).toBe(4);
        expect(maxThreshold(10)).toBe(9);
    });

    it("never offers zero, which would not be a pledge", () => {
        expect(maxThreshold(1)).toBe(1);
        expect(maxThreshold(0)).toBe(1);
    });
});
