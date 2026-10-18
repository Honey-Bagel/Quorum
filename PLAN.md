# Quorum — remaining work

Audited 2026-10-17 against the live tree. Verified at audit time: **185 tests
passing in 11 files**, 13 tables in `src/db/schema.ts`, seven approved comps in
`mockups/`. This plan covers everything between here and a complete app.

Scope was settled with the user at audit time. Four decisions, recorded so they
are not re-litigated:

1. **Activities and Chat are in.** Both have approved comps and migrated
   tables; "the full app" means all seven screens are real.
2. **Degraded-first for external keys.** Every feature that wants a key works
   without it, the way Discord sign-in already does. No feature is blocked on a
   purchase.
3. **Settle-up stays recomputed.** No `settlements` table. The comp has no
   "mark as paid" control and recomputation keeps invariant 3 trivially true.
4. **A full trip settings screen.** The decision deadline is currently only
   settable at trip creation, which blocks week 8.

---

## What is actually done

Weeks 1–7 of design doc § 7, verified in the tree rather than taken from the
handoff:

| Area | State |
|---|---|
| Scaffold, design tokens, `q-*` component layer | done |
| Schema — 13 tables, migrations `0000` + `0001` applied | done |
| Four solvers (`overlap`, `burden`, `rebalance`, + `splitCents`) | done, tested |
| Auth — magic link + Discord (degrades until configured) | done |
| Trip creation, invite link, join flow | done |
| Journeys — segments, paste-to-parse, presence timeline, drop-one, pickups | done |
| Overview dashboard — stat row, timeline, cost card, shrink banner | done |
| Lodging | done |
| Expenses — entry, share assignment, detail panel, filters | done |
| Balance — burden chart, rebalance dial, settle-up transfers | done |

## What is not

Confirmed by grep, not by reading the handoff:

- **`pledges`** — table exists, **zero application code**. Only reference in
  `src/lib` is a comment in `overview.ts` explaining its absence.
- **`activities` / `activity_rsvps`** — tables exist, zero code. Screen is a
  `ComingSoon` stub.
- **`messages`** — table exists, zero code. Screen is a `ComingSoon` stub.
- **`memberships.commitmentState`** — the enum has four states and the overview
  counts them, but **nothing writes it**. The only hit outside the schema is a
  read in `layout.tsx`. There is no way for a member to say they are in.
- **No trip settings** — no edit, no deadline change, no member removal, no
  invite-code regeneration.
- **No email** — `RESEND_API_KEY` blank; `resend@^6.28.0` is installed and
  unused.
- **Export button is disabled** on the balance screen, with a screen-reader
  note promising week 9.
- **No deploy** — no `vercel.json`, no cron route. `CRON_SECRET` is set and
  nothing reads it.
- **Not a git repo.** `git init` has not been run; the user handles committing.

Blank env keys: `RESEND_API_KEY`, `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`,
`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`. Every phase below is written to
ship without them.

---

## Phase 1 — Conditional commitment (design doc week 8) — **DONE**

Built 2026-10-17. 227 tests passing (was 185), typecheck clean, lint clean,
production build succeeds.

**Files added**
- `src/lib/quorum.ts` — the fourth solver. Pure, imports nothing.
  `buildQuorumModel` solves the stable set; `publicQuorumView` is the privacy
  boundary; `attributableShortfall` and `maxThreshold` support the card and the
  picker.
- `src/lib/__tests__/quorum.test.ts` — 40 tests, per AGENTS.md's rule that a
  solver change needs a test.
- `src/lib/commitment.ts` — the db-backed read layer. `listPledges`,
  `loadQuorum`, `quorumIsMet`, `toQuorumMembers`. Split from `quorum.ts` so the
  client dialog cannot pull `postgres` into the bundle; the build confirms it.
- `src/lib/email.ts` — degraded-first per decision 2. A blank
  `RESEND_API_KEY` logs once and returns `{ sent: false }`; it never throws.
  Carries `quorumMetMessage` and `deadlineMessage`.
- `src/app/trips/[tripId]/commitment/actions.ts` — `savePledge`,
  `withdrawPledge`, `setCommitmentState`. No `/commitment` page: the controls
  live on the overview, which is the only surface the comps draw.
- `src/components/QuorumCard.tsx`, `src/components/PledgeDialog.tsx`.

**Decisions worth knowing**

- **Committed members count toward a pledger's threshold, and are never
  dropped by the fixed point** — settled with the user. Someone who has already
  booked is the strongest possible satisfaction of "if others do". Excluding
  them would mean the first person to book stops helping anyone else, which
  inverts the mechanic: it exists to break the nobody-goes-first deadlock, not
  to penalise going first. `interested` members count toward nobody.
- **Quorum is not met by committed members alone.** Quorum is a statement about
  conditionals resolving; two people booked with no pledges outstanding has no
  condition to resolve. The card says "2 booked · no pledges yet", which is the
  truer sentence.
