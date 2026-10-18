## Context

Quorum is a CS4800 term project: a trip coordinator for online friend groups
where everyone arrives from a different city at a different time, having spent
wildly different amounts to get there.

**The headline claim:** *"Existing tools split the bill evenly and call it
fair. This one knows what it actually cost each person to be there."*

Read these before writing code — they are the source of truth and they are
already written, so do not re-derive product or visual decisions:

| File | What it holds |
|---|---|
| `AGENTS.md` | **The seven invariants. Read first.** |
| `PLAN.md` | **The remaining work, in six phases, and the scope decisions behind it. This is the task list.** |
| `README.md` | Stack, setup, build order |
| `PRODUCT.md` | Users, positioning, scope, principles |
| `quorum-design-doc.md` | Full design doc, data model, ten-week plan, rationale |
| `DESIGN.md` | Visual system — colors, type, layout, components |
| `mockups/` | Seven approved screens as working HTML. **Match these.** |

`mockups/assets/quorum.js` marks its fake data with comments naming the real
module that replaces it (`STUB: lib/burden.ts`, etc.). Those modules now exist,
and `overlap`, `burden` and the expense split are all rendered from real data.

**This is Next.js 16.3.5.** `AGENTS.md` warns that it differs from training
data; the docs ship in `node_modules/next/dist/docs/`. Read the relevant guide
before writing framework code. Three things that have caught sessions so far:

- The React Compiler lint rules are on and they are errors, not warnings.
  `setState` inside an effect fails `react-hooks/set-state-in-effect`. To reset
  a component's state when props change, **key the component** so it remounts —
  do not sync props into state in an effect.
- `react-hooks/purity` rejects `Date.now()` during render **and it applies to
  async Server Components too** — this bit week 5. Read the clock inside a data
  function (see `todayAtDestination` in `src/lib/expenses.ts`), not in the JSX.
- Server actions are `useActionState(action, initial)` with the action bound as
  `action.bind(null, tripId)`.

## Where the project stands

**Weeks 1-7 are done. Week 8 is next** — conditional commitment and the
deadline countdown. Design doc § 7 has the milestone; there is no written
brief for it yet.

Verified at handoff time: **185 tests passing, typecheck clean, lint clean,
production build succeeds, all 13 tables live in Supabase.** The database
contains 1 user, 1 membership ("PP Meetup", Portland), 0 segments — a live
check ran against it this session and cleaned up after itself.

### Weeks 1-2, complete

- **Scaffold** — Next.js 16 (App Router) + TypeScript + Tailwind v4.
- **Design system ported** — `src/app/globals.css` carries the DESIGN.md tokens
  into Tailwind `@theme` plus the full `q-*` component layer lifted from the
  mockups.
- **Schema** — `src/db/schema.ts`, 13 tables, migrations in
  `drizzle/0000_fair_brood.sql` and `drizzle/0001_condemned_paper_doll.sql`,
  **both applied to the live database**.
- **The four solvers, tested** — `overlap.ts` (window, drop-one, shrink
  warnings, pickup clustering), `burden.ts` (burden + debt simplification
  sharing one `shareOf()`), `rebalance.ts` (the 0→1 dial).
- **Supporting layers** — `auth.ts` (membership guards), `extract.ts`
  (Anthropic parsing, structurally unable to write), `format.ts` (money +
  timezones), `supabase.ts`, `proxy.ts`.
- **Auth** — `/sign-in` with Discord OAuth and email magic link; Discord
  degrades to a readable message until configured, so email works today.
- **Trip creation** — `/trips/new`, with the IANA destination zone a required
  field, not a guess. Trip + organizer membership in one transaction.
- **Invite flow** — `/join/[code]` handles signed-out, already-member, and
  ready-to-join. Joining assigns the next unused `colorIndex`.
- **App shell** — sidebar, top bar, phone tab bar, all reading one `TRIP_NAV`
  model in `src/components/nav.ts`. Add a section there, not in two places.

### Week 3, complete — journeys

All four parts at `/trips/[tripId]/journeys`: segment entry (`SegmentDialog`),
paste-to-parse through `extractConfirmation` (returns a candidate, writes
nothing — invariant 4), the `PresenceTimeline` built by `buildTimeline()`, and
shrink warnings from `compareWindows`. `DropOnePanel` and `PickupSuggestions`
render the counterfactuals.

Two decisions worth knowing, both settled with the user:

