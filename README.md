# Quorum

Trip coordination for groups arriving from different places.

> Existing tools split the bill evenly and call it fair. This one knows what it actually cost each person to be there.

CS4800 Software Engineering with AI · Term project · Jack Schoebel

**Docs:** [PRODUCT.md](PRODUCT.md) · [quorum-design-doc.md](quorum-design-doc.md) · [DESIGN.md](DESIGN.md) · [mockups/](mockups/)

---

## Stack

| Layer | Choice |
|---|---|
| Framework | Next.js 16 (App Router) + TypeScript |
| Styling | Tailwind v4, tokens from `DESIGN.md` |
| Database | Postgres (Supabase), queried with Drizzle ORM |
| Auth | Supabase Auth — email + Discord OAuth |
| LLM | Anthropic API (Claude Sonnet 5), confirmation parsing |
| Email | Resend + React Email |
| Realtime | Supabase Realtime Broadcast — a content-free "something changed" signal for chat; the data itself is still read server-side, so invariant 7 holds |
| Maps | Google Maps JavaScript + Places API (New) — core: place picker, trip map, destination timezone. Offline airport list for origins |
| Exchange rates | Frankfurter (ECB reference rates, no key) |
| Calendar | `.ics` export and a subscription feed at a token URL (`/api/calendar/[token]`); no OAuth |
| Notifications | `notifyTrip` fan-out to in-app system cards, Resend email, and a per-trip Discord channel webhook |
| Monitoring | Sentry (errors, user id only), PostHog (analytics, honours Do Not Track) — both off when their key is blank |
| Tests | Vitest — solvers, money, notifications, places, lifecycle |
| Hosting | Vercel + two Vercel Crons; CI on GitHub Actions |

**Supabase is used as managed Postgres plus auth, not as a data API.** All
queries run server-side through Drizzle after an explicit membership check in
`src/lib/auth.ts`. RLS is defence in depth behind that, never the only guard.
This is what lets the burden query be one SQL join instead of a chain of
PostgREST filters.

## Getting started

```bash
npm install
cp .env.example .env.local   # then fill in the values
npm run db:generate          # writes drizzle/NNNN_name.sql; apply it to Supabase
npm run dev
```

`db:push` would be the obvious command here and it is **broken against this
database** — see below. Generate the SQL and apply it.

The landing page renders without credentials, but signing in is the front door
to everything else — trips, invites and the app shell all sit behind a
membership check — so Supabase is needed to get past it. `npm test` exercises
the solvers with no credentials at all.

Journeys can be entered by hand with Supabase alone. The "Paste confirmation"
button additionally needs `ANTHROPIC_API_KEY`; without it, parsing reports that
it could not reach the parser and manual entry still works.

### Scripts

| Command | Does |
|---|---|
| `npm run dev` | Dev server |
| `npm test` | Run the test suite (557 tests, 31 files) |
| `npm run test:watch` | Tests in watch mode |
| `npm run db:generate` | Generate a SQL migration from the schema |
| `npm run db:push` | Push the schema straight to the database — **currently broken, see below** |
| `npm run db:studio` | Browse the database |
| `npm run build` | Production build |

**Run tests from PowerShell or cmd on this Windows checkout** (any shell that
reports a lowercase drive letter, e.g. `e:`). Under Git Bash every test file
fails with `Cannot read properties of undefined (reading 'config')` because the
drive-letter casing makes vitest load its runner twice.

### `db:push` is broken against this database

`drizzle-kit push` and `drizzle-kit pull` both crash while introspecting:

```
TypeError: Cannot read properties of undefined (reading 'replace')
    at .../drizzle-kit/bin.cjs:17861
```

The cause is drizzle-kit reading `information_schema.table_constraints`, which
on this Postgres version lists internal `NOT NULL` pseudo-constraints (named
like `2200_17561_5_not_null`). Those have no `check_clause`, so
`constraint_definition` comes back undefined and the parser throws. It is a
drizzle-kit bug, not a problem with the schema, and nothing in this repo
triggers it directly.

`drizzle-kit generate` is unaffected — it diffs the schema file, not the
database. So the working flow is:

```bash
npm run db:generate        # writes drizzle/NNNN_name.sql
# then apply that file to the database
```

Migration `0001` (the `segment_changes` table) was applied this way. Weeks 5
onward have needed no new migration — `expenses` and `expense_shares` were in
`0000`. Migration `0003` adds `expenses.activity_id`, the link a confirmed
activity keeps to the expense it creates; apply it the same way. Do not
"fix" this by downgrading drizzle-kit — `npm audit fix --force` would take it
from 0.31 to 0.18 and break the config format.

