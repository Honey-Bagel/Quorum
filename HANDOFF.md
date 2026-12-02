## Maps working + demo trip refreshed (2026-12-01)

- **Maps never loaded with a key.** `loadGoogleMaps` resolved on the script's
  `onload`, which with `loading=async` fires before `google.maps.importLibrary`
  exists, so every map fell back to "could not load". It now waits for Google's
  `callback=`. Verified in a browser: overview map, day plan, pin info windows,
  Places autocomplete in settings.
- **Crowded labels.** `pickLabels` (`map-model.ts`, tested) keeps a pin's name
  label only when no more important labelled pin is within 12% of the map's
  spread; labelled pins draw above unlabelled ones, the destination above all.
- **Demo trip (Kumoricon) moved to Fri 11 - Sun 13 Dec** directly in the DB
  (+28 days on dates, journeys, activities, expenses; deadline Sat 5 Dec) and
  given real Places for every activity and stay. `scripts/seed-demo.ts` still
  writes the old November dates with no places, so re-seeding undoes this.

## App redesign (2026-11-21)

The user felt the app read as "just another planning app" and was clunky in
places. Built on `main` (uncommitted at time of writing):

- **Colour.** Accent is now violet `#5b3fd4` (forest green retired). Ten
  saturated member colours (`--member-1..10`, white initials, lifted versions
  with dark initials in dark mode) now colour avatars, timeline bars and cost
  rows. `Avatar.tsx` `MEMBER_HEX`, `discord.ts` `BRAND_COLOR`, email, manifest
  and the OG images were updated to match. The user chose the "refreshed
  current look" over bolder directions; bar is Linear / Notion / Arc.
- **Nav.** `src/components/nav.ts` groups the seven pages into Trip / Money /
  Chat. The sidebar is a tree (the current group opens), the phone tab bar is
  Trip / Money / Chat / Find or add, and `SectionTabs` shows a group's pages on
  phones. Routes are unchanged.
- **Stage-aware overview.** `src/lib/stage.ts` (pure, tested) derives
  forming / booking / on-the-ground / wrap-up from dates, quorum, journeys and
  the clock (`src/lib/clock.ts`). The overview leads with a stage card and a
  You card (`StageOverview.tsx`), then the full-width timeline with activity
  markers and, while the trip is on, a now line. The roster card moved to the
  sidebar's People list (commitment state as icon + word).
- **Command palette.** `CommandPalette.tsx`: Ctrl/Cmd-K, the top-bar trigger,
  or paste anywhere with no field focused. A pasted confirmation goes to the
  journeys paste dialog pre-filled; other text goes to chat as a draft. Text
  travels in client memory via `src/lib/intent.ts`, never the URL.
- **Discord status card.** `/api/status-card/<tripId>.<hmac>` (no session;
  token in `src/lib/status-card.ts`, keyed by `STATUS_CARD_SECRET`, falling
  back to `CRON_SECRET` then the service-role key). Attached to every webhook
  post and previewed in settings. Public set only: name, destination, dates,
  commitment counts. Deliberately not keyed by invite code (that would let
  anyone in a large Discord server join).
- **Clunk fixes.** One-line setup strip when 1-2 steps remain; rebalance stop
  labels are clickable and the preview says "unchanged" instead of showing the
  same figure twice; journeys table lost the redundant Route column and per-row
  zone; the journeys page no longer repeats the timeline.
- **Not a bug after all.** The balance chart's "short bars" seen in full-page
  screenshots are the grow animation captured mid-way; live measurement shows
  correct widths.
- **Verified 2026-11-21:** 611 tests pass, `tsc` clean, lint has only the 8
  pre-existing warnings. Browser pass (wrap-up stage only, since the demo trip
  is in the past): overview desktop / phone / dark, journeys, balance, palette
  search and paste, paste landing in the journeys dialog, status card image
  (200 with a valid token, 404 forged). Not run: `npm run build`; forming,
  booking and on-the-ground stages in a browser (covered by unit tests).

## Production overhaul (2026-11-18)

Branch `production-overhaul` merged six workstreams on top of the finished
ten-week build. 557 tests pass; migration 0004 is applied to the live DB.

### What was built

- **A. Hardening / infra** — safe redirects (`safe-next`), rate limits
  (`rate-limit`, `rate_limits` table), CSP and security headers in
  `next.config.ts`, Sentry, PostHog, CI workflow, `/privacy` and `/terms`,
  retention cron (`/api/cron/cleanup`).
