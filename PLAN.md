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

## Phase 2 — Trip settings and the deadline — **DONE**

`settings/{page,actions}.tsx`, `components/SettingsScreen.tsx`,
`lib/settings.ts`. Organizer-gated through `requireOrganizer`, which
`src/lib/auth.ts` already had from week 2 and nothing used. `leaveTrip` is the
deliberate exception — any member may leave.

- **Removal states its consequences before the click.** The membership cascade
  takes segments, lodging, pledge and RSVPs. It does *not* touch
  `expense_shares`, whose `userId` references `users` rather than
  `memberships` — so their shares survive and the group's shares do not grow
  to absorb the gap. `removalImpact` reads the real counts.
- **`transferOrganizer` was added**, because `removeMember` and `leaveTrip`
  both refuse to leave a trip with no organizer and there was otherwise no way
  out of that state.
- **Changing the zone re-anchors the deadline**, because the form posts back
  the wall-clock reading it displayed. "Decide by 5pm" keeps meaning 5pm where
  the trip is, so the stored instant moves — and the action says so. Three
  tests cover the round trip, including the DST fall-back day.
- Settings is a top-bar link, not an eighth `TRIP_NAV` tab.

## Phase 3 — Activities — **DONE**

`lib/activity-kinds.ts` (PURE, 21 tests), `lib/activities.ts`,
`activities/{page,actions}.tsx`, and `ActivitiesScreen` / `ActivityControls` /
`ProposeActivityDialog` covering the comp's four named components.

- **`checkWindow` distinguishes "outside" from "partial" and names which
  edge**, because the fix differs: start later versus finish earlier.
- **The warning does not block the save.** An activity outside the window is
  legitimate to propose; the app makes the fact visible rather than imposing a
  rule (PRODUCT.md principle 2).
- An activity with a start but no end is checked as an instant. A date with no
  time anchors at noon in the destination zone.
- The strip's day headers step hours and record each new calendar date in the
  destination zone, not 24-hour blocks — the DST bug a week-3 test already
  covers for the presence timeline.
- `not_going` is stored explicitly: "not coming" and "has not answered" are
  different facts, and the second is who the proposer must chase.

## Phase 4 — Chat and system cards — **DONE**

`lib/messages.ts`, `chat/{page,actions}.tsx`, `components/ChatScreen.tsx`.
`format.ts` gained `relativeOrTime`.

- **Both reserved `systemKind` values are now real events**: quorum closing
  (phase 1's action, rewired to `writeSystemCard`) and a journey change that
  shrinks the window (week 4's `recordWindowChange`).
- `writeSystemCard` never throws and de-duplicates by kind within a window —
  two members pledging seconds apart would otherwise both announce the same
  event.
- Only a *material* shrink emits a card. A window that grew is good news
  nobody needs a card about.
- System cards have `authorId` null and cannot be posted or deleted by a
  member. That is what makes the thread a record rather than a feed.
- Polling, not realtime (design doc § 5 + invariant 7). `router.refresh()`
  also re-runs `requireMembership`, so access is re-checked every poll.
- The comp's "Pinned" card is **left out, not stubbed** — no pinning mechanism
  exists and PLAN.md adds no table.
- `ComingSoon.tsx` is deleted. All seven approved comps are built.

## Phase 5 — Export, multi-leg paste, polish — **DONE**

- **`lib/ics.ts` + 29 tests**, and `export/route.ts`. No Google OAuth needed.
  Exports the overlap window, the reader's *own* legs, the activities and the
  deadline. The balance screen's Export button is real.
- Line folding measures UTF-8 **octets**, not characters, and never splits a
  multi-byte character. `escapeIcsText` escapes the backslash *first*.
  `icsFilename` strips what would break a `Content-Disposition` header.
- An event with no end omits `DTEND` rather than inventing a duration.
- **Multi-leg paste**: one paste now offers every leg as a picker.
  `extract.ts` already returned them all. Still never a write (invariant 4).
- **The timeline sort control** is built. A missing value always sorts last
  rather than as zero — somebody with no cost entered is not the cheapest
  traveller.
- `.tabular` audited on every money, time and count value on the new screens.

## Phase 6 — Deploy config, cron, RLS — **DONE (not deployed)**

- **`api/cron/deadline/route.ts`** — the sweep, gated on `CRON_SECRET`, which
  was set and read by nothing. A **blank secret makes it refuse rather than run
  open**: the one place where degrading gracefully would be wrong. The secret
  comparison is constant-time. Idempotent via a 20-hour dedupe window, so a
  Vercel retry or a manual demo run cannot double-notify.
- **`vercel.json`** — daily at 15:00 UTC.
- **`drizzle/0002_rls_policies.sql`** — RLS on all twelve tables, every policy
  expressed through one `is_trip_member` helper. The app is unaffected (it
  connects as the table owner, which is exempt); what this closes is the
  PostgREST surface a leaked browser key could otherwise read. **The `pledges`
  policy is the one worth reading**: a member can read only their own row,
  which puts design doc § 4's privacy rule in the database and not only in
  `publicQuorumView`.
- README has a Deploying section, a corrected build order, and an updated
  layout with the pure/db seam documented.

---

## What is left, and it is not code

**Nothing in PLAN.md's six phases remains unbuilt.** 283 tests pass, typecheck
and lint are clean. These items need a working database or a human:

1. **The Supabase project is unreachable.** `ahkegueivjxdvkzcbjtg.supabase.co`
   does not resolve in DNS and the pooler returns `tenant/user ... not found`.
   The pooler host itself resolves, so this is the project paused or deleted,
   not a connection string problem. **Resume or recreate it, then apply
   `0000`, `0001` and `0002`.** Until then `npm run dev` cannot load a trip.
2. **Nothing is verified against a live database** since phase 1 began. The
   pattern that worked four times still applies: a throwaway script under
   `src/lib/__tests__/` with a non-`.test.ts` extension, run with
   `npx tsx --tsconfig tsconfig.json --env-file=.env.local <path>`, cleaning up
   in a `finally` block.
3. **The real confirmation-email paste has still never been done.** It has now
   survived four sessions of being called a five-minute check. `extract.ts`
   must stay unable to write (invariant 4) — verify that after any change.
4. **Not deployed.** The config is written; `vercel deploy` has not been run.
   `NEXT_PUBLIC_APP_URL` **must** change for production — it is what invite
   links are built from.
5. **The unused OpenAI key in `.env.local` is still unrevoked.**
6. **Interviews are unconducted.** Two non-classmates, design doc § 8.
   Questions 13–15 and 19 validate or kill the headline claim. This is graded
   work that no amount of code substitutes for.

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
