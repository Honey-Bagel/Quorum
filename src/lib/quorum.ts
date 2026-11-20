/**
 * Quorum solver — design doc § 4, the third pillar (week 8).
 *
 * The mechanic, in the design doc's words, is "not a status field — a
 * mechanic." A member pledges *"I'll book if N others do."* That is a
 * conditional, and a group of conditionals does not resolve by counting.
 *
 * WHY THIS IS A FIXED POINT AND NOT A COMPARISON
 *
 * `pledgeCount >= threshold` is the obvious implementation and it is wrong,
 * because it treats every pledge as if it were already honoured. Take four
 * pledgers: three who each said "if 2 others do" and one who said "if 3 others
 * do". A naive count sees four pledges and calls every threshold met. But the
 * fourth person needs three others and only three other pledges exist, each of
 * which is itself conditional — so if their conditions fail, the fourth has
 * nobody. The question is not how many pledges there are; it is whether any
 * self-consistent set of them exists.
 *
 * So quorum is met when a *stable set* exists: a set in which every pledger's
 * threshold is satisfied by the others in that same set. Reach it by starting
 * from everyone and iteratively dropping each pledger whose threshold exceeds
 * `size - 1` (the others available to them) until nothing more drops. That
 * terminates because the set only ever shrinks, and it lands on the unique
 * largest stable set — a pledger dropped because no set this large can satisfy
 * them cannot be a member of any stable subset either.
 *
 * WHO COUNTS AS "OTHERS"
 *
 * Committed members count and are never dropped. Somebody who has already
 * booked is the strongest possible satisfaction of "if others do" — they are
 * not conditional, they are done. Excluding them would mean the first person
 * brave enough to book stops helping anyone else's condition, which inverts
 * the whole point: this mechanic exists to break the nobody-goes-first
 * deadlock, not to penalise the person who goes first.
 *
 * Members who are `out` are excluded outright, and members who are merely
 * `interested` do not count toward anyone's threshold — interest is not a
 * commitment, and treating it as one would make quorum a number the group
 * never actually agreed to.
 *
 * PRIVACY (design doc § 4: "Pledges show as a count without exposing who's
 * wavering")
 *
 * This module knows identities because it cannot solve the fixed point without
 * knowing whose threshold is whose. The redaction happens at the boundary:
 * `publicQuorumView` strips it, and that is what the server sends to the
 * client. At 4-10 people, naming who pledged what is the same
 * de-anonymization-by-elimination risk that killed private budget ceilings
 * in § 9.
 *
 * Pure functions, no I/O, no imports. Tested in __tests__/quorum.test.ts.
 */

/** The commitment states a member can be in. Mirrors the db enum. */
export type CommitmentState = "interested" | "pledged" | "committed" | "out";

/** One member's standing, as the solver needs it. */
export interface QuorumMember {
    memberId: string;
    state: CommitmentState;
    /**
     * "I'll book if N others do." Null when this member has no pledge on
     * record, which is every state but `pledged` — and can also happen to a
     * `pledged` member whose row went missing, which is read as a threshold of
     * 0 rather than as a crash.
     */
    thresholdCount: number | null;
}

/** Why a member is or is not inside the stable set. */
export type QuorumRole =
    /** Already booked. Anchors the set; never dropped. */
    | "committed"
    /** Pledged, and their threshold is satisfied by the others in the set. */
    | "pledged_satisfied"
    /** Pledged, but the stable set is too small for their condition. */
    | "pledged_unsatisfied"
    /** Interested only — does not count toward anyone's threshold. */
    | "interested"
    /** Said they are not coming. */
    | "out";

export interface QuorumMemberState {
    memberId: string;
    state: CommitmentState;
    thresholdCount: number | null;
    role: QuorumRole;
    /** True when this member is inside the stable set. */
    inSet: boolean;
    /**
     * How many more people this member's condition still needs, measured
     * against the stable set. 0 once satisfied, null when they have no pledge.
     */
    shortBy: number | null;
}