- **No `/commitment` route** — settled with the user. The pledge dialog opens
  from the Quorum card and the roster shows commitment state. Nav is already at
  the comp's full phone width, and a screen with no approved comp would have
  been invented, not ported.
- **`buildCommitmentModel` was retired, not extended.** The week-4 note said to
  add the threshold rather than replace the card, and the *card* was not
  replaced — same grid cell, same counts underneath. But the model behind it
  computed counts that are a strict subset of what the solver returns, and
  deriving the same figures twice from the same roster is the failure mode
  invariant 3 exists to prevent. `publicQuorumView` is now the one source. Its
  count tests moved to `quorum.test.ts`.
- **`deadlineStatus` is new in `format.ts`.** `daysUntil` floors at zero, so a
  deadline that passed last month read as "Today" forever — the countdown
  existed without the half that gives it meaning. The deadline card now
  resolves: "Passed — quorum was met", or "Passed without quorum".
- **The quorum-met system card is written now, in phase 1.** PLAN.md puts chat
  in phase 4, but `messages.systemKind` already reserves `"quorum_met"`, and
  emitting it only after phase 4 ships would mean every quorum that closes
  before then has no card. Written best-effort in a try/catch, the same pattern
  `segment_changes` uses. It fires on the *transition* only — solve before the
  write, solve after.
- **The announcement carries no names and no thresholds.** The system card and
  the email cross the same privacy boundary the screen does.

**Invariants held**
- Invariant 5: all three actions call `requireMembership(tripId)` themselves.
- Invariant 6: every quorum state carries a count and a sentence; "threshold
  met" is green *and* has a check icon *and* says the words.
- Invariant 2: `deadlineStatus` takes `now` explicitly and is called in the
  page's data section, never during render (`react-hooks/purity`).
- **Design doc § 4's privacy rule** is enforced in `publicQuorumView`, which
  nulls every threshold but the reader's own. `QuorumCard` has no prop that
  could carry someone else's number. A test asserts no other threshold appears
  anywhere in the serialized client payload. The residual
  one-outstanding-pledge leak is handled by `attributableShortfall`, which
  makes the card fall back to the count alone.

**A member may only change their own row.** There is deliberately no organizer
override: the quorum figure is only worth anything if it reports statements
people actually made.

**NOT verified against the live database.** The Supabase project is
unreachable — `ahkegueivjxdvkzcbjtg.supabase.co` does not resolve in DNS, and
the pooler returns `tenant/user postgres.ahkegueivjxdvkzcbjtg not found`. The
pooler host itself resolves, so this is the project being paused or deleted,
not a connection-string problem. A live check was written and run; it failed on
its first `select`, before writing anything, and was deleted. **This is the one
part of phase 1 that is unverified, and it needs the database back.** Every
other gate passed.

## Phase 2 — Trip settings and the deadline

Phase 1 produces a countdown with nothing behind it unless the deadline is
editable. Small phase, unblocks the next.

- `src/app/trips/[tripId]/settings/page.tsx` + `actions.ts` — edit name,
  destination, dates, IANA zone, decision deadline; regenerate invite code;
  remove a member; leave trip. Organizer-gated: extend `src/lib/auth.ts` with a
  `requireOrganizer(tripId)` beside `requireMembership`, rather than checking
  the role inline in each action.
- Removing a member must not silently re-divide their expenses — `expenses.ts`
  already documents this case in `toBurdenExpenses` (a share belonging to
  someone off the roster is dropped, but their weight still counted when
  `splitCents` ran). Settings must surface what removal does, not discover it.
- `TRIP_NAV` in `src/components/nav.ts` is one model feeding sidebar and tab
  bar. Settings is a header/overflow link, **not** an eighth tab — seven is
  already the comp's full width on phone.

**Deliverable:** the organizer can change the deadline the countdown counts to.

---

## Phase 3 — Activities (PRODUCT.md, user-added)

The comp at `mockups/activities.html` names four components in its header:
`ActivityFilters`, `OverlapStrip`, `ActivityCard`, `ProposeActivityCard`.

- `src/lib/activities.ts` — db-backed reads, RSVP tallies.
- `src/lib/activity-kinds.ts` — **pure, client-safe.** This seam has now bitten
  twice (`lodging-kinds.ts`, `expense-categories.ts`); the dialog is a client
  component and importing from the db-backed module pulls `postgres` into the
  browser bundle. Build it split from the start.
- The feature that earns the screen: **an activity scheduled outside the
  full-group overlap window gets a warning**, reusing `lib/overlap.ts`. This is
  the second payoff of the one data model and the reason Activities is not
  generic CRUD. The warning carries an icon and text (invariant 6).
- Place names are **free text**. `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` is blank, and
  the schema already has `placeId`/`placeLat`/`placeLng` nullable, so
  autocomplete can be layered on later without a migration.
- Times are UTC in `startsAtUtc`/`endsAtUtc`, rendered through `format.ts` with
  the trip's zone (invariant 2). Note `react-hooks/purity` — read the clock in a
  data function, not in JSX.

