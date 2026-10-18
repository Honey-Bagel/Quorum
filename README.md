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
| Realtime | Supabase Realtime (chat, pledge counts) |
| Maps | Google Places, activity locations |
| Calendar | `.ics` export; Google Calendar OAuth optional |
| Tests | Vitest — solvers and formatting |
| Hosting | Vercel + Vercel Cron |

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
| `npm test` | Run the test suite (160 tests) |
| `npm run test:watch` | Tests in watch mode |
| `npm run db:generate` | Generate a SQL migration from the schema |
| `npm run db:push` | Push the schema straight to the database — **currently broken, see below** |
| `npm run db:studio` | Browse the database |
| `npm run build` | Production build |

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
`0000`. Do not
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
    trips/                Trip list, /new, and actions.ts
    trips/[tripId]/       Trip shell + overview, invite; remaining stubs
    trips/[tripId]/journeys/   Segments, timeline, paste-to-parse + actions.ts
    trips/[tripId]/lodging/    Lodging kind + separately-paid cost + actions.ts
    trips/[tripId]/expenses/   Expenses, share assignment + actions.ts
  components/
    nav.ts                TRIP_NAV — the one nav model
    Sidebar, TopBar, TripNav, Avatar, InviteLink, ...
    JourneyList, SegmentDialog        Journey table, cards, entry dialog
    PresenceTimeline                  The signature overlap component
    DropOnePanel, PickupSuggestions   Counterfactuals, shared rides
    TripStats, CostPerPersonCard      The overview dashboard
    UpcomingCard, StandingShrinkBanner
    LodgingList, ExpenseList          Lodging and expense screens
  db/
    schema.ts     Drizzle schema — the data model from the design doc
    index.ts      Lazy-connecting Drizzle client
  lib/
    overlap.ts    Overlap solver, shrink warnings, pickup clustering
    burden.ts     Burden calculation + debt simplification
    rebalance.ts  Rebalance solver (the week 7 headline)
    extract.ts    LLM confirmation parsing, schema-validated
    auth.ts       Membership guards — the authorization boundary
    trips.ts      Trip and roster reads, all behind requireMembership
    journeys.ts   Segment reads, timeline projection, drop-one, pickups
    lodging.ts    Lodging reads; lodging-kinds.ts is its pure, client-safe half
    expenses.ts   Expense reads; toBurdenExpenses maps user -> membership ids
    expense-categories.ts  Categories + icons — PURE, client-safe
    overview.ts   The dashboard view model (burden + roster + lodging)
    changes.ts    recentShrink — the standing banner
    money.ts      parseDollarsToCents — the one dollars-to-cents boundary
    invite.ts     Invite codes, member colour assignment
    timezones.ts  IANA options for the trip form
    format.ts     Money and timezone rendering
    supabase.ts   Auth clients
    __tests__/    Solver and formatting tests
  proxy.ts        Supabase session refresh
mockups/          Approved static HTML screens — the visual reference
```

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

Weeks are from the design doc's ten-week plan.

- [x] Week 1 — schema, project scaffold, design tokens
- [x] Solvers built ahead of schedule: overlap, burden, settle-up, rebalance
- [x] Week 2 — auth, trip creation, invite flow, app shell
- [x] Week 3 — journey CRUD, timezone handling, travel costs
- [x] Week 4 — overlap solver on the *overview* dashboard; lodging costs
- [x] Week 5 — expense logging, share assignment
- [ ] Week 6 — settle-up view
- [ ] **Week 7 — burden view + rebalancing. Protect this week.**
- [ ] Week 8 — conditional commitment, deadline countdown
- [ ] Week 9 — polish, responsive pass *(its confirmation-parsing UI was
      pulled forward into week 3 and is done)*
- [ ] Week 10 — testing, deploy, demo

The solvers are already written and tested, so weeks 6 and 7 are UI work
against known-good math rather than algorithm work. Week 6 in particular:
`simplifyDebts` already reads the same `ExpenseShare.weight` rows the expenses
screen now writes, so settle-up is composition over data that exists.

Both week-3 carryovers are closed: lodging costs are built at
`/trips/[tripId]/lodging`, and the presence timeline renders on the overview
alongside the stat row and cost-per-person card.

**Activities and in-app chat are not in the ten-week plan.** Both were added to
[PRODUCT.md](PRODUCT.md) on 2026-09-14 and extend the design doc, so their
stubs read "Planned" rather than claiming a week the plan never assigned them.

One card on the overview deliberately reports less than the comp shows, because
the data behind it is a later week:

- **Quorum** counts commitment states (`memberships.commitmentState`) rather
  than the comp's pledge threshold. The `pledges` table is week 8; a fabricated
  threshold now would be worse than a plainer card.

## Service setup

Everything except the database is optional until the feature that needs it.

**Supabase** — create a project, copy the connection string (transaction
pooler, port 6543) and the API URL + anon key. For Discord login: Discord
Developer Portal → new application → OAuth2 → add the Supabase callback URL,
then paste the client ID and secret into Supabase Auth → Providers → Discord.

**Google Maps** — enable Places API and Maps JavaScript API in a GCP project.
**Restrict the key to your domains before the repo goes public.** It ships in
the browser bundle and an unrestricted key can be billed by anyone.

**Google Calendar** — register the OAuth consent screen early; review is a
queue, not a build step. `.ics` export works with no credentials at all and is
the fallback if review stalls.

**Resend** — API key, then verify a domain (or use `onboarding@resend.dev` for
development).

## Known warnings

`npm audit` reports a moderate esbuild advisory reaching `drizzle-kit` through
`@esbuild-kit/esm-loader`. It affects a local dev server only and never ships.
`npm audit fix --force` would downgrade drizzle-kit from 0.31 to 0.18, so it is
deliberately left alone.