export interface QuorumModel {
    /** Members in the stable set: committed plus satisfied pledgers. */
    setSize: number;
    /** How many pledges exist at all, satisfied or not. */
    pledgeCount: number;
    /** How many of those pledges the stable set satisfies. */
    satisfiedCount: number;
    /** Already booked. Inside the set by definition. */
    committedCount: number;
    /** Interested but not pledged or committed. */
    interestedCount: number;
    /** Explicitly not coming. */
    outCount: number;
    /** Roster size, every state included. */
    total: number;
    /**
     * True when a stable set exists that closes at least one pledge.
     *
     * Committed members alone do not meet quorum: quorum is a statement about
     * conditionals resolving, and a trip where two people booked and nobody
     * pledged has no condition to resolve. The overview says "2 committed" in
     * that case, which is both true and the more useful sentence.
     */
    met: boolean;
    /**
     * The unmet pledge closest to closing, and how many more people would
     * close it — the "one more to go" sentence. Null once quorum is met, or
     * when no outstanding pledge could be met by a roster this size.
     */
    nextThreshold: { threshold: number; needed: number } | null;
    /** The binding threshold once met: the largest one the set satisfies. */
    bindingThreshold: number | null;
    /** Per-member detail. NEVER send this to the client unredacted. */
    members: QuorumMemberState[];
}

/**
 * Solve the stable set and describe it.
 *
 * `members` is the whole roster in any order; the result's `members` array
 * preserves that order, so a caller can zip it against its own roster.
 */
export function buildQuorumModel(members: QuorumMember[]): QuorumModel {
    const roster = members.filter((m) => m.state !== "out");

    // Committed members anchor the set. They are not conditional, so no
    // iteration can drop them.
    const committed = roster.filter((m) => m.state === "committed");

    const pledgers = roster
        .filter((m) => m.state === "pledged")
        .map((m) => ({ memberId: m.memberId, threshold: Math.max(0, m.thresholdCount ?? 0) }));

    // The fixed point. Start optimistic — everyone who is not merely
    // interested — and shrink until stable.
    let survivors = pledgers.slice();
    for (;;) {
        const size = committed.length + survivors.length;
        // Each pledger counts the *others*, so one fewer than the set.
        const others = size - 1;
        const kept = survivors.filter((p) => p.threshold <= others);
        if (kept.length === survivors.length) break;
        survivors = kept;
    }

    const satisfiedIds = new Set(survivors.map((p) => p.memberId));
    const setSize = committed.length + survivors.length;

    // Quorum needs a conditional to have resolved. Committed members alone are
    // a fact, not a quorum.
    const met = survivors.length > 0;

    const bindingThreshold = met
        ? survivors.reduce((max, p) => Math.max(max, p.threshold), 0)
        : null;

    // The shortfall sentence, for the not-yet case. Of the pledges the set
    // failed to satisfy, the one closest to satisfaction is the one worth
    // reporting: it is the one the next person to pledge would close.
    let nextThreshold: QuorumModel["nextThreshold"] = null;
    if (!met) {
        const unmet = pledgers
            .filter((p) => !satisfiedIds.has(p.memberId))
            .map((p) => ({
                threshold: p.threshold,
                // The pledger needs `threshold` OTHERS, and the set (which
                // does not include an unsatisfied pledger) supplies `setSize`
                // of them. The screen says "N more people to close it", so N
                // counts other people only: the pledger has already said
                // yes and joins the set the moment it closes. Always >= 1 here,
                // since a threshold <= setSize would have survived the solve.
                needed: p.threshold - setSize,
            }))
            .filter((p) => p.needed > 0)
            .sort((a, b) => a.needed - b.needed);

        nextThreshold = unmet[0] ?? null;
    }

    const states: QuorumMemberState[] = members.map((m) => {
        if (m.state === "out") {
            return {
                memberId: m.memberId,
                state: m.state,
                thresholdCount: m.thresholdCount,
                role: "out",
                inSet: false,
                shortBy: null,
            };
        }

        if (m.state === "committed") {
            return {
                memberId: m.memberId,
                state: m.state,
                thresholdCount: m.thresholdCount,
                role: "committed",
                inSet: true,
                shortBy: null,
            };
        }

        if (m.state === "pledged") {
            const threshold = Math.max(0, m.thresholdCount ?? 0);
            const satisfied = satisfiedIds.has(m.memberId);

            return {
                memberId: m.memberId,
                state: m.state,
                thresholdCount: m.thresholdCount,
                role: satisfied ? "pledged_satisfied" : "pledged_unsatisfied",
                inSet: satisfied,
                // Other people still needed: the set they would join supplies
                // `setSize` others (an unsatisfied pledger is not in it).
                shortBy: satisfied ? 0 : Math.max(0, threshold - setSize),
            };
        }

        return {
            memberId: m.memberId,
            state: m.state,
            thresholdCount: m.thresholdCount,
            role: "interested",
            inSet: false,
            shortBy: null,
        };
    });

    return {
        setSize,
        pledgeCount: pledgers.length,
        satisfiedCount: survivors.length,
        committedCount: committed.length,
        interestedCount: roster.filter((m) => m.state === "interested").length,
        outCount: members.length - roster.length,
        total: members.length,
        met,
        nextThreshold,
        bindingThreshold,
        members: states,
    };
}

