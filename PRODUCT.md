# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

delegated: Next.js (App Router) + TypeScript + Tailwind CSS, Supabase (Postgres/auth/storage), deployed on Vercel. The design doc named this stack; the user left the final call to me and I confirmed it rather than substituting something else — the 10-week term budget argues for familiar tooling, and Supabase row-level security maps cleanly onto trip membership.

Design deliverables in this phase ship as standalone HTML + Tailwind (CDN) mocks so they are reviewable in a browser without a database, written with component boundaries that port into App Router `.tsx` files verbatim.

## Users

Members of established online communities — Discord servers, gaming guilds, fandom groups, long-running group chats — planning either a first in-person meetup or a convention trip (anime cons, gaming events, music festivals).

Typical group: 4–10 people, roughly 18–30 years old, arriving from 3+ different cities, often with at least one international traveler. Two distinct situations inside one group:

- **The organizer** — the person who would otherwise be maintaining the Google Sheet. Needs the whole picture on one page and a way to move the group off dead center.
- **The member** — decides whether to book a non-refundable flight. Needs to know if the trip is real, what it will cost them in total, and whether that cost is in line with what everyone else is carrying.

The job: turn a recurring "we should all meet up" conversation into a trip that actually happens, without anyone quietly eating an unfair share of the cost.

## Product Purpose

Quorum coordinates group trips where every member arrives separately, from a different city, at a different time, having spent a wildly different amount to get there.

It replaces the combination of a Discord thread, a hand-maintained Google Sheet, Splitwise, and pasted Airbnb links — none of which own the whole picture.

Success: the meetup happens, the full group is on the ground together for a usable window, and nobody finishes the trip resenting what it cost them.

## Positioning

> Existing tools split the bill evenly and call it fair. This one knows what it actually cost each person to be there.

Two assumptions run through every competing tool: that the group travels together, and that a shared cost split evenly is a cost split fairly. Neither holds for this user. Quorum breaks both.

Three pillars, in priority order:

1. **Fairness-aware total burden.** Each member's own travel cost (flight, train, gas, airport parking) is tracked alongside shared expenses. The app computes total trip burden per person and surfaces the disparity. The group can then deliberately rebalance. The app never imposes a fairness rule — it makes the imbalance visible and gives the group a mechanism to act on it. Splitwise is structurally blind to this because it only knows about expenses somebody entered as shared.
2. **The overlap window as a computed object.** Because each journey is modeled separately with real segments, timezones, and costs, the app derives the window when the whole group is simultaneously on the ground, warns when a proposed change shrinks it, computes drop-one counterfactuals, and clusters arrivals within ~90 minutes into suggested shared airport pickups. Same data model as the burden calculation — one model, two payoffs.
3. **Conditional commitment.** Not a status field, a mechanic. A member pledges "I'll book if 4 others do." Pledges show as a count without exposing who is wavering. When the threshold is met, everyone is pinged to book at once. Kickstarter logic aimed at the nobody-goes-first deadlock.

## Operating Context

The conversation starts and largely stays in Discord. Quorum is the place the group goes when the thread has scrolled away and nobody can remember what was decided. It is opened on a phone as often as a laptop — someone checking pledge count between classes, someone pasting a flight confirmation the moment it lands in their inbox.

Money in this group is social, not administrative. Raising cost disparity is awkward, which is why the numbers have to do the raising. The rebalancing UI is read aloud in a voice call as often as it is used alone.

Real artifacts that flow through the product: airline and hotel confirmation emails pasted as raw text, Discord message dumps, arrival times in three or more timezones.

## Capabilities and Constraints

**Core (must ship):**