- **A member missing a leg is shown but excluded from the window math.** Their
  bar renders open-ended and hatched with a label naming the missing leg.
  Including them would let one unentered flight silently collapse the group
  window to nothing.
- **The day axis is built from real zone offsets, not a 24-hour modulus.** A
  test covers the 25-hour fall-back day (1 Nov 2026, America/Los_Angeles); a
  naive implementation puts that departure at 50% instead of 51.02%.

**Still not exercised against a live Anthropic response.** The parse action and
review UI were tested through their own code paths, but no real confirmation
email has been pasted into a running dev server. This is the one claim in the
project not end-to-end verified, and it has now survived two sessions of being
called "a five-minute check". Worth actually doing.

### Week 4, complete — the dashboard and lodging

The presence timeline on the overview, the stat row (`TripStats`), lodging at
`/trips/[tripId]/lodging`, and the standing shrink banner backed by a new
`segment_changes` table.

Decisions worth knowing:

- **`segment_changes` is a new table** because `segments` has no history: once
  a flight is edited, the window it used to produce is gone, and that lost
  number is exactly what the banner's sentence needs. `segmentId` is
  `ON DELETE SET NULL`, not cascade. Writing it is best-effort in a try/catch —
  the segment write has already committed and is the user's actual intent.
- **The banner retires itself.** `recentShrink` compares the current window
  against the recorded `afterHours`, so restoring the window removes the
  warning. Dismissal is per-reader in `sessionStorage`, keyed by change id.
- **The Quorum card counts commitment states, not pledges.** `pledges` is week
  8 and empty. Week 8 adds the threshold rather than replacing the card.
- **`lib/lodging-kinds.ts` is split from `lib/lodging.ts` on purpose.** The
  dialog is a client component, and importing kinds from the db-backed module
  pulled `postgres` into the browser bundle. Pure data and predicates live in
  `-kinds`; anything that queries lives in `lodging.ts`. **This seam recurs —
  see `expense-categories.ts`.**

### Week 5, complete — expenses and share assignment

All four parts of the week-5 brief are built, at `/trips/[tripId]/expenses`.

- **Expense entry** — `saveExpense` in `expenses/actions.ts`. Amount is typed
  in dollars and becomes integer cents exactly once, server-side. The expense
  and its share rows write **in a transaction**: an amount saved without its
  split divides among nobody, and a split without its expense belongs to
  nothing. Both halves land or neither does.
- **Share assignment** — `expense_shares` is the single source of truth. One
  row per included member at `weight` 1; **excluded members have no row at
  all**, never a zero-weight one. `toggleExpenseShare` is the quick path from
  the detail panel: including someone inserts their row, excluding them deletes
  it, and there is no third state to get out of step.
- **Real expenses reach the burden.** `buildCostModel` now takes a fourth
  argument and passes it to `computeBurden(inputs, expenses)`. The cost card's
  "Shared expenses join this in week 5" footnote is gone.
- **The list screen** — table with a phone stacked-card variant, category and
  payer filters, and the detail panel with per-member include/exclude toggles.

Four decisions worth knowing:

- **The weight stepper is deliberately not built** — settled with the user.
  The comp draws a ± stepper beside each name; weights are week 7's rebalancing
  dial, and the column it writes (`expense_shares.weight`) is already here
  holding 1 for everyone, which is exactly an equal split. Week 5 shipped the
  half that is meaningful without the dial: whether someone is on the expense
  at all. `SplitEditor` in `ExpenseList.tsx` is where the stepper goes.
- **`toBurdenExpenses` is the user-id/membership-id seam** — also settled with
  the user. `expense_shares.userId` is a *user* id, because a debt is owed by a
  person; `computeBurden` keys rows by *membershipId*, because burden is a fact
  about participation in one trip. Both are right. One documented mapping in
  `lib/expenses.ts` translates, so neither the schema nor the tested solver had
  to change. A share belonging to someone no longer on the roster is dropped
  rather than mapped to a blank key — but their weight still counted when
  `splitCents` ran, because removing someone should not silently re-divide an
  expense they were part of.
- **An expense cannot be emptied to nobody.** `toggleExpenseShare` refuses the
  last removal and says why. An expense split between no one has an amount that
  divides among no one and would drop silently out of every burden total. The
  read layer still reports `orphaned` for any such row that exists, and the
  screen flags it rather than hiding it.