/* --- The privacy boundary ------------------------------------------------ */

/**
 * What a client is allowed to know about a member's commitment.
 *
 * Commitment *state* is public — "3 committed" is on the comp, and a member
 * marking themselves out is information the group needs in order to plan. The
 * *threshold* is not: "Maya will book if 4 others do" is precisely the
 * sentence design doc § 4 forbids.
 */
export interface PublicMemberCommitment {
    memberId: string;
    state: CommitmentState;
    /** Only ever populated for the reader's own row. */
    role: QuorumRole | null;
    /** Only ever populated for the reader's own row. */
    thresholdCount: number | null;
    /** Only ever populated for the reader's own row. */
    shortBy: number | null;
}

export interface PublicQuorumView {
    setSize: number;
    pledgeCount: number;
    satisfiedCount: number;
    committedCount: number;
    interestedCount: number;
    outCount: number;
    total: number;
    met: boolean;
    nextThreshold: { threshold: number; needed: number } | null;
    bindingThreshold: number | null;
    members: PublicMemberCommitment[];
    /** The reader's own row, pulled out because every control needs it. */
    viewer: PublicMemberCommitment | null;
}

/**
 * Strip per-member thresholds for everyone but the reader.
 *
 * This is the function the server calls before the model crosses to the
 * client. It lives beside the solver rather than in the view layer
 * deliberately: the redaction belongs next to the thing being redacted, so a
 * new screen cannot reach for the raw model without walking past this comment.
 *
 * Note what survives: the aggregate counts, and `nextThreshold` — a threshold
 * *value* with no name attached. When exactly one pledge is outstanding, that
 * value is attributable by elimination, so `attributableShortfall` below says
 * when the caller must suppress it. The aggregate counts themselves are
 * unavoidable: they are the feature.
 */
export function publicQuorumView(
    model: QuorumModel,
    viewerMemberId: string | null,
): PublicQuorumView {
    const members: PublicMemberCommitment[] = model.members.map((m) => {
        const isViewer = viewerMemberId !== null && m.memberId === viewerMemberId;

        return {
            memberId: m.memberId,
            state: m.state,
            role: isViewer ? m.role : null,
            thresholdCount: isViewer ? m.thresholdCount : null,
            shortBy: isViewer ? m.shortBy : null,
        };
    });

    return {
        setSize: model.setSize,
        pledgeCount: model.pledgeCount,
        satisfiedCount: model.satisfiedCount,
        committedCount: model.committedCount,
        interestedCount: model.interestedCount,
        outCount: model.outCount,
        total: model.total,
        met: model.met,
        nextThreshold: model.nextThreshold,
        bindingThreshold: model.bindingThreshold,
        members,
        viewer: members.find((m) => m.memberId === viewerMemberId) ?? null,
    };
}

/**
 * Whether reporting the shortfall would name the person it belongs to.
 *
 * `nextThreshold` is anonymous in aggregate but not when there is only one
 * unsatisfied pledge to attribute it to — with a single outstanding pledge,
 * "3 more needed" is that one person's number, and anyone counting the roster
 * can say whose. The reader's own pledge is exempt: they already know their
 * own threshold, so a shortfall they can only attribute to themselves reveals
 * nothing.
 *
 * The card calls this and falls back to the count alone when it returns true.
 */
export function attributableShortfall(
    model: QuorumModel,
    viewerMemberId: string | null,
): boolean {
    const unsatisfied = model.members.filter((m) => m.role === "pledged_unsatisfied");

    if (unsatisfied.length !== 1) return false;
    return unsatisfied[0].memberId !== viewerMemberId;
}

/**
 * The largest threshold a member could pledge and still have it be meetable.
 *
 * A pledge of "if 9 others do" on a five-person trip can never resolve, and
 * offering it in the picker would be offering a dead end. One fewer than the
 * roster, floored at 1 — "I'll book if 0 others do" is not a pledge, it is
 * committing, and the dialog offers that separately.
 */
export function maxThreshold(rosterSize: number): number {
    return Math.max(1, rosterSize - 1);
}