- Trip creation, invite link, auth, membership roles (organizer vs member)
- Per-person journey: arrival/departure segments, timezone handling, travel cost; manual entry always available
- Overlap engine: full-group presence window, shrink warnings, drop-one counterfactuals, airport-pickup clustering
- Shared expenses: who an expense applies to (not always everyone), multi-payer support, debt simplification to minimize transfers
- Total burden view: travel cost + lodging + shared share, per person, sorted, spread called out
- Rebalancing: adjust shared-expense weights with live preview of the resulting burden spread
- Conditional commitment: threshold pledges, aggregate counts, group-wide "go" notification, decision deadline countdown
- Confirmation ingestion: paste a flight/hotel/train confirmation, LLM extracts carrier, times, airport, price, confirmation code into structured fields — always shown for correction, never trusted silently
- Trip dashboard: dates, overlap window, pledge status, burden spread, days until deadline
- **Activities / itinerary:** proposed things to do, who is in for each, scheduled against the overlap window. (Added by the user 2026-09-14; extends the design doc.)
- **In-app discussion:** a persistent thread per trip and comments on individual items. (Added by the user 2026-09-14. Note: this reverses the design doc assumption that conversation stays in Discord. The doc premise -- everything is buried in a thread that scrolls away -- still argues that decisions must live in durable structured objects, not only in the chat.)

**Out of scope, deliberately:** any actual booking or payment (no ticketing, no reservations, no money movement); private budget ceilings (dropped — de-anonymization by elimination in groups this small); native mobile apps (responsive web only); real-time collaborative editing; map-based itinerary building; AI itinerary generation.

**Terminology:** burden (a person's all-in cost), spread (the gap between highest and lowest burden), overlap window (when everyone is simultaneously present), quorum/pledge threshold, segment, settle-up.

**Technical constraints:** store all times in UTC and convert at render using a real timezone library. Burden and settle-up must read from the same source (`ExpenseShare.weight`) so they can never disagree. LLM extraction is one structured-output call per confirmation with schema validation and a manual-correction UI.

## Brand Commitments

**Name: Quorum.** A quorum is the number of people required before something can proceed — exactly the conditional-commitment mechanic. It also gives the group a word to use in conversation ("do we have quorum yet?"). Domain and npm availability unverified.

**Voice:** the app reports, it does not editorialize. Rebalancing is framed as information the group acts on together, never as the app declaring someone underpaid. This is a binding constraint on copy, not a preference.

No logo, wordmark, color, or typographic commitments exist yet.

**Visual register (user decision, 2026-09-14):** clean and familiar -- the Linear/Notion dashboard register. Light ground, generous whitespace, one restrained accent, soft cards, a system-sans stack, immediately intuitive with a low learning curve. The user was shown expressive alternatives (printed-timetable, spectrogram, scoreboard worlds) and explicitly chose the category standard. Per Impeccable's standing-exit rule this is executed at full craft, without irony or smuggled quirk. Differentiation therefore lives in what the screens compute -- burden spread, overlap window, pledge threshold -- never in visual novelty.

## Evidence on Hand

- `quorum-design-doc.md` — full product design doc, data model, ten-week plan, decisions and rationale.
- User interviews: **required by the assignment, not yet conducted.** At least two, non-classmates. Questions 13–15 and 19 in the interview guide are the ones that validate or kill the headline claim.
- No testimonials, customers, usage data, press, screenshots, or partner logos exist. None may be fabricated in any surface. The landing page must persuade on mechanism alone.
- Assignment deliverable: 3 Google Slides under 2 minutes, with an embedded YouTube interview clip.

## Product Principles

1. **Compute, do not display.** Arrival logging is table stakes across the category; every competitor shows it as a field. Quorum value is in what it derives from that data — the window, the spread, the counterfactual. If a screen only echoes what someone typed, it is not carrying its weight.
2. **Make the imbalance visible; let the group decide.** The app surfaces disparity and provides the mechanism. It never adjudicates fairness or assigns blame.
3. **One model, two payoffs.** Burden and overlap read from the same per-person journey data. Never build a second source of truth for either.
4. **Never trust extraction silently.** Anything an LLM pulled out of pasted text is shown for correction before it becomes a fact in the trip.
5. **The trip must survive the thread.** Every decision the group keeps re-litigating in Discord needs a durable, single, scannable home.

## Accessibility & Inclusion

Responsive web is the only platform, and phone use is a primary scene rather than a fallback — layouts must work fully at ~390px.

Burden disparity, pledge state, and overlap warnings must never be encoded in color alone; each needs a text or numeric carrier. Money and time figures need sufficient contrast at small sizes. Target WCAG 2.1 AA.