- **An expense's date is anchored at noon in the destination zone.** Expenses
  are logged by day — nobody records that dinner was at 19:42 — and noon is the
  hour furthest from both boundaries, so no DST transition or rendering zone
  can push it onto the adjacent date.

**`parseDollarsToCents` now lives in `src/lib/money.ts`.** It was duplicated
byte-for-byte in the journeys and lodging actions; week 5 was the third use, so
it was lifted as the previous handoff predicted. Both callers now import it.

Verified against the live database, then cleaned up: amounts round-trip as
integer cents; a $100 three-way split distributes as 3334+3333+3333 summing
exactly to the total; an excluded member has no row rather than a zero; burden
and settle-up agree on real rows (invariant 3); and deleting an expense
cascades its shares. The database was left exactly as found.

### Weeks 6 and 7, complete — settle-up, burden view, rebalancing

Built together in one session at the user's explicit direction. The scope
question was put to them first, because design doc § 7 puts "Total burden view
+ rebalancing" in week 7 while `mockups/balance.html` draws it on the same
screen as week 6's settle-up: they chose the whole comp, slider included.

Everything at `/trips/[tripId]/balance`, matching the comp.

- **`src/lib/balance.ts`** — the view model. `buildBurdenChart`,
  `buildSettleModel`, `buildBalanceModel`, and `REBALANCE_STOPS` (the three
  labelled dial positions). Composition only; nothing here divides money.
- **`BalanceScreen`** owns the interactive state, because the comp's state
  spans the page — the Settle up button is in the header, the panel it opens is
  at the bottom, and the dial drives the chart above it as well as the preview
  beside it. Everything it renders takes what it needs as props.
- **`BalanceStats`, `BurdenChart`, `RebalancePanel`, `SettleUpList`** — the
  four components the comp's header comment names.
- **`balance/actions.ts`** — `applyRebalance` and `resetWeights`.

Six decisions worth knowing:

- **`lib/settle.ts` was not created**, as the previous handoff instructed.
  `simplifyDebts` stays in `burden.ts` beside `computeBurden` so the two cannot
  drift (invariant 3). The comp's header comment predates that decision.
- **The burden chart is a client component**, which is a departure from the
  other screens. The dial rewrites every bar on every drag frame, and a round
  trip per frame would make it feel broken. This is safe because `burden.ts`
  imports nothing and `rebalance.ts` imports only `burden.ts` — neither
  reaches `@/db`. The seam that matters (`toBurdenExpenses`) is crossed
  server-side, so the browser only ever receives opaque membership ids and
  integer cents. `npm run build` confirms it.
- **`applyRebalance` takes only the dial position, never the weights.** The
  client sends a number 0..1; the server re-reads the expenses and recomputes
  `previewRebalance` itself. Accepting a client-supplied weight map would let
  anyone POST an arbitrary division of other people's money, and the preview
  the user approved is fully reproducible from the dial position. Same reasoning
  as invariant 4 — a number that arrived from outside is a candidate, not a
  fact.
- **Reset is a write, not a slider move.** Once Apply has stored fractional
  weights, moving the slider back to zero changes the preview but not the
  database. `resetWeights` writes `weight = 1` directly rather than
  reconstructing "dial at 0" through the solver, which avoids a rounding drift
  where resetting twice produces subtly different weights. It requires a
  `confirm=even` field so an empty POST cannot discard the group's division.
- **Settle-up stores nothing.** There is no `settlements` table and the comp
  has no "mark as paid" control, so the transfer list recomputes from the
  expense rows on every load. A transfer disappears when the expenses behind it
  change, which is correct — the debt itself changed. **If the user asks to
  mark debts settled, that is a schema decision to raise, not invent.**
- **"Simplified from N" is only said when it simplified something.** The comp
  hard-codes "3 transfers, simplified from 9"; a real trip where the naive
  count equals the simplified count would be claiming a saving of zero, so the
  caption drops the clause.

**Export renders disabled**, with a screen-reader note saying calendar export
arrives in week 9 — settled with the user. It holds its place in the header the
way the Quorum card does for pledges.

Verified against the live database, then cleaned up (the script was deleted and
the database left exactly as found — 1 trip, 1 user, 0 expenses, as before):
amounts round-trip as integer cents; $91.00 three ways splits 3034+3033+3033;
`toBurdenExpenses` keys everything to membership ids; **burden and settle-up
agree on real rows (invariant 3)**; simplification beat the naive count 2 vs 4;
fractional weights persist through the `real` column; the stored rebalance
narrowed the spread **from $492.02 to $0.01** while preserving all 234,700
cents; every expense still summed exactly after rebalancing; reset restored an
exact even split; and deleting an expense cascaded its shares.

