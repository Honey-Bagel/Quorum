# Quorum — Design Doc

*(a trip coordinator for groups arriving from different places)*

CS4800 Software Engineering with AI · Term project · Jack Schoebel

---

## 1. Problem

Online friend groups — Discord servers, guild rosters, communities that have known each other for years — regularly try to meet in person for the first time, or travel together to a convention. The coordination is meaningfully harder than a family vacation:

- **Everyone arrives from a different city at a different time.** There is no single departure. Someone lands Thursday at 11:40pm, someone else Friday at 2pm, someone drives in Saturday morning.
- **"Split it evenly" isn't fair when getting there costs wildly different amounts.** The person flying in from Toronto spent $600 before the trip started. The local drove twenty minutes. Splitting the Airbnb six ways treats those two identically, and everyone can feel that it's off — but no tool gives them the numbers to talk about it.
- **Nobody wants to commit first.** Flights are non-refundable. Everyone waits to see if it's real, so it never becomes real.
- **All of this lives in a chat thread that scrolls away.** Dates, room splits, who paid for what, and who is actually coming are scattered across weeks of messages and re-litigated constantly.

The result is a meetup that gets discussed three times and happens zero times, or one that happens with half the group missing, or one where somebody quietly ends up resenting what it cost them.

### What's actually being replaced

In practice, groups today use some combination of: a Discord thread, a Google Sheet somebody maintains, Splitwise for money, and Airbnb links pasted into chat. Nobody owns the whole picture.

---

## 2. Target user

Members of established online communities (Discord servers, gaming guilds, fandom groups, long-running group chats) planning either:

- a **first in-person meetup**, or
- a **convention trip** (anime cons, gaming events, music festivals) where the event is fixed and the logistics around it are not.

Typically 4–10 people, aged roughly 18–30, arriving from 3+ different cities, often at least one international.

---

## 3. Existing solutions and where they fall short

| Tool | What it does | Gap for this user |
|---|---|---|
| Splitwise | Expense splitting, settle-up | Splits shared costs only — blind to what each person spent getting there |
| Wanderlog | Collaborative map itinerary + light expense tracking | Assumes the group is together; day-by-day itinerary model, not per-person arrival model |
| TripIt | Parses confirmation emails into one traveler's itinerary | Single-traveler; no group view, no splitting |
| Midway, PanFlights | Meet-in-the-middle flight search across multiple departure cities | Operate *before* booking; once flights are booked they're done |
| Group-trip apps (Troupe, Vacation Planner, etc.) | Voting, bedroom assignment, AI itineraries, arrival logging | Arrival logging is now table stakes, but it's a display field — nothing is computed from it |
| Google Sheet | Everything, badly | Someone has to maintain it; no structure, no reminders |

**Two assumptions run through all of them:** that the group travels together, and that a shared cost split evenly is a cost split fairly. Neither holds for this user.

---

## 4. Unique angle

### The headline claim

> **Existing tools split the bill evenly and call it fair. This one knows what it actually cost each person to be there.**

**Fairness-aware total burden.** Each member's own travel cost (flight, train, gas, airport parking) is tracked alongside the shared expenses. The app computes **total trip burden per person** — travel, lodging, and their share of shared costs — and surfaces the disparity. The group can then deliberately rebalance: the local who paid $8 in gas takes a larger share of the Airbnb; the person who flew across the continent takes less. The app doesn't impose a fairness rule, it makes the imbalance visible and gives the group a mechanism to act on it.

Nothing in the space does this. Splitwise is the default money tool for group trips and it is structurally blind to the cost of arriving, because it only knows about expenses somebody entered as shared.

### The structural feature that makes it possible

**The overlap window as a computed object.** Because each person's journey is modeled separately — real segments, real timezones, real cost — the app can derive things no shared-itinerary model can:

- when the whole group is **simultaneously on the ground** ("everyone is present Fri 2pm – Sun 11am"), which is the trip's actual usable duration
- a warning when a proposed change shrinks it ("Maya's new return flight cuts the full-group window from 41 hours to 19")
- the counterfactual — if one person drops, what does the window become?
- arrivals landing within ~90 minutes of each other, clustered into suggested shared airport pickups

