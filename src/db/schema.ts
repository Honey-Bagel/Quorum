/**
 * Quorum — database schema
 *
 * Transcribed from quorum-design-doc.md § 6 "Core data model".
 *
 * Two rules run through this file and must not be relaxed:
 *   1. All money is integer cents. Never a float.
 *   2. All instants are `timestamptz` written as UTC. Timezone conversion
 *      happens at render, never in storage. (Design doc § 11, risk 5.)
 */

import {
    pgTable,
    uuid,
    text,
    integer,
    timestamp,
    date,
    pgEnum,
    uniqueIndex,
    index,
    real,
    boolean,
    numeric,
    primaryKey,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";

/* --- Enums --------------------------------------------------------------- */

export const memberRole = pgEnum("member_role", ["organizer", "member"]);

export const commitmentState = pgEnum("commitment_state", [
    "interested", // default on join
    "pledged", // has a conditional pledge outstanding
    "committed", // booked, locked in
    "out", // explicitly not coming
]);

export const segmentKind = pgEnum("segment_kind", ["arrival", "departure"]);

export const lodgingKind = pgEnum("lodging_kind", [
    "shared", // part of the shared booking, cost lives in an Expense
    "hotel", // paying separately
    "home", // lives locally, no lodging cost
    "hosted", // staying with someone, no lodging cost
]);

export const activityStatus = pgEnum("activity_status", [
    "proposed",
    "confirmed",
    "cancelled",
]);

export const rsvpState = pgEnum("rsvp_state", ["going", "not_going", "undecided"]);

export const pollVote = pgEnum("poll_vote", ["yes", "maybe", "no"]);

/* --- Users --------------------------------------------------------------- */

/**
 * Mirrors auth.users. The Supabase auth row is the source of truth for
 * identity; this table holds the profile fields the app needs to join on.
 */
export const users = pgTable("users", {
    id: uuid("id").primaryKey(), // == auth.users.id
    email: text("email").notNull(),
    displayName: text("display_name").notNull(),
    avatarUrl: text("avatar_url"),
    /** IANA zone, e.g. "America/Toronto". Never a raw UTC offset. */
    homeTimezone: text("home_timezone").notNull().default("UTC"),
    discordId: text("discord_id"),
    /** Venmo username, without the @. Rendered as a pay link in settle-up. */
    venmoHandle: text("venmo_handle"),
    /** paypal.me username. Rendered as a pay link in settle-up. */
    paypalHandle: text("paypal_handle"),
    /** Email notification preferences. Each defaults on. */
    notifyMentions: boolean("notify_mentions").notNull().default(true),
    notifyExpenses: boolean("notify_expenses").notNull().default(true),
    notifyTripUpdates: boolean("notify_trip_updates").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/* --- Trips --------------------------------------------------------------- */

export const trips = pgTable("trips", {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    destination: text("destination").notNull(),
    /** IANA zone of the destination — the axis the overlap window renders on. */
    destinationTimezone: text("destination_timezone").notNull(),
    /** Calendar dates, not instants: the nominal span of the trip. */
    startDate: date("start_date"),
    endDate: date("end_date"),
    decisionDeadline: timestamp("decision_deadline", { withTimezone: true }),
    /** Opaque token for the invite URL. */
    inviteCode: text("invite_code").notNull().unique(),
    /** Optional Discord webhook the organizer pastes in; quorum-met posts here. */
    discordWebhookUrl: text("discord_webhook_url"),
    /**
     * ISO 4217 code of the trip's base currency. Every `*Cents` column in the
     * trip is in minor units of THIS currency, so the solvers never see more
     * than one currency. Entries made in another currency keep their original
     * amount alongside (see `originalCurrency` on expenses/segments/lodging).
     */
    currency: text("currency").notNull().default("USD"),
    /** Google Places id + coordinates of the destination, when picked. */
    destinationPlaceId: text("destination_place_id"),
    destinationLat: real("destination_lat"),
    destinationLng: real("destination_lng"),
    /** Set when the trip is archived; archived trips leave the main list. */
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    /** When "Apply to expenses" last wrote rebalanced weights. */
    lastRebalancedAt: timestamp("last_rebalanced_at", { withTimezone: true }),
    /** Secret token for the subscribable calendar feed URL. Null until enabled. */
    calendarToken: text("calendar_token").unique(),
    createdBy: uuid("created_by")
        .notNull()
        .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/* --- Membership ---------------------------------------------------------- */

export const memberships = pgTable(
    "memberships",
    {
        id: uuid("id").primaryKey().defaultRandom(),
        tripId: uuid("trip_id")
            .notNull()
            .references(() => trips.id, { onDelete: "cascade" }),
        userId: uuid("user_id")
            .notNull()
            .references(() => users.id, { onDelete: "cascade" }),
        role: memberRole("role").notNull().default("member"),
        commitmentState: commitmentState("commitment_state")
            .notNull()
            .default("interested"),
        /** 1-6, assigned on join. Drives the pastel for this member everywhere. */
        colorIndex: integer("color_index").notNull().default(1),
        joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
    },
    (t) => [
        uniqueIndex("memberships_trip_user_idx").on(t.tripId, t.userId),
        index("memberships_trip_idx").on(t.tripId),
    ],
);

/* --- Segments (the per-person journey) ----------------------------------- */

/**
 * One leg of travel for a member. `datetimeUtc` is the instant the member is
 * on the ground at the destination (arrival) or leaves it (departure).
 * The overlap solver reads exactly these two fields plus membershipId.
 */
export const segments = pgTable(
    "segments",
    {
        id: uuid("id").primaryKey().defaultRandom(),
        membershipId: uuid("membership_id")
            .notNull()
            .references(() => memberships.id, { onDelete: "cascade" }),
        kind: segmentKind("kind").notNull(),
        datetimeUtc: timestamp("datetime_utc", { withTimezone: true }).notNull(),
        origin: text("origin"), // "YYZ", "Toronto", free text
        destination: text("destination"),
        carrier: text("carrier"),
        confirmationCode: text("confirmation_code"),
        /** Personal travel cost in cents. Null = not yet reported. */
        costCents: integer("cost_cents"),
        /** As entered, when entered in a currency other than the trip's. */
        originalCostMinor: integer("original_cost_minor"),
        originalCurrency: text("original_currency"),
        /** Units of trip currency per one unit of original currency, as applied. */
        fxRate: numeric("fx_rate", { precision: 20, scale: 10 }),
        /** Coordinates of `origin` (airport/city), for the arrivals map. */
        originLat: real("origin_lat"),
        originLng: real("origin_lng"),
        /** Raw pasted text this was extracted from, kept for audit. */
        parsedFromText: text("parsed_from_text"),
        createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    },
    (t) => [index("segments_membership_idx").on(t.membershipId)],
);

/* --- Segment changes ----------------------------------------------------- */

/**
 * An append-only audit of how each segment write moved the full-group window.
 *
 * `segments` records only the current state, so once a flight is edited the
 * window it used to produce is gone. The overview's standing shrink banner
 * needs exactly that lost number — "cuts the full-group window from 41h to
 * 19h" — so the pair is recorded at the moment of the write, when both halves
 * are in hand, rather than reconstructed afterwards from a history that does
 * not exist.
 *
 * Hours, not cents: this is a duration, and `overlap.ts` already rounds them
 * to one decimal. Invariant 1 governs money, and no money lives here.
 *
 * `segmentId` deliberately does NOT cascade — when a flight is deleted the
 * record that deleting it shrank the window is the part worth keeping.
 */
export const segmentChanges = pgTable(
    "segment_changes",
    {
        id: uuid("id").primaryKey().defaultRandom(),
        tripId: uuid("trip_id")
            .notNull()
            .references(() => trips.id, { onDelete: "cascade" }),
        /** Whose journey moved. Null once that membership is gone. */
        membershipId: uuid("membership_id").references(() => memberships.id, {
            onDelete: "set null",
        }),
        /** The segment as it stood after the write; null once deleted. */
        segmentId: uuid("segment_id").references(() => segments.id, {
            onDelete: "set null",
        }),
        /** Who performed the write — not always the traveller themselves. */
        changedBy: uuid("changed_by")
            .notNull()
            .references(() => users.id),
        /** "create" | "update" | "delete", as the banner phrases it. */
        action: text("action").notNull(),
        /** Full-group window hours immediately before and after the write. */
        beforeHours: real("before_hours").notNull(),
        afterHours: real("after_hours").notNull(),
        createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    },
    (t) => [index("segment_changes_trip_created_idx").on(t.tripId, t.createdAt)],
);

/* --- Lodging ------------------------------------------------------------- */

export const lodging = pgTable("lodging", {
    id: uuid("id").primaryKey().defaultRandom(),
    membershipId: uuid("membership_id")
        .notNull()
        .references(() => memberships.id, { onDelete: "cascade" }),
    kind: lodgingKind("kind").notNull().default("shared"),
    /** Only set when the member pays separately (kind = hotel). */
    costCents: integer("cost_cents"),
    originalCostMinor: integer("original_cost_minor"),
    originalCurrency: text("original_currency"),
    fxRate: numeric("fx_rate", { precision: 20, scale: 10 }),
    nights: integer("nights"),
    notes: text("notes"),
    /** Where they are staying, when picked from Places. */
    placeName: text("place_name"),
    placeId: text("place_id"),
    placeLat: real("place_lat"),
    placeLng: real("place_lng"),
});

/* --- Pledges (conditional commitment) ------------------------------------ */

export const pledges = pgTable(
    "pledges",
    {
        id: uuid("id").primaryKey().defaultRandom(),
        membershipId: uuid("membership_id")
            .notNull()
            .references(() => memberships.id, { onDelete: "cascade" }),
        /** "I will book if N others do." */
        thresholdCount: integer("threshold_count").notNull(),
        createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    },
    (t) => [uniqueIndex("pledges_membership_idx").on(t.membershipId)],
);

/* --- Expenses ------------------------------------------------------------ */

export const expenses = pgTable(
    "expenses",
    {
        id: uuid("id").primaryKey().defaultRandom(),
        tripId: uuid("trip_id")
            .notNull()
            .references(() => trips.id, { onDelete: "cascade" }),
        /** Who fronted the money. Multi-payer is modelled as multiple expenses. */
        payerId: uuid("payer_id")
            .notNull()
            .references(() => users.id),
        /** Trip-currency cents. The only amount the solvers read. */
        amountCents: integer("amount_cents").notNull(),
        /** As entered, when entered in a currency other than the trip's. */
        originalAmountMinor: integer("original_amount_minor"),
        originalCurrency: text("original_currency"),
        /** Units of trip currency per one unit of original currency, as applied. */
        fxRate: numeric("fx_rate", { precision: 20, scale: 10 }),
        description: text("description").notNull(),
        category: text("category"),
        /**
         * Set while this expense is kept in step with a confirmed activity:
         * cost each × the people going, split between them. Cleared the moment
         * someone edits the expense by hand — from then on it is an ordinary
         * expense and the activity stops rewriting it. Unique, because one
         * activity produces at most one expense.
         *
         * `set null` rather than cascade so a database-level delete can never
         * silently take money records with it; the activity actions remove a
         * still-linked expense explicitly.
         */
        activityId: uuid("activity_id").references(() => activities.id, {
            onDelete: "set null",
        }),
        occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
        createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    },
    (t) => [
        index("expenses_trip_idx").on(t.tripId),
        uniqueIndex("expenses_activity_idx").on(t.activityId),
    ],
);

/**
 * The single source of truth for who owes what.
 *
 * DESIGN CONSTRAINT (design doc § 6): the burden view and the settle-up math
 * must both read `weight` from this table. Never introduce a second place
 * where the share of an expense for a person is stored, or the two views can
 * silently disagree.
 *
 * Share = amountCents * (weight / sum of all weights on that expense).
 * An equal split is every included member at weight 1. Rebalancing writes here.
 */
export const expenseShares = pgTable(
    "expense_shares",
    {
        id: uuid("id").primaryKey().defaultRandom(),
        expenseId: uuid("expense_id")
            .notNull()
            .references(() => expenses.id, { onDelete: "cascade" }),
        userId: uuid("user_id")
            .notNull()
            .references(() => users.id, { onDelete: "cascade" }),
        /** Relative weight, not a percentage. Excluded members have no row. */
        weight: real("weight").notNull().default(1),
    },
    (t) => [uniqueIndex("expense_shares_expense_user_idx").on(t.expenseId, t.userId)],
);

/* --- Activities ---------------------------------------------------------- */

export const activities = pgTable(
    "activities",
    {
        id: uuid("id").primaryKey().defaultRandom(),
        tripId: uuid("trip_id")
            .notNull()
            .references(() => trips.id, { onDelete: "cascade" }),
        title: text("title").notNull(),
        status: activityStatus("status").notNull().default("proposed"),
        startsAtUtc: timestamp("starts_at_utc", { withTimezone: true }),
        endsAtUtc: timestamp("ends_at_utc", { withTimezone: true }),
        placeName: text("place_name"),
        /** Google Places id, when picked via autocomplete. */
        placeId: text("place_id"),
        placeLat: real("place_lat"),
        placeLng: real("place_lng"),
        estimatedCostCents: integer("estimated_cost_cents"),
        proposedBy: uuid("proposed_by")
            .notNull()
            .references(() => users.id),
        createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    },
    (t) => [index("activities_trip_idx").on(t.tripId)],
);

export const activityRsvps = pgTable(
    "activity_rsvps",
    {
        id: uuid("id").primaryKey().defaultRandom(),
        activityId: uuid("activity_id")
            .notNull()
            .references(() => activities.id, { onDelete: "cascade" }),
        userId: uuid("user_id")
            .notNull()
            .references(() => users.id, { onDelete: "cascade" }),
        state: rsvpState("state").notNull().default("undecided"),
    },
    (t) => [uniqueIndex("activity_rsvps_activity_user_idx").on(t.activityId, t.userId)],
);

/* --- Settlements --------------------------------------------------------- */

/**
 * A recorded repayment: `fromUserId` paid `toUserId` outside the app.
 *
 * Settle-up subtracts these from the debts derived from `expense_shares`;
 * they never touch the burden (a repayment moves money between members, it
 * does not change what the trip cost anyone). Trip-currency cents.
 */
export const settlements = pgTable(
    "settlements",
    {
        id: uuid("id").primaryKey().defaultRandom(),
        tripId: uuid("trip_id")
            .notNull()
            .references(() => trips.id, { onDelete: "cascade" }),
        fromUserId: uuid("from_user_id")
            .notNull()
            .references(() => users.id),
        toUserId: uuid("to_user_id")
            .notNull()
            .references(() => users.id),
        amountCents: integer("amount_cents").notNull(),
        note: text("note"),
        recordedBy: uuid("recorded_by")
            .notNull()
            .references(() => users.id),
        createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    },
    (t) => [index("settlements_trip_idx").on(t.tripId)],
);

/* --- Date poll ----------------------------------------------------------- */

/** A candidate date range for the trip, proposed before dates are fixed. */
export const datePollOptions = pgTable(
    "date_poll_options",
    {
        id: uuid("id").primaryKey().defaultRandom(),
        tripId: uuid("trip_id")
            .notNull()
            .references(() => trips.id, { onDelete: "cascade" }),
        startDate: date("start_date").notNull(),
        endDate: date("end_date").notNull(),
        createdBy: uuid("created_by")
            .notNull()
            .references(() => users.id),
        createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    },
    (t) => [index("date_poll_options_trip_idx").on(t.tripId)],
);

export const datePollVotes = pgTable(
    "date_poll_votes",
    {
        id: uuid("id").primaryKey().defaultRandom(),
        optionId: uuid("option_id")
            .notNull()
            .references(() => datePollOptions.id, { onDelete: "cascade" }),
        userId: uuid("user_id")
            .notNull()
            .references(() => users.id, { onDelete: "cascade" }),
        vote: pollVote("vote").notNull(),
    },
    (t) => [uniqueIndex("date_poll_votes_option_user_idx").on(t.optionId, t.userId)],
);

/* --- Rate limits --------------------------------------------------------- */

/** Fixed-window counters, keyed like "parse:<userId>". See src/lib/rate-limit.ts. */
export const rateLimits = pgTable(
    "rate_limits",
    {
        key: text("key").notNull(),
        windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
        count: integer("count").notNull().default(0),
    },
    (t) => [primaryKey({ columns: [t.key, t.windowStart] })],
);

/* --- Chat ---------------------------------------------------------------- */

export const messages = pgTable(
    "messages",
    {
        id: uuid("id").primaryKey().defaultRandom(),
        tripId: uuid("trip_id")
            .notNull()
            .references(() => trips.id, { onDelete: "cascade" }),
        /** Null for system messages emitted by the app. */
        authorId: uuid("author_id").references(() => users.id, { onDelete: "set null" }),
        body: text("body").notNull(),
        /** Set when this is a system card: "overlap_shrink", "quorum_met", ... */
        systemKind: text("system_kind"),
        /** Optional inline item reference, e.g. refType "activity". */
        refType: text("ref_type"),
        refId: uuid("ref_id"),
        createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    },
    (t) => [index("messages_trip_created_idx").on(t.tripId, t.createdAt)],
);

/* --- Relations ----------------------------------------------------------- */

export const usersRelations = relations(users, ({ many }) => ({
    memberships: many(memberships),
}));

export const tripsRelations = relations(trips, ({ many, one }) => ({
    memberships: many(memberships),
    expenses: many(expenses),
    activities: many(activities),
    messages: many(messages),
    creator: one(users, { fields: [trips.createdBy], references: [users.id] }),
}));

export const membershipsRelations = relations(memberships, ({ one, many }) => ({
    trip: one(trips, { fields: [memberships.tripId], references: [trips.id] }),
    user: one(users, { fields: [memberships.userId], references: [users.id] }),
    segments: many(segments),
    lodging: many(lodging),
}));

export const segmentsRelations = relations(segments, ({ one }) => ({
    membership: one(memberships, {
        fields: [segments.membershipId],
        references: [memberships.id],
    }),
}));

export const segmentChangesRelations = relations(segmentChanges, ({ one }) => ({
    trip: one(trips, { fields: [segmentChanges.tripId], references: [trips.id] }),
    membership: one(memberships, {
        fields: [segmentChanges.membershipId],
        references: [memberships.id],
    }),
    changedByUser: one(users, {
        fields: [segmentChanges.changedBy],
        references: [users.id],
    }),
}));

export const expensesRelations = relations(expenses, ({ one, many }) => ({
    trip: one(trips, { fields: [expenses.tripId], references: [trips.id] }),
    payer: one(users, { fields: [expenses.payerId], references: [users.id] }),
    shares: many(expenseShares),
}));

export const expenseSharesRelations = relations(expenseShares, ({ one }) => ({
    expense: one(expenses, {
        fields: [expenseShares.expenseId],
        references: [expenses.id],
    }),
    user: one(users, { fields: [expenseShares.userId], references: [users.id] }),
}));

export const activitiesRelations = relations(activities, ({ one, many }) => ({
    trip: one(trips, { fields: [activities.tripId], references: [trips.id] }),
    rsvps: many(activityRsvps),
}));

export const settlementsRelations = relations(settlements, ({ one }) => ({
    trip: one(trips, { fields: [settlements.tripId], references: [trips.id] }),
}));

export const datePollOptionsRelations = relations(datePollOptions, ({ one, many }) => ({
    trip: one(trips, { fields: [datePollOptions.tripId], references: [trips.id] }),
    votes: many(datePollVotes),
}));

export const datePollVotesRelations = relations(datePollVotes, ({ one }) => ({
    option: one(datePollOptions, {
        fields: [datePollVotes.optionId],
        references: [datePollOptions.id],
    }),
}));

export const messagesRelations = relations(messages, ({ one }) => ({
    trip: one(trips, { fields: [messages.tripId], references: [trips.id] }),
    author: one(users, { fields: [messages.authorId], references: [users.id] }),
}));