**No schema change was needed.** `expense_shares.weight` is already `real`, so
fractional weights store without migration.

One thing to know for week 8: **`users.id` has no database default** — it
mirrors `auth.users.id`, so a live-check script inserting a user must generate
its own uuid. This cost a run.

### Stub labels were wrong and are now fixed

The `ComingSoon` stubs claimed weeks that did not match design doc § 7. Balance
said "Week 5" when it is week 6 — this is what made week 5 look unfinished.
Corrected. **Activities and Chat are not in the ten-week plan at all**: both
were added to PRODUCT.md by the user on 2026-09-14 and extend the design doc,
so their stubs now read "Planned" rather than inventing a schedule. If the user
has weeks in mind for them, they will say so.

### Routes and where things live

```
/                          landing; redirects to /trips when signed in
/sign-in                   Discord + magic link          src/app/(auth)/
/auth/callback             code -> session               src/app/auth/callback/
/trips                     trip list
/trips/new                 create a trip
/join/[code]               invite landing
/trips/[tripId]            overview — stat row, timeline, cost, shrink banner
/trips/[tripId]/invite     copyable invite link
/trips/[tripId]/journeys   segments, presence timeline, paste-to-parse
/trips/[tripId]/lodging    lodging kind + separately-paid cost, per member
/trips/[tripId]/expenses   expenses, share assignment, split detail panel
/trips/[tripId]/balance    burden chart, rebalance dial, settle-up transfers
/trips/[tripId]/{activities,chat}   stubs, not in the ten-week plan
```

```
src/lib/trips.ts        trip + roster reads, all behind requireMembership
src/lib/journeys.ts     segment reads, buildTimeline, dropOneRows, pickups
src/lib/lodging.ts      lodging reads, lodgingCentsByMember, lodgingUnreported
src/lib/lodging-kinds.ts  the four kinds + kindTakesCost — PURE, no db import
src/lib/expenses.ts     listExpenses (costs each split via splitCents),
                        toBurdenExpenses (the user->membership seam),
                        expenseTotalCents, expenseCategories,
                        todayAtDestination
src/lib/expense-categories.ts  categories + icon names — PURE, client-safe
src/lib/money.ts        parseDollarsToCents, centsToDollarInput — PURE.
                        The one dollars-to-cents boundary, all three actions
src/lib/overview.ts     buildCostModel, buildCommitmentModel — the dashboard
                        view model, composing burden + roster + lodging + expenses
src/lib/balance.ts      buildBalanceModel, buildBurdenChart, buildSettleModel,
                        REBALANCE_STOPS — the balance screen's view model. PURE
src/lib/changes.ts      recentShrink (the standing banner), relativeTime
src/lib/invite.ts       invite codes (CSPRNG), nextColorIndex, inviteUrl
src/lib/timezones.ts    IANA options for the trip form
src/app/trips/actions.ts                    createTrip, joinTrip
src/app/(auth)/actions.ts                   signInWithEmail, ..., signOut
src/app/trips/[tripId]/journeys/actions.ts  saveSegment, deleteSegment,
                                            parseConfirmation
src/app/trips/[tripId]/lodging/actions.ts   saveLodging, deleteLodging
src/app/trips/[tripId]/expenses/actions.ts  saveExpense, deleteExpense,
                                            toggleExpenseShare
src/app/trips/[tripId]/balance/actions.ts   applyRebalance, resetWeights
src/components/   Avatar, Sidebar, TopBar, TripNav, InviteLink,
                  JourneyList, SegmentDialog, PresenceTimeline,
                  DropOnePanel, PickupSuggestions, TripStats,
                  CostPerPersonCard, UpcomingCard, StandingShrinkBanner,
                  LodgingList, ExpenseList, BalanceScreen, BalanceStats,
                  BurdenChart, RebalancePanel, SettleUpList
```

### Not started

Weeks 8-10: conditional commitment, polish, deploy. Also not built: no trip
settings or edit screen, no way to remove a member or regenerate an invite
code, no email sending (`RESEND_API_KEY` is blank).

Two small gaps left in the timeline deliberately, in no brief so far:

- The comp's sort control and days/hours scale toggle are not built; the filter
  pills are. Worth a polish pass in week 9.
- A confirmation containing both legs saves one at a time — the banner says how
  many others were found and invites a second paste.