This is the same data model that powers the burden calculation. One model, two payoffs.

### Third pillar

**Conditional commitment.** Not a status field — a mechanic. A member pledges *"I'll book if 4 others do."* Pledges show as a count without exposing who's wavering. When the threshold is met, everyone is pinged to book at the same time. Kickstarter logic applied to non-refundable flights, aimed directly at the nobody-goes-first deadlock.

---

## 5. Feature list

### Core (must ship)

- **Trip creation + invite link.** Auth, trip membership, roles (organizer vs member).
- **Per-person journey.** Arrival/departure segments with timezone handling and travel cost. Manual entry always available.
- **Overlap engine.** Full-group presence window, shrink warnings, drop-one counterfactuals, airport-pickup clustering.
- **Shared expenses.** Log an expense, choose who it applies to (not always everyone — one person skipped dinner), multi-payer support. **Debt simplification**: minimize the number of transfers needed to settle up.
- **Total burden view.** Travel cost + shared share, per person, side by side. Sorted, with the spread called out.
- **Rebalancing.** Adjust shared-expense weights to compensate for travel disparity, with a live preview of the resulting burden spread.
- **Conditional commitment.** Threshold pledges, aggregate counts, group-wide "go" notification when met, decision deadline countdown.
- **Confirmation ingestion.** Paste a flight/hotel/train confirmation email; an LLM extracts carrier, times, airport, price, confirmation code into structured fields. Populates both the journey and its cost in one step.
- **Trip dashboard.** One page: dates, overlap window, pledge status, burden spread, days until deadline.

### Stretch (only if ahead of schedule)

- Discord thread paste → LLM extracts proposed dates, budget signals, and open questions
- Receipt photo → itemized expense split (vision model)
- Email/Discord webhook reminders as the deadline approaches
- Timeline photo sharing (cut — see §9)

### Explicitly out of scope

- **Any actual booking or payment.** No flight ticketing, no hotel reservations, no money movement. The app records and coordinates; people book elsewhere. (Rationale in §9.)
- **Private budget ceilings.** Considered and dropped — see §9.
- Native mobile apps — responsive web only
- Real-time collaborative editing
- Map-based itinerary building — Wanderlog already does this well and it isn't the problem

---

## 6. Technical design

**Stack:** Next.js + TypeScript, Supabase (Postgres + auth + storage), deployed on Vercel. Anthropic API for confirmation parsing. All familiar, so the 10 weeks go to features rather than learning a stack.

**Core data model (sketch):**

```
User         id, email, display_name, home_timezone
Trip         id, name, destination, start_date, end_date,
             decision_deadline, created_by
Membership   user_id, trip_id, role, commitment_state
Segment      id, membership_id, kind (arrival|departure),
             datetime_utc, origin, carrier, confirmation_code,
             cost_cents            -- personal travel cost
Lodging      membership_id, kind (shared|hotel|home|hosted),
             cost_cents, nights          -- cost only when separate
Pledge       membership_id, threshold_count, created_at
Expense      id, trip_id, payer_id, amount_cents, description, occurred_at
ExpenseShare expense_id, user_id, weight
```

Burden per person = `sum(their Segment.cost_cents)` + `their Lodging.cost_cents` + `their weighted share of all Expenses`. The rebalancing UI writes `ExpenseShare.weight`, so the burden view and the settle-up math read from the same source and can never disagree.

**Three pieces of real logic** — these are what keep the project from being plain CRUD:

- **Overlap solver.** Given N arrival/departure segments across timezones, compute the maximal window where all members are simultaneously present, plus the window for each all-but-one subset.
- **Debt simplification.** From expenses and shares, produce the minimum-cardinality set of transfers that settles all balances. Greedy max-creditor/max-debtor matching is sufficient and demos well.
- **Rebalance suggestion.** Given current burdens and a target (equalize totals, or cap the spread at $X), solve for shared-expense weights that get there. Start with proportional adjustment; only get fancier if there's time.

