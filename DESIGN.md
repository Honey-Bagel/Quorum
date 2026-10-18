# Design

Visual system for Quorum, derived from the approved comps in `.impeccable/mocks/`.

## Direction contract

**THESIS.** A trip coordinator that reads as calm, warm, everyday software. It refuses the two category defaults: the cold indigo-on-white SaaS dashboard and the dark "fintech" panel. Differentiation is carried by what the screens compute — burden spread, overlap window, quorum threshold — never by visual novelty.

**OWN-WORLD.** Warm off-white ground, white cards, hairline warm-grey borders, a single warm forest green accent. Friendly geometric sans, tabular figures on every number. Pastel initial avatars as the one source of per-person color. Soft 8px corners, restrained shadows.

**STORY.** A member opens the app and within seconds knows: how long everyone is actually together, whether the trip is happening, what it will cost them relative to everyone else, and by when they must decide.

**FIRST VIEWPORT.** Persistent sidebar, breadcrumb top bar, page title with primary action, an alert banner when the overlap engine has something to say, four stat cards, then timeline left and cost panel right.

**FORM.** Category standard executed at full craft (Impeccable standing exit), chosen by the user against the Notion and Splitwise/Airbnb craft bar. Seed key b26c38f6.

**FINISH.** unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Color

All values sampled from the approved comps. Contrast verified against WCAG 2.1 AA.

| Token | Value | Use | Contrast |
|---|---|---|---|
| `--ground` | `#faf9f6` | Page background | — |
| `--surface` | `#ffffff` | Cards, panels, table rows | — |
| `--sidebar` | `#f2f0ea` | Sidebar and context rails | — |
| `--text` | `#26241f` | Primary text | 15.50:1 on surface |
| `--text-muted` | `#6e6a60` | Secondary text, labels | 5.39:1 on surface |
| `--border` | `#e6e2d9` | Hairline dividers (decorative only) | 1.29:1 — never sole carrier |
| `--border-strong` | `#d8d3c7` | Focus rings, selected rows | — |
| `--primary` | `#3f6034` | Active nav, primary buttons, links, overlap band | 7.16:1 both directions |
| `--primary-hover` | `#34501f` | Hover on primary | 9.08:1 on white |
| `--primary-tint` | `#e8f0e6` | Soft fills, active pills, system cards | text 13.32:1 |
| `--warning` | `#8a5a00` | Warning text | 5.49:1 on warning tint |
| `--warning-tint` | `#fdf6e3` | Warning banner ground | — |
| `--danger` | `#b3261e` | Destructive actions | 6.54:1 on surface |
| `--success` | `#3f6212` | Confirmed states | 7.08:1 on surface |

**Burden chart tonal ramp** (stacked bar segments, dark to pale):
`#2f4a27` travel · `#6f8a52` lodging · `#c9dcc0` shared.

Adjacent segments sit at ~2.5:1 against each other. That is below text contrast by design — they are adjacent chart fills, and every segment additionally carries a legend label and its own figure, so color is never the sole carrier.

**Member avatar pastels** — one assigned per member, used consistently across every screen (bar color, avatar, row marker): `#cfe3d4`, `#dcd3ee`, `#f6d3cb`, `#fae6c0`, `#cfe0f2`, `#f3d7e6`.

### Color rules

- Warm forest green `#3f6034` is the only accent. Never introduce a second brand hue.
- Amber means "the overlap engine has flagged something", never decoration.
- Per the accessibility constraint, **no state is encoded in color alone.** Every warning carries an icon and text; every pledge state carries a count; every burden bar carries its figure.

## Typography

A friendly geometric sans throughout. System stack with a webfont upgrade path:

```
font-family: "Inter var", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
font-variant-numeric: tabular-nums;  /* mandatory on all money and time */
```

| Role | Size | Weight |
|---|---|---|
| Page title | 30px | 600 |
| Card title | 16px | 600 |
| Stat figure | 30px | 700, tabular |
| Body | 14px | 400 |
| Secondary / caption | 13px | 400, muted |
| Table column header | 11px | 600, uppercase, 0.06em tracking, muted |

Every currency and time value uses tabular figures so columns align down the page. This is not optional — it is what makes the burden comparison readable.

## Layout

- **Sidebar** 240px fixed, `--sidebar` ground, full height. Wordmark, trip switcher, nav with count badges, member avatar row, invite link, user row with role.
- **Top bar** breadcrumb, search, notification bell, user avatar.
- **Content** max-width 1280px, 32px padding, 8px spacing scale (8/12/16/24/32/48).
- **Cards** white, 1px `--border`, 8px radius, `0 1px 2px rgba(0,0,0,0.04)`.
- **Side panels** 380px, slide over content from the right, hairline left border.

## Components

Documented from the comps: stat card, filter pill row, data table with hover row actions, side panel, stacked burden bar, rebalance slider with live preview, activity card with going/undecided avatar cluster, chat bubble, inline system card, inline embedded item card, parsed-field row with confidence flag, empty dashed placeholder card, pagination strip.

### Signature components

**Presence timeline.** Day-column grid, one row per member, rounded green bar per person, pale green vertical band where all bars intersect, labelled chip giving the window duration. Appears on Overview, Journeys (timeline view), and Activities (as a slim strip).

**Stacked burden bar.** Three tonal green segments (travel, lodging, shared) with a right-aligned total and a dashed average line across the chart. The comparison the whole product exists to make.

**Parsed-field row.** Label, value in an input, pencil affordance, and an amber border plus confidence note when extraction was uncertain. Enforces "never trust extraction silently".

## Responsive

Phone (~390px) is a primary scene, not a fallback.

- Sidebar collapses to a bottom tab bar.
- Stat cards go 4-up → 2-up → 1-up.
- Two-column regions stack; the chat rail becomes its own tab.
- Tables become stacked cards, one per row, keeping the figure right-aligned.
- The presence timeline keeps horizontal scroll with the member column pinned — it is never truncated.

## Motion

Restrained. 150ms ease-out on hover and state change, 200ms on panel and modal entry. Timeline bars animate width on load once. Honor `prefers-reduced-motion` by disabling all transforms.