- **B. Money** — settlements ("mark as paid"), multi-currency (Frankfurter,
  converted once, original kept), uneven split editor, Venmo/PayPal pay links,
  rebalance-preserving edits.
- **C. Notifications** — `notifyTrip` fan-out, Discord webhook, Resend email,
  realtime chat (Broadcast signal), calendar subscription feed.
- **D. Maps** — PlacePicker, trip map, offline airport origins, timezone lookup
  from coordinates. Follow-up (2026-11-19): "Pick on map" pin dialog
  (`MapPinPicker`, `pin.ts`), free Google Maps directions deep links
  (`mapsDirectionsUrl`, "Directions from your stay", "Airport → your stay"),
  a per-day plan with numbered pins and legs (`day-plan.ts`, `DayPlanPanel`),
  and airport pickups on the map with a shared-ride link (`pickup-plan.ts`).
  No paid Google APIs (no Routes/Directions/Geocoding calls).
- **Verified 2026-11-19:** `npm run build` passes; every trip screen, the trip
  list and `/account` load in a browser against the live DB with no console
  errors (demo account, session made with `signInWithPassword` server-side);
  Frankfurter rates fetch live. Maps themselves still need a key to see.
- **E. Account / lifecycle / onboarding** — `/account`, data export, account
  deletion, archive/delete trip, trip-list status, onboarding checklist,
  example trip, invite OG images, 10 member colours, web manifest.
- **F. Planning** — date poll (`/trips/[tripId]/dates`) and what-if flight
  preview.

### Settled product decisions

- Any member can edit anything.
- Google Maps is the map provider.
- Discord is a channel webhook only; no bot.
- Multi-currency is in scope.
- Launching for real users during the term.

### Conventions worth knowing

- Example trips: invite code prefix `ex-`; placeholder member emails are
  `example+<uuid>@quorum.invalid` and are never mailed.
- A Discord webhook is marked dead by an `invalid:` prefix in
  `trips.discord_webhook_url`.
- Date poll "locked" means the trip dates equal an option's range; reopening
  clears the trip dates.
- The rebalance dial is relative to the **current stored split**, so applying a
  partial position twice compounds toward equal burden.