## Layout

```
src/
  app/
    page.tsx              Landing; redirects to /trips when signed in
    (auth)/               Sign-in, and the auth server actions
    auth/callback/        OAuth + magic link -> session
    join/[code]/          Invite landing
    api/cron/deadline/    The deadline sweep, gated on CRON_SECRET
    trips/                Trip list, /new, and actions.ts
    trips/[tripId]/       Trip shell + overview, invite
    trips/[tripId]/journeys/    Segments, timeline, paste-to-parse + actions.ts
    trips/[tripId]/lodging/     Lodging kind + separately-paid cost + actions.ts
    trips/[tripId]/expenses/    Expenses, share assignment + actions.ts
    trips/[tripId]/balance/     Burden chart, rebalance dial, settle-up + actions.ts
    trips/[tripId]/commitment/  actions.ts only — the controls live on the overview
    trips/[tripId]/activities/  Propose, RSVP, window warning + actions.ts
    trips/[tripId]/chat/        Thread, composer, rail + actions.ts
    trips/[tripId]/settings/    Trip details, invite code, roster + actions.ts
    trips/[tripId]/export/      route.ts — the .ics download
    trips/[tripId]/dates/       Date poll: options, votes, lock + actions.ts
    account/                    Profile, pay handles, notifications, delete
    account/export/             route.ts — the personal data export
    privacy/, terms/            Legal pages (contact from NEXT_PUBLIC_CONTACT_EMAIL)
    api/calendar/[token]/       Calendar subscription feed, gated by the token
    api/cron/cleanup/           Retention sweep, gated on CRON_SECRET
    join/[code]/opengraph-image Invite link preview image
  components/
    nav.ts                TRIP_NAV — the one nav model
    Sidebar, TopBar, TripNav, Avatar, InviteLink, ...
    JourneyList, SegmentDialog        Journey table, cards, entry dialog
    PresenceTimeline                  The signature overlap component
    DropOnePanel, PickupSuggestions   Counterfactuals, shared rides
    TripStats, CostPerPersonCard      The overview dashboard
    QuorumCard, PledgeDialog          Conditional commitment
    UpcomingCard, StandingShrinkBanner
    LodgingList, ExpenseList          Lodging and expense screens
    BalanceScreen, BalanceStats, BurdenChart, RebalancePanel, SettleUpList
    ActivitiesScreen, ActivityControls, ProposeActivityDialog
    ChatScreen                        Thread, system cards, composer, rail
    SettingsScreen                    Trip settings (no comp; built from q-*)
    DatePollScreen, WhatIfPreview     Date poll and what-if flight preview
    places/                           PlacePicker and the trip map
    OnboardingCard, ExampleTrip       Checklist and the example trip
    DiscordSection, CalendarFeedSection, TripCurrencySection, TripDangerZone
    useChatRealtime.ts                Broadcast subscription, 60s polling fallback
  db/
    schema.ts     Drizzle schema — the data model from the design doc
    index.ts      Lazy-connecting Drizzle client
  lib/
    overlap.ts    Overlap solver, shrink warnings, pickup clustering
    burden.ts     Burden calculation + debt simplification
    rebalance.ts  Rebalance solver (the week 7 headline)
    quorum.ts     Quorum solver — the fixed point, plus the privacy boundary
    extract.ts    LLM confirmation parsing, schema-validated
    auth.ts       Membership guards — the authorization boundary
    trips.ts      Trip and roster reads, all behind requireMembership
    journeys.ts   Segment reads, timeline projection, drop-one, pickups
    lodging.ts    Lodging reads; lodging-kinds.ts is its pure, client-safe half
    expenses.ts   Expense reads; toBurdenExpenses maps user -> membership ids
    expense-categories.ts  Categories + icons — PURE, client-safe
    commitment.ts Pledge reads; quorum.ts is its pure half
    activities.ts Activity reads + window checks
    activity-kinds.ts      Statuses, icons, checkWindow — PURE, client-safe
    messages.ts   Thread reads + writeSystemCard
    settings.ts   removalImpact — what removing a member actually affects
    ics.ts        RFC 5545 generation — PURE
    email.ts      Resend, degraded: a blank key logs and returns, never throws
    overview.ts   The dashboard view model (burden + roster + lodging)
    balance.ts    The balance screen's view model — PURE
    changes.ts    recentShrink — the standing banner
    money.ts      parseDollarsToCents — the one dollars-to-cents boundary
    invite.ts     Invite codes, member colour assignment
    timezones.ts  IANA options for the trip form
    -- money & currency
    fx.ts, currency-entry.ts, trip-currency.ts      Frankfurter rates, one-time conversion
    settlements.ts, expense-split.ts, pay-links.ts  Mark-as-paid, uneven splits, Venmo/PayPal
    -- notifications
    notify.ts, notify-events.ts   notifyTrip fan-out and the event catalogue
    discord.ts, invite-emails.ts, mentions.ts, handles.ts
    realtime.ts, calendar.ts, calendar-token.ts     Broadcast signal, calendar feed
    -- places/
    places/       loader, parse, map-model, geo, timezone, origin, airports (offline)
    -- planning
    date-poll.ts, date-poll-data.ts, whatif.ts      Pure logic / reads / preview
    -- account & lifecycle
    account.ts, account-constants.ts, trip-lifecycle.ts, trip-status.ts, trip-list.ts
    checklist.ts, example-trip.ts, example-seed.ts, invite-preview(-data).ts
    -- infra
    rate-limit.ts, analytics.ts, safe-next.ts, cron-auth.ts
    format.ts     Money and timezone rendering, deadlineStatus, relativeOrTime
    supabase.ts   Auth clients
    __tests__/    Solver and formatting tests
  proxy.ts        Supabase session refresh
drizzle/
  0000, 0001      Schema migrations, both applied
  0002            RLS policies — apply directly, not via db:push
  0003            expenses.activity_id (activity → expense link) — apply directly
  0004            Production foundation: settlements, date_poll_options/votes,
                  rate_limits, multi-currency + place columns. Applied to the
                  live DB on 2026-11-18; RLS enabled on its four new tables
mockups/          Approved static HTML screens — the visual reference
```

