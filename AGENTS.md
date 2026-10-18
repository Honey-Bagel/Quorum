<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Quorum project rules

Full context: [README.md](README.md), [PRODUCT.md](PRODUCT.md),
[quorum-design-doc.md](quorum-design-doc.md), [DESIGN.md](DESIGN.md).

These invariants come from the design docs. Breaking one is a bug even if it
typechecks and the tests pass.

1. **Money is integer cents everywhere.** Never a float, never a dollar amount
   in the database. Use `splitCents` in `src/lib/burden.ts` for any division —
   it distributes remainder pennies so shares sum exactly to the total.
2. **Times are stored UTC, converted at render.** Use `src/lib/format.ts` and
   always pass an explicit IANA timezone. Never hand-roll a UTC offset.
3. **Burden and settle-up read the same source.** Both derive from
   `ExpenseShare.weight` through `shareOf()`. Never add a second place a share
   is stored — a test in `burden.test.ts` fails if they can disagree.
4. **Never trust LLM extraction silently.** `src/lib/extract.ts` must stay
   incapable of writing to the database. It returns a candidate; a human
   confirms every field before it is saved.
5. **Check membership before touching a trip.** Every server action and page
   that takes a `tripId` starts with `requireMembership(tripId)` from
   `src/lib/auth.ts`. RLS is defence in depth, not the guard.
6. **No state encoded in colour alone.** Every warning carries an icon and
   text, every pledge state a count, every burden bar its figure. WCAG 2.1 AA.
7. **Supabase is Postgres + auth, not a data API.** Query server-side with
   Drizzle. Do not add browser-side `supabase.from(...)` data access.

## Design

Visual values live in `DESIGN.md` and are already ported into
`src/app/globals.css` as tokens and `q-*` component classes. Do not re-derive
colours or sizes — read them from there. `mockups/` holds the seven approved
screens as working HTML; match them.

Tabular figures (`.tabular`) are mandatory on every money and time value.

## Testing

The three solvers (`overlap`, `burden`/settle-up, `rebalance`) are pure
functions with no I/O. Any change to them needs a test. Run `npm test`.