**LLM extraction** is a single structured-output call per pasted confirmation, with schema validation and a manual-correction UI on the result. Never trust the extraction silently — always show what it parsed and let the user fix it.

---

## 7. Ten-week plan

| Week | Milestone |
|---|---|
| 1 | User interviews, idea pitch, requirements locked |
| 2 | Schema, auth, trip creation + invite flow |
| 3 | Per-person journey CRUD, timezone handling, travel and lodging costs |
| 4 | Overlap solver + trip dashboard |
| 5 | Expense logging + share assignment |
| 6 | Debt simplification + settle-up view |
| 7 | **Total burden view + rebalancing** (the headline feature — protect this week) |
| 8 | Conditional commitment + deadline countdown |
| 9 | Confirmation-email parsing; polish; responsive pass |
| 10 | Testing, deploy, demo prep, writeup |

Week 9 is the compressible one — confirmation parsing is a convenience layer over manual entry, so it can shrink or slip without breaking the demo. Week 7 cannot slip; it's the thing the whole pitch rests on.

---

## 8. Customer discovery — interview guide

**Requirements per assignment:** at least 2 interviews. Not classmates in CS4800, not myself. Friends, family, coworkers, strangers all fine. Record on a phone, upload to YouTube (public or private), link inside the Google Slides.

**Who to ask:** people who have been in an online friend group that tried to meet up — whether it happened or not. The failed attempts are more useful than the successful ones. If you can get one person who traveled far and one who was the local host, that's ideal for the burden question.

### Ground rules

The assignment is explicit that this is **not** a pitch. Do not describe the app before or during the interview. If you describe it first, everything after that is them being polite. Ask about what already happened, in the past tense, and let the problems surface on their own. Describe the idea only after you've stopped recording, if at all.

### Questions

**Warm-up / establish the story**
1. Tell me about a time your online friend group tried to meet up in person. What happened?
2. Did it actually happen? What made it happen, or what made it fall apart?
3. How many people, and roughly where was everyone coming from?