**Deliverable:** propose, RSVP, filter; a window warning that is computed.

---

## Phase 4 — Chat and system cards

`mockups/chat.html` names `ChatThread`, `ChatComposer`, `ChatRail`, and on
phone the rail becomes its own tab via `q-segmented`.

- `src/lib/messages.ts` — thread reads, paginated on the existing
  `messages_trip_created_idx`.
- `messages.systemKind` is already in the schema for `"overlap_shrink"` and
  `"quorum_met"`. **This is where phases 1 and 3 pay off**: quorum being met and
  the window shrinking both emit a durable system card. Writing one is
  best-effort in a try/catch, the same pattern `segment_changes` uses — the
  user's actual intent already committed.
- `refType`/`refId` render an inline item card, which is the mechanism behind
  PRODUCT.md:68's answer to the design doc premise: decisions live in durable
  structured objects, and chat references them rather than replacing them.
- Polling, not realtime. "Real-time collaborative editing" is explicitly out of
  scope (§ 5), and invariant 7 forbids browser-side `supabase.from(...)`, which
  rules out Supabase Realtime subscriptions for data.

**Deliverable:** a working thread whose system cards are emitted by real events.

---

## Phase 5 — Week 9: parsing hardening, export, polish

- **Paste a real confirmation email into a running dev server.** This is the
  one claim in the project never verified end-to-end, and it has survived three
  sessions of being called a five-minute check. `extract.ts` must stay unable
  to write (invariant 4) — verify that property still holds after any change.
- **Multi-leg paste.** A confirmation with both legs currently saves one at a
  time and invites a second paste. Make one paste offer both candidates.
- **`.ics` export** — replaces the disabled Export button and its week-9
  screen-reader note. A route handler generating an `.ics` download needs **no
  Google OAuth**, so the blank `GOOGLE_CLIENT_ID` does not block it. Export the
  overlap window and the member's own segments.
- **Timeline polish** — the comp's sort control and days/hours scale toggle,
  deliberately deferred from week 3.
- **Responsive pass at ~390px**, a primary scene per AGENTS.md. Audit
  `.tabular` on every money and time value; it is mandatory and easy to miss on
  new screens.
- **Email, degraded.** Build `src/lib/email.ts` so a blank `RESEND_API_KEY`
  logs and returns instead of throwing. Quorum-met and deadline notices then
  work in-app as system cards today and gain email the moment a key is set.

---

## Phase 6 — Week 10: deploy, verify, writeup

- `src/app/api/cron/deadline/route.ts` — the deadline sweep, authorized against
  the already-set `CRON_SECRET`. Plus `vercel.json` with the schedule.
- Deploy to Vercel; set env in the dashboard. Remember
  `NEXT_PUBLIC_APP_URL` drives invite URLs, so it must change for production.
- **RLS policies.** Invariant 5 calls RLS "defence in depth, not the guard" —
  the guard is `requireMembership`, which is in place, but the depth should
  exist before the app is public.
- Full live-database verification, using the pattern that has now worked four
  times: a throwaway script under `src/lib/__tests__/` with a non-`.test.ts`
  extension, run with
  `npx tsx --tsconfig tsconfig.json --env-file=.env.local <path>`
  (`--env-file` is required), cleaning up in a `finally` block. Delete it after.
- **Revoke the unused OpenAI key** in `.env.local`. The docs specify Anthropic
  and the code uses Anthropic; the key has no reason to exist.
- Demo script and writeup.

**Also outstanding and not a coding task:** the assignment requires at least
two interviews with non-classmates, and they are unconducted. Design doc § 8 has
the guide. Questions 13–15 and 19 validate or kill the headline claim — if cost
disparity does not come up, the pitch reorders around the overlap engine. This
is graded work that no amount of code substitutes for.

---

## Sequencing

```
Phase 1  commitment ──┐
Phase 2  settings   ──┤
Phase 3  activities ──┼──> Phase 4  chat (system cards need 1 and 3)
                      │
                      └──> Phase 5  polish ──> Phase 6  deploy
```

Phases 1–3 are independent of each other; phase 2 is small and unblocks phase
1's countdown, so do it alongside. Phase 4 should come after 1 and 3 or its
system cards have no events to render.

## Definition of done, every phase

Run these **sequentially, not concurrently** — parallel vitest workers collide
on Windows and report a spurious "5 failed / no tests":

```bash
npm test
npx tsc --noEmit
npm run lint
npm run build
```

The build is **not optional**. It is the only one of the four that catches a
client component importing a db-backed module, which tests, typecheck and lint
all pass happily. Any change to a solver needs a test (AGENTS.md).

`npm run db:push` is **broken** against this database — a drizzle-kit
introspection bug. Use `db:generate` and apply the generated SQL directly.

## New schema needed

**None.** Every table these phases need is already migrated and live:
`pledges`, `activities`, `activity_rsvps`, `messages`. The only candidate was a
`settlements` table, and the user chose to leave settle-up recomputed.