### The pure / db seam

Four pairs of modules are split on purpose, and the split is load-bearing:
`lodging-kinds.ts`, `expense-categories.ts`, `activity-kinds.ts` and
`quorum.ts` are **pure and client-safe**, while `lodging.ts`,
`expenses.ts`, `activities.ts` and `commitment.ts` are the halves that query.

A client component importing from the db-backed half pulls `postgres` into the
browser bundle. Tests, typecheck and lint all pass happily when that happens —
**only `npm run build` catches it.** This has bitten the project three times.

## The rules this codebase enforces

These come from the design docs, and the canonical numbered copy lives in
[AGENTS.md](AGENTS.md) — cross-references elsewhere use these numbers.
Breaking one is a bug even if it typechecks.

1. **Money is integer cents.** Never a float, never a dollar amount in the
   database. `splitCents` distributes remainder pennies so shares always sum
   exactly to the total.
2. **Times are stored UTC, converted at render.** Use `src/lib/format.ts` and
   always pass an explicit IANA timezone. Never hand-roll an offset.
3. **Burden and settle-up read the same source.** Both derive from
   `ExpenseShare.weight` via `shareOf()` in `src/lib/burden.ts`. Never add a
   second place a share is stored — the two views must not be able to disagree.
   There is a test that fails if they do.
4. **Never trust extraction silently.** `src/lib/extract.ts` cannot write to
   the database by design. It returns a candidate; a human confirms every
   field before it is saved.
5. **Check membership before touching a trip.** Every server action and page
   that takes a `tripId` starts with `requireMembership(tripId)` from
   `src/lib/auth.ts`. RLS is defence in depth, not the guard.
6. **No state in colour alone.** Every warning carries an icon and text, every
   pledge state a count, every burden bar its figure. WCAG 2.1 AA.
7. **Supabase is Postgres + auth, not a data API.** Query server-side with
   Drizzle. Do not add browser-side `supabase.from(...)` data access.

## Build order

Weeks are from the design doc's ten-week plan. Everything below is built.

- [x] Week 1 — schema, project scaffold, design tokens
- [x] Solvers built ahead of schedule: overlap, burden, settle-up, rebalance
- [x] Week 2 — auth, trip creation, invite flow, app shell
- [x] Week 3 — journey CRUD, timezone handling, travel costs
- [x] Week 4 — overlap solver on the *overview* dashboard; lodging costs
- [x] Week 5 — expense logging, share assignment
- [x] Week 6 — settle-up view
- [x] Week 7 — burden view + rebalancing
- [x] Week 8 — conditional commitment, deadline countdown
- [x] Week 9 — polish, responsive pass, `.ics` export, multi-leg paste
- [x] Week 10 — deploy config, cron, RLS policies

Plus the two screens PRODUCT.md added on 2026-09-14, which have approved comps
but no week in the design doc's plan:

- [x] Activities — propose, RSVP, filter, and a computed warning when something
      falls outside the everyone-here window
- [x] Chat — thread, composer, rail, and system cards emitted by real events