## Your task: phase 1 of PLAN.md — conditional commitment

**Read [PLAN.md](PLAN.md) first.** A scoping session on 2026-10-17 audited the
tree and wrote the remaining work as six phases. That document is the task
list; this one is the history. Phase 1 is design doc week 8.

**Four scope decisions were settled with the user on 2026-10-17. Do not
re-ask them:**

1. **Activities and Chat are in scope** (phases 3 and 4). Both have approved
   comps and migrated tables.
2. **Degraded-first for external keys.** Every feature that wants a blank key
   ships working without it, the way Discord sign-in already does. Nothing is
   blocked on a purchase.
3. **No `settlements` table.** Settle-up stays recomputed from expense rows.
   This closes the "if the user asks to mark debts settled" question the
   week 6-7 notes left open — it was asked and answered: leave it.
4. **A full trip settings screen** (phase 2), because the decision deadline is
   currently only settable at trip creation.

**No schema change is needed for any phase.** `pledges`, `activities`,
`activity_rsvps` and `messages` are all already migrated and live.

One correction to the stub-labels note above: Activities and Chat read
"Planned" because they have no *week* in design doc § 7, not because they were
unscoped. They are in PRODUCT.md and they are being built.

The pieces that exist and are waiting for phase 1:

1. **The `pledges` table is in the schema and empty.** Week 4's Quorum card on
   the overview counts `memberships.commitmentState` instead, and its handoff
   note says week 8 adds the threshold rather than replacing the card. Read
   `buildCommitmentModel` in `src/lib/overview.ts` before changing it.
2. **`trips.decisionDeadline` is already a column** and the overview's stat row
   already renders a countdown from it (`daysUntil` in `format.ts`). What is
   missing is anything that *happens* at the deadline.
3. **Emails need `RESEND_API_KEY`**, which is blank — and it is staying blank
   for now. Per decision 2, build `src/lib/email.ts` so a missing key logs and
   returns instead of throwing. Quorum-met and deadline notices work in-app as
   system cards today and gain email the moment a key is set.

Two things PLAN.md asks of phase 1 that are easy to under-build:

- **`lib/quorum.ts` is the fourth solver, not a comparison.** "I book if N
  others do" means quorum is met when a stable set exists in which every
  pledger's threshold is satisfied by the *others* in it — a fixed point, not
  `count >= threshold`. Reach it by iteratively dropping pledgers whose
  threshold exceeds `count - 1` until the set stops shrinking. It is pure, it
  imports nothing, and **it needs its own test file** per AGENTS.md.
- **Pledge counts must not identify who is wavering.** Design doc § 4 is
  explicit, and at 4-10 people this is the same de-anonymization-by-elimination
  risk that killed private budget ceilings in § 9. The server should not send
  per-member pledge identities to the client for anyone but the reader
  themselves. This is a requirement, not a styling choice.

## The invariants (full text in AGENTS.md)

Breaking one is a bug even if it typechecks and tests pass.

1. **Money is integer cents everywhere.** Use `splitCents` for any division.
2. **Times stored UTC, converted at render** via `src/lib/format.ts` with an
   explicit IANA zone. Never hand-roll an offset.
3. **Burden and settle-up read the same source** — `ExpenseShare.weight`
   through `shareOf()`. A test fails if they can diverge.
4. **Never trust LLM extraction silently.** `src/lib/extract.ts` must stay
   incapable of writing to the database.
5. **Check membership before touching a trip** — `requireMembership(tripId)`
   starts every trip-scoped page and server action. RLS is defence in depth,
   not the guard.
6. **No state encoded in color alone.** WCAG 2.1 AA.
7. **Supabase is Postgres + auth, not a data API.** Query server-side with
   Drizzle. No browser-side `supabase.from(...)`.

Phone (~390px) is a primary scene, not a fallback. Tabular figures
(`.tabular`) are mandatory on every money and time value.

## Environment