- `npm run build` is not run locally (the user's call). Check `"use client"`
  imports by hand; CI builds on GitHub.
- Run tests from PowerShell/cmd (lowercase drive letter); Git Bash fails.

### NOT verified

Nothing from the overhaul has been exercised against the live DB, a browser,
Google, Discord, Resend, Realtime or Frankfurter. Only unit tests have run.
Smoke-test first, in this order:

1. Sign-in -> create trip -> invite/join.
2. Add an expense in a foreign currency (rate fetch, stored original).
3. Mark a settle-up payment as paid.
4. Date poll: vote, lock, reopen.
5. Account deletion (with and without `SUPABASE_SERVICE_ROLE_KEY`).
6. Calendar feed URL subscribed in a real calendar app.
7. Realtime chat across two browsers.
8. CSP violations in the browser console on every main page.

---

> Everything below predates the overhaul. Its "What is left" and environment
> notes are historical; where they disagree with the section above or with
> README.md, trust those.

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

**All ten weeks are built, plus Activities and Chat.** PLAN.md's six phases are
complete and recorded there with the decisions behind each. All seven approved
comps in `mockups/` are real screens.

Verified at handoff time: **283 tests passing in 14 files, typecheck clean,
lint clean.**

**NOT verified: anything against a live database.** The Supabase project is
unreachable — `ahkegueivjxdvkzcbjtg.supabase.co` does not resolve in DNS, and
the pooler returns `tenant/user postgres.ahkegueivjxdvkzcbjtg not found`. The
pooler host itself resolves fine, so this is the project paused or deleted, not
a connection-string problem. Free-tier projects pause after inactivity.
**Resume or recreate it and apply `0000`, `0001` and `0002`** before anything
else; until then `npm run dev` cannot load a trip page.

**The last production build succeeded** (at the end of phase 5). Phase 6 added
only server-side files — a route handler, `vercel.json` and a `.sql` file — and
was gated on tests, typecheck and lint at the user's instruction. Run
`npm run build` once before deploying: it is the only gate that catches a
client component importing a db-backed module.

### What is left, and almost none of it is code

1. **Resume Supabase**, then apply the three migration files.
2. **Verify against the live database.** The pattern that worked four times:
   a throwaway script under `src/lib/__tests__/` with a non-`.test.ts`
   extension, run with
   `npx tsx --tsconfig tsconfig.json --env-file=.env.local <path>`
   (**`--env-file` is required**), cleaning up in a `finally` block.
   Worth checking specifically: the quorum fixed point on real rows, that
   `pledges` RLS lets a member read only their own row, and that the `.ics`
   export opens in a real calendar app.
3. **Paste a real confirmation email into a running dev server.** This has now
   survived four sessions of being called a five-minute check and is the one
   claim in the project never verified end to end. `extract.ts` must stay
   structurally unable to write (invariant 4).
4. **Deploy.** `vercel.json` and the cron route are written; `vercel deploy`
   has not been run. `NEXT_PUBLIC_APP_URL` **must** change for production — it
   is what invite links are built from.
5. **Revoke the unused OpenAI key** in `.env.local`.
6. **Conduct the two interviews.** Design doc § 8. Questions 13-15 and 19
   validate or kill the headline claim; if cost disparity does not come up, the
   pitch reorders around the overlap engine. Graded work that no code replaces.

### Git

**This is now a git repo**, initialized this session when the user asked for a
commit after each phase. Six commits, one per phase plus an initial commit for
weeks 1-7. No remote is configured. `.env*` is gitignored and was verified not
to be staged.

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
way the Quorum card does for pledges. **(Both predictions came true: phase 5
made Export real, and phase 1 gave the Quorum card its threshold.)**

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

### Everything above was weeks 1-7. Weeks 8-10 follow.

The two timeline gaps this file used to list as deliberate are both closed:
the sort control is built (phase 5), and one paste now offers every leg it
found as a picker rather than inviting a second paste.

One gap remains, and it is still deliberate: **the days/hours scale toggle is
not built.** The filter pills and the sort control are. Nothing depends on it
and no brief has ever asked for it.

Email is built and **degraded by design** — `src/lib/email.ts` logs once and
returns when `RESEND_API_KEY` is blank, and never throws. The quorum-met and
deadline notices work in-app as system cards today and gain email the moment a
key is set, with no code change.

## What was built this session

Phases 1-6 of PLAN.md, in order, each committed separately. **Read PLAN.md for
the decisions** — it carries the full record and this file is the history.

The headline additions:

- **`src/lib/quorum.ts`, the fourth solver.** Quorum is a *fixed point, not a
  comparison*: `pledgeCount >= threshold` is the obvious implementation and it
  is wrong, because it treats every pledge as already honoured. The set starts
  at everyone who said something affirmative and iteratively drops each pledger
  whose threshold exceeds `size - 1` until stable. Committed members anchor it
  and are never dropped — settled with the user, because excluding them would
  mean the first person brave enough to book stops helping anyone else's
  condition, which inverts the whole mechanic.
- **The privacy boundary is structural.** `publicQuorumView` nulls every
  threshold but the reader's own, `QuorumCard` has no prop that could carry
  someone else's, and `attributableShortfall` suppresses the one residual leak
  (a single outstanding pledge makes "2 more needed" attributable by
  elimination at this group size). `drizzle/0002` repeats the rule in the
  database.
- **`buildCommitmentModel` was retired, not extended.** The week-4 note said to
  add the threshold rather than replace the card, and the *card* was not
  replaced — same grid cell, same counts underneath. But the model behind it
  derived counts that are a strict subset of the solver's, and deriving the
  same figures twice from the same roster is the failure mode invariant 3
  exists to prevent.
- **The deadline resolves.** `daysUntil` floors at zero, so a passed deadline
  read "Today" forever. New `deadlineStatus` splits upcoming/today/passed, and
  `api/cron/deadline` acts on it without anybody opening the page.
- **Activities earn their screen** through `checkWindow`, which reuses
  `lib/overlap.ts` — the second payoff of the one data model, and the reason
  Activities is not generic CRUD.
- **Chat's system cards are emitted by real events**, which is where phases 1
  and 3 pay off. `writeSystemCard` never throws and de-duplicates by kind.

### Three traps this session hit, for the next one

- **`react-hooks/purity` caught `Date.now()` in a page's JSX**, exactly as this
  file warned. It applies to async Server Components. The clock now reads
  inside `listMessages`, beside the zone it needs.
- **`Math.floor(-0 / n)` is `-0`**, which would have rendered as "-0 days".
  Found by a test asserting the exact-instant case.
- **A test expectation was wrong, not the code** — again. `relativeOrTime`
  looked broken on a UTC-midnight case until the calendar was checked in the
  destination zone. Same lesson as the two week-3 failures: check the clock
  before changing the implementation.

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

- **This is a git repo now**, initialized this session when the user asked for
  a commit after each phase. Six commits, no remote. `.env*` is gitignored and
  was verified not to be staged. The user may still want to own pushing.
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