All seven approved comps in `mockups/` are built. See [PLAN.md](PLAN.md) for
the six phases this was delivered in and the decisions behind each.

### Multi-currency

Every `*Cents` column is minor units of `trips.currency`. A foreign-currency
entry is converted **once, server-side**, at a recorded Frankfurter rate, and
the original amount, currency and `fx_rate` are kept alongside it. Solvers only
ever see one currency, so invariants 1 and 3 are untouched.

### The fourth solver

`src/lib/quorum.ts` joined `overlap`, `burden` and `rebalance` in week 8. It is
pure, imports nothing, and has its own test file. Quorum is a **fixed point,
not a comparison**: `pledgeCount >= threshold` is the obvious implementation
and it is wrong, because it treats every pledge as already honoured. See the
header comment there.

## Deploying

```bash
# 1. Push to a Git remote, then import the repo in Vercel.
# 2. Set every variable from .env.example in the Vercel dashboard.
# 3. NEXT_PUBLIC_APP_URL *must* change to the production URL — it is what
#    invite links are built from, so a stale value sends people to localhost.
# 4. Apply drizzle/0002_rls_policies.sql and 0004 (see below).
```

CI (`.github/workflows/ci.yml`) runs tests, `tsc`, lint and `npm run build` on
GitHub for every push, so a broken `"use client"` import is caught there even
though the build is not run locally.

The Content-Security-Policy lives in `next.config.ts`. On first deploy open the
browser console and look for CSP violations (maps, Sentry, PostHog and Realtime
websockets are the likely ones) and loosen only what is needed.

`vercel.json` registers the deadline sweep at `/api/cron/deadline`, daily at
15:00 UTC. The route is gated on `CRON_SECRET`, which Vercel sends as
`Authorization: Bearer <secret>`; a manual run can pass `?secret=` instead.
A second cron, `/api/cron/cleanup` (daily 04:00 UTC), runs the retention sweep
under the same auth. **A blank `CRON_SECRET` makes the route refuse rather than run open** — it is
the one place in the app where degrading gracefully would be wrong.

### Row Level Security

`drizzle/0002_rls_policies.sql` enables RLS on all twelve tables.

Invariant 5 calls RLS "defence in depth, not the guard", and that ordering is
unchanged: the guard is `requireMembership`. The policies close the PostgREST
surface Supabase exposes to the `anon` and `authenticated` roles — the surface
invariant 7 forbids the app from using, and which a leaked browser key would
otherwise be able to read.

The app is unaffected because it connects as the table owner, which is exempt
from RLS. Apply the file directly (Supabase SQL editor, or psql against
`DATABASE_URL`) because `db:push` is broken against this database — see below.

The one policy worth reading is on `pledges`: a member can read **only their
own** pledge row, which is design doc § 4's privacy rule expressed in the
database rather than only in `publicQuorumView`.

## Service setup

Everything except the database is optional until the feature that needs it.

**Supabase** — create a project, copy the connection string (transaction
pooler, port 6543) and the API URL + anon key. For Discord login: Discord
Developer Portal → new application → OAuth2 → add the Supabase callback URL,
then paste the client ID and secret into Supabase Auth → Providers → Discord.

**Google Maps** — enable Maps JavaScript API and Places API (New) in a GCP
project; create an HTTP-referrer-restricted key limited to those two APIs.
**Restrict it before the repo goes public.** It ships in the browser bundle and
an unrestricted key can be billed by anyone. Blank degrades to plain text fields
and a list instead of a map.

**Resend** — API key, then verify a domain (or use `onboarding@resend.dev` for
development). Also use Resend as Supabase's custom SMTP (Auth → SMTP settings):
the built-in mailer allows only a few magic-link emails per hour.

**Sentry** — create a project; set `SENTRY_DSN` and `NEXT_PUBLIC_SENTRY_DSN`.

**PostHog** — set `NEXT_PUBLIC_POSTHOG_KEY` (and the host if not US cloud).

**Discord notifications** — no bot or app. An organizer pastes a channel
webhook URL in trip settings and Quorum posts to it.

**`SUPABASE_SERVICE_ROLE_KEY`** (optional, server-only, never `NEXT_PUBLIC_`) —
lets account deletion also remove the Supabase auth user, and is used for the
realtime broadcast if set.

## Known warnings

`npm audit` reports a moderate esbuild advisory reaching `drizzle-kit` through
`@esbuild-kit/esm-loader`. It affects a local dev server only and never ships.
`npm audit fix --force` would downgrade drizzle-kit from 0.31 to 0.18, so it is
deliberately left alone.