`.env.local` exists and is gitignored. Already set: `DATABASE_URL`,
`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
`ANTHROPIC_API_KEY`, `NEXT_PUBLIC_APP_URL`, `CRON_SECRET`, `RESEND_FROM`.

Still blank, needed only when you reach the feature: `RESEND_API_KEY`
(invite/quorum-met/deadline emails), `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`
(activity places), `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` (Calendar —
`.ics` export works without it).

## Commands

```bash
npm run dev          # dev server
npm test             # 185 tests
npm run db:generate  # generate a migration from the schema
npm run db:studio    # browse the database
npm run build        # production build
```

`npm run db:push` is **broken** against this database — a drizzle-kit
introspection bug, not a schema problem. Use `db:generate` and apply the
generated SQL directly. Full explanation in README under "db:push is broken".

Run `npm test`, `npx tsc --noEmit`, `npm run lint` **and `npm run build`**
before declaring anything done. Run them sequentially, not concurrently —
parallel vitest workers can collide on Windows and report a spurious
"5 failed / no tests". The build is not optional: it is the only one of the
four that catches a client component importing a db-backed module, which
tests, typecheck and lint all pass happily.

**Verifying against the live database works and is worth doing.** The pattern
that has now worked four times: write a throwaway script under
`src/lib/__tests__/` with a non-`.test.ts` extension (e.g. `check.livecheck.ts`)
so vitest ignores it, run it with
`npx tsx --tsconfig tsconfig.json --env-file=.env.local <path>`
(**the `--env-file` flag is required** — tsx does not load `.env.local` on its
own, which cost a run in week 5), and have it clean up after itself in a
`finally` block. Verify the cleanup left the database as found, then delete the
script. Note that a unique index covers `(tripId, userId)`, so a second test
membership needs its own user row.

## Open items

- **Not a git repo.** `git init` has not been run; the user chose to handle
  committing themselves. Ask before initializing.
- **Discord sign-in is not configured yet.** The button is built and wired. To
  light it up: Discord Developer Portal → new application → OAuth2 → add the
  Supabase callback URL, then paste the client ID and secret into Supabase Auth
  → Providers → Discord. No env var needed.
- **Magic-link email is sent by Supabase's built-in mailer**, rate limited to a
  few per hour on the free tier. Fine for development; the invite/quorum/
  deadline emails in later weeks need `RESEND_API_KEY`.
- **An unused OpenAI key sits in `.env.local`.** The design docs specify
  Anthropic and the code uses Anthropic. The user was advised to revoke it;
  unknown whether they have.
- **`npm audit`** reports a moderate dev-only esbuild advisory reaching
  `drizzle-kit`. `audit fix --force` would downgrade drizzle-kit 0.31 → 0.18.
  Deliberately left alone; documented in README. Note this is a *different*
  drizzle-kit problem from the `db:push` crash — do not try to fix one with
  the other.
- **`npm run db:push` and `db:pull` crash** on this database:
  `TypeError: Cannot read properties of undefined (reading 'replace')`.
  drizzle-kit reads `information_schema.table_constraints`, which on this
  Postgres version lists internal `NOT NULL` pseudo-constraints with no
  `check_clause`. `db:generate` is unaffected because it diffs the schema file
  rather than the database, so the working flow is generate-then-apply.
  Migration `0001` was applied that way. Documented in README.
- **Two Impeccable design-hook ignores** are recorded in
  `.impeccable/config.json`: `overused-font=inter` (DESIGN.md specifies the
  stack) and `side-tab=4px solid var(--warning)` (the overlap-warning banner's
  left border is a non-color state carrier required by the accessibility
  constraint, and appears in the approved comps). Both were decided from the
  design docs, not by the user directly — the user may revisit the banner.
- **Interviews are unconducted.** The assignment requires at least two
  non-classmates. Design doc § 8 has the guide. Questions 13-15 and 19 validate
  or kill the headline claim; if cost disparity does not come up, the pitch
  reorders around the overlap engine.

## Working style the user expects

Vibe-coding with Opus is the professor's recommended approach, so volume is
cheap — but coherence is not. Keep the tests green, hold the invariants, and
prefer diagnosing a failure over forcing past it (a real peer-dependency
conflict was fixed by correcting a stale `@types/node` pin rather than
`--legacy-peer-deps`; two week-3 test failures turned out to be wrong
expectations copied from the mockup's illustrative dates, not wrong code —
check the calendar before changing the implementation).

Check a claim against the docs before acting on it. Week 5 "looked unfinished"
because a stub carried the wrong week number; the fix was reading design doc
§ 7, not writing code. In the same exchange, two other stubs were relabelled to
weeks the plan never assigned them before PRODUCT.md was checked — verify first,
and prefer "Planned" over an invented schedule.

The user is asked to confirm scope when a task looks like more than one session
of work, and asked to decide when two readings of a requirement would produce
materially different work. Routine judgment calls are made without asking.