**Coordination mechanics (open — don't name tools)**
4. Walk me through how you organized it. Where did the conversation happen?
5. Did anyone keep track of the details somewhere? What did that look like?
6. What was the most annoying part of the whole process?
7. Was there anything the group had to decide over and over because it kept getting lost?

**Arrivals**
8. Did everyone get there at the same time? How did you handle people showing up at different times?
9. Was there anything you all wanted to do together that was hard to schedule around people's arrivals?
10. Was airport pickup or getting people to the place something you had to sort out?

**Money — the important block, ask it carefully**
11. How did you handle paying for shared things?
12. Roughly what did it cost you personally to get there — flight, gas, whatever?
13. Did it cost everyone about the same to get there, or were some people spending a lot more than others?
14. How did the group handle that, if at all? Did anyone bring it up?
15. Did it ever feel like some people were paying more than their share overall? *(open-ended — let them define "share")*
16. Did anyone end up not coming? Do you know why?

**Commitment**
17. How long was it between "we should do this" and someone actually booking something?
18. Did people commit at the same time, or did some wait to see what others did?
19. Was anyone waiting for a certain number of people to be in before they'd book?

**Closing**
20. If you did it again, what would you want to be different?
21. Is there anything I didn't ask about that was a bigger deal than you expected?

Questions 13–15 and 19 are the ones that validate or kill the headline claim. Give them room; don't rush past a pause.

### What to listen for

Map their answers to features. If the evidence isn't there, cut the feature.

| If they say… | Supports |
|---|---|
| "I flew from X, but Ana just drove over" / "it cost me way more than them" | **Total burden + rebalancing — the headline** |
| "we split the place evenly but it felt weird" | Rebalancing |
| "we could never pin down dates" / "we did the big dinner before two people even landed" | Overlap engine |
| "someone was picking people up all weekend" | Arrival clustering |
| "nobody wanted to book first" / "I was waiting to see who else was in" | Conditional commitment |
| "two of us stayed with my cousin" / "the local didn't pay for the Airbnb" | Lodging + subset splitting |
| "figuring out who owed what was a nightmare" | Expense splitting, debt simplification |
| "everything was buried in the Discord" | The whole premise — get this on tape if you can |

**Prepare for the plan to change.** If neither interviewee raises travel-cost disparity but both describe scheduling chaos, the overlap engine becomes the headline and burden drops to secondary. Let the interviews reorder the pitch — that's what this part of the assignment is grading.

---

## 9. Decisions and rationale

**Fairness-aware burden over "built for online friends."** The earlier framing — that this is for internet friend groups rather than families — is a positioning claim, not a capability, and any competitor can say their tool works for that audience too. The assignment asks what can be done *better*. Total burden is a verb: compute something nobody else computes.

**Private budget ceilings dropped.** The idea was for each member to privately submit a max nightly lodging cost, with only the group-safe constraint surfaced. The flaw is de-anonymization by elimination: in a group of six, if the surfaced cap is $60 and five people know they set theirs higher, the sixth is identified. Group sizes here are exactly small enough for that to happen. The burden view addresses the same underlying problem — money asymmetry within the group — with numbers people can actually discuss.

**No booking or payments.** Amadeus decommissioned its Self-Service API portal in July 2026, removing the standard free on-ramp for student travel projects. Remaining options (Duffel, Kiwi) involve payment handling and liability; hotel and restaurant reservation APIs are partner-gated. Ingesting confirmations people already received delivers the same data with none of the overhead.

**No AI itinerary generation.** Wanderlog, Vacation Planner and others already ship it. It's the generic AI-travel move and it doesn't touch this problem. AI is used only where it removes real friction: pulling structure out of text people already have.

**Name: Quorum.** A quorum is the number of people required before something can proceed, which is exactly the conditional-commitment mechanic. It also gives the group a word to use in conversation ("do we have quorum yet?"). Check npm and the .com/.app domains before registering anything — it is a common enough word that something will already be using it.

**Photo sharing cut.** Commodity feature (iCloud, Google Photos, Discord), post-trip rather than pre-trip, and unlikely to be supported by interview evidence. Revisit only if an interviewee raises it unprompted.

---

## 10. Presentation plan (3 slides, under 2 minutes)

Assignment requires Google Slides with the YouTube link embedded. PowerPoint not accepted. Submit the Slides link via the form before presenting.

**Slide 1 — The problem.**
Online friend groups meeting up coordinate across different cities, different arrival times, and very different costs of showing up — in a Discord thread that scrolls away. One supporting visual: a screenshot of a real chaotic planning thread beats a stock photo.

**Slide 2 — The users.**
Embedded YouTube clip (under 1 minute) of interviewees describing what went wrong. Plus 3–4 bullets of concrete findings, phrased as what they said, not what you concluded. The best possible clip is someone saying some version of *"I spent five hundred dollars on flights and then we split the house evenly."*

**Slide 3 — Proposed solution.**
One-sentence description and the feature list. The deck currently runs without the product name on it; add "Quorum" to the slide only if you want it introduced during the pitch. Closing line:

> Existing tools split the bill evenly and call it fair. This one knows what it actually cost each person to be there.

**Timing:** 2 minutes means roughly 20 seconds on slide 1, 50 on the video, 40 on the solution, 10 of slack. Rehearse against a timer.

---

## 11. Open risks

- **The headline depends on interview evidence.** If neither user raises cost disparity, the pitch has to reorder around the overlap engine. Know in advance which slide 3 you're using.
- **Travel cost requires self-reporting.** People have to enter what they spent getting there. If confirmation parsing can pull the fare automatically, that friction mostly disappears — which is an argument for not letting week 9 slip too far.
- **Rebalancing is socially delicate.** Showing that one person is carrying more can create friction rather than resolve it. Frame the UI as information the group acts on together, never as the app declaring someone underpaid.
- **Feature count vs. 10 weeks.** Three pillars plus splitting is at the limit. Anything added displaces something.
- **Timezone handling is a classic time sink.** Store UTC, convert at render, use a real library, don't hand-roll it.
- **LLM extraction on messy real confirmations** varies a lot by airline. The manual-correction UI isn't optional — build it alongside the parser, not after.
