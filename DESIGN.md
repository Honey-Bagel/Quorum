---
name: Quorum
description: Trip coordination for groups arriving from different places, set as calm, warm, everyday software.
colors:
    ground: "#faf9f6"
    surface: "#ffffff"
    sidebar: "#f2f0ea"
    text: "#26241f"
    text-muted: "#6e6a60"
    text-tag: "#5d5a51"
    border: "#e6e2d9"
    border-strong: "#d8d3c7"
    border-hover: "#c7c1b2"
    primary: "#3f6034"
    primary-hover: "#34501f"
    primary-tint: "#e8f0e6"
    primary-line: "#cbdcc5"
    on-primary: "#ffffff"
    row-hover: "#fbfaf7"
    track: "#f4f2ec"
    average-line: "#a9a598"
    warning: "#8a5a00"
    warning-tint: "#fdf6e3"
    warning-line: "#ecd9a8"
    warning-border: "#d9a441"
    warning-field: "#fffdf6"
    danger: "#b3261e"
    danger-tint: "#fdf1f0"
    danger-line: "#e9c4c1"
    danger-field: "#fffcfc"
    success: "#3f6212"
    skeleton-a: "#efece4"
    skeleton-b: "#f6f4ef"
    burden-travel: "#2f4a27"
    burden-lodging: "#6f8a52"
    burden-shared: "#c9dcc0"
    member-1: "#cfe3d4"
    member-2: "#dcd3ee"
    member-3: "#f6d3cb"
    member-4: "#fae6c0"
    member-5: "#cfe0f2"
    member-6: "#f3d7e6"
    dark-ground: "#191815"
    dark-surface: "#22201c"
    dark-sidebar: "#1e1d19"
    dark-text: "#ece8df"
    dark-text-muted: "#a9a397"
    dark-border: "#34312b"
    dark-border-strong: "#4a463d"
    dark-primary: "#8fbd7c"
    dark-primary-hover: "#a6cc95"
    dark-primary-tint: "#26331f"
    dark-on-primary: "#10190c"
    dark-warning: "#e6b866"
    dark-warning-tint: "#33291a"
    dark-danger: "#f2948a"
    dark-success: "#9fcb7e"
    dark-burden-travel: "#cfe8c1"
    dark-burden-lodging: "#729a62"
    dark-burden-shared: "#3b5434"
typography:
    display:
        fontFamily: "Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif"
        fontSize: "56px"
        fontWeight: 650
        lineHeight: 1.04
        letterSpacing: "-0.035em"
    section-title:
        fontFamily: "Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif"
        fontSize: "32px"
        fontWeight: 600
        lineHeight: 1.15
        letterSpacing: "-0.025em"
    lead:
        fontFamily: "Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif"
        fontSize: "18px"
        fontWeight: 400
        lineHeight: 1.55
    headline:
        fontFamily: "Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif"
        fontSize: "30px"
        fontWeight: 600
        lineHeight: 1.15
        letterSpacing: "-0.02em"
    stat-figure:
        fontFamily: "Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif"
        fontSize: "30px"
        fontWeight: 700
        lineHeight: 1.1
        letterSpacing: "-0.02em"
        fontFeature: "\"tnum\" 1"
    title:
        fontFamily: "Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif"
        fontSize: "16px"
        fontWeight: 600
    body:
        fontFamily: "Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif"
        fontSize: "14px"
        fontWeight: 400
        lineHeight: 1.5
    caption:
        fontFamily: "Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif"
        fontSize: "13px"
        fontWeight: 400
    label:
        fontFamily: "Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif"
        fontSize: "11px"
        fontWeight: 600
        letterSpacing: "0.06em"
    scale:
        initials-xs: "9px"
        tab-label: "10px"
        label: "11px"
        micro: "12px"
        caption: "13px"
        body: "14px"
        cta: "15px"
        title: "16px"
        lead: "18px"
        state-title: "20px"
        wordmark: "21px"
        auth-title: "22px"
        figure-sm: "24px"
        figure-phone: "26px"
        headline: "30px"
        section-title: "32px"
        display-phone: "40px"
        display: "56px"
rounded:
    track: "4px"
    field: "6px"
    card: "8px"
    tile: "10px"
    modal: "12px"
    pill: "999px"
spacing:
    xs: "8px"
    sm: "12px"
    md: "16px"
    lg: "24px"
    xl: "32px"
    xxl: "48px"
components:
    button-primary:
        backgroundColor: "{colors.primary}"
        textColor: "{colors.on-primary}"
        typography: "{typography.body}"
        rounded: "{rounded.card}"
        padding: "10px 16px"
    button-primary-hover:
        backgroundColor: "{colors.primary-hover}"
    button-secondary:
        backgroundColor: "{colors.surface}"
        textColor: "{colors.text}"
        rounded: "{rounded.card}"
        padding: "10px 16px"
    button-secondary-hover:
        backgroundColor: "{colors.sidebar}"
    button-quiet:
        textColor: "{colors.text-muted}"
        rounded: "{rounded.card}"
        padding: "10px 16px"
    button-danger:
        backgroundColor: "{colors.surface}"
        textColor: "{colors.danger}"
        rounded: "{rounded.card}"
        padding: "10px 16px"
    button-danger-hover:
        backgroundColor: "{colors.danger-tint}"
    card:
        backgroundColor: "{colors.surface}"
        rounded: "{rounded.card}"
        padding: "20px"
    input:
        backgroundColor: "{colors.surface}"
        textColor: "{colors.text}"
        rounded: "{rounded.field}"
        padding: "10px 12px"
    input-warning:
        backgroundColor: "{colors.warning-field}"
    input-error:
        backgroundColor: "{colors.danger-field}"
    pill:
        backgroundColor: "{colors.surface}"
        textColor: "{colors.text}"
        typography: "{typography.caption}"
        rounded: "{rounded.pill}"
        padding: "8px 14px"
    pill-active:
        backgroundColor: "{colors.primary-tint}"
        textColor: "{colors.primary}"
    segmented-active:
        backgroundColor: "{colors.primary-tint}"
        textColor: "{colors.primary}"
        rounded: "{rounded.field}"
        padding: "7px 16px"
    tag-neutral:
        backgroundColor: "{colors.sidebar}"
        textColor: "{colors.text-tag}"
        typography: "{typography.label}"
        rounded: "{rounded.pill}"
        padding: "3px 9px"
    tag-warning:
        backgroundColor: "{colors.warning-tint}"
        textColor: "{colors.warning}"
        rounded: "{rounded.pill}"
        padding: "3px 9px"
    banner-warning:
        backgroundColor: "{colors.warning-tint}"
        textColor: "{colors.text}"
        rounded: "{rounded.card}"
        padding: "16px 20px"
    banner-danger:
        backgroundColor: "{colors.danger-tint}"
        rounded: "{rounded.card}"
        padding: "16px 20px"
    system-card:
        backgroundColor: "{colors.primary-tint}"
        rounded: "{rounded.card}"
        padding: "14px 16px"
    nav-item-active:
        backgroundColor: "{colors.surface}"
        textColor: "{colors.primary}"
        rounded: "{rounded.card}"
        padding: "9px 11px"
    tabbar-item-active:
        backgroundColor: "{colors.primary-tint}"
        textColor: "{colors.primary}"
        rounded: "{rounded.field}"
    window-chip:
        backgroundColor: "{colors.primary}"
        textColor: "{colors.on-primary}"
        rounded: "{rounded.field}"
        padding: "4px 10px"
    chat-bubble:
        backgroundColor: "{colors.surface}"
        textColor: "{colors.text}"
        rounded: "{rounded.modal}"
        padding: "10px 14px"
---

# Design System: Quorum

Values live in `src/app/globals.css` (`@theme` for Tailwind, `:root` for the `q-*` component layer) and are mirrored in the frontmatter above. The frontmatter is normative; this prose explains where and why. Recorded from the shipped build on 2026-10-17. The original comps are in `.impeccable/mocks/`; the seven approved screens are working HTML in `mockups/`.

## Overview

**Creative North Star: "The Shared Itinerary"**

Quorum reads as calm, warm, everyday software: a printed itinerary on a kitchen table, not a dashboard. Warm off-white ground, white hairline cards, one forest green, Inter with tabular figures, pastel initial avatars as the only per-person colour. Density is moderate. A screen holds a lot of figures, but each sits in a card with room around it, and every figure is aligned so it can be compared down a column.

Differentiation comes from what the screens compute (burden spread, overlap window, quorum threshold), never from visual novelty. The signature components are the computations drawn: the presence timeline with its overlap band, the stacked burden bar against a dashed average, the arrivals board whose window band is cut when a flight changes. The brand mark is the same idea at 32px: three rings with only their shared region filled.

Two refusals hold across the system: the cold indigo-on-white SaaS dashboard and the black "fintech" panel. The app-only dark theme is warm charcoal for this reason, never black. On the marketing surface, a third: no text-only "less stress" hero and no illustration standing in for the product. Every landing figure is computed by the real solvers from one example trip.

**Key Characteristics:**
- Warm off-white ground, white cards, warm-grey hairlines; flat with a whisper of shadow.
- One accent, forest green, used for action, current place and the overlap window.
- Inter throughout, tabular figures on every money and time value.
- Per-person colour comes only from six pastel avatars.
- No state carried by colour alone (project invariant 6, WCAG 2.1 AA).
- Two type tiers: the app tops out at 30px; a marketing tier exists only on signed-out pages.
- Light by default; a warm-charcoal dark theme follows the OS on signed-in screens only.

### App direction contract

**THESIS.** A trip coordinator that reads as calm, warm, everyday software. It refuses the two category defaults: the cold indigo-on-white SaaS dashboard and the dark "fintech" panel. Differentiation is carried by what the screens compute (burden spread, overlap window, quorum threshold), never by visual novelty.

**OWN-WORLD.** Warm off-white ground, white cards, hairline warm-grey borders, a single warm forest green accent. Inter, tabular figures on every number. Pastel initial avatars as the one source of per-person colour. Soft 8px corners, restrained shadows.

**STORY.** A member opens the app and within seconds knows how long everyone is actually together, whether the trip is happening, what it will cost them relative to everyone else, and by when they must decide.

**FIRST VIEWPORT.** Persistent sidebar, breadcrumb top bar, page title with primary action, an alert banner when the overlap engine has something to say, four stat cards, then timeline left and cost panel right.

**FORM.** Category standard executed at full craft, chosen by the user against the Notion and Splitwise/Airbnb craft bar. Seed key b26c38f6.

### Landing direction contract (as built; also emitted as an HTML comment by `src/app/layout.tsx`)

**THESIS.** The landing page shows Quorum computing on one example trip. It refuses the category's text-only "less stress" hero and any illustration standing in for the product.

**OWN-WORLD.** The app world unchanged: warm off-white ground, white hairline cards, forest green as the only accent, Inter with tabular figures, pastel initial avatars. Adds a marketing type tier only.

**STORY.** A visitor from a Discord thread sees six friends land at different times, sees the window and the cost gap computed, flips Maya's flight and watches both move, then starts a trip.

**FIRST VIEWPORT.** Top bar: mark, Sign in, Start a trip. Left 5/12: 56px headline, lead, Start a trip, invite line. Right 7/12: arrivals board, six rows by landing time, totals "Everyone here 32h" and the $1,242.02 spread; one toggle for Maya's flight.

**FORM.** Arrivals board (user's choice of structure), third on the ordered list of seven, seed key 1e294344.

## Colors

A warm neutral ground with one forest green doing all the accent work, amber reserved for the engine's warnings, and six pastels reserved for people.

### Primary
- **Forest Green** (#3f6034): primary buttons, active nav text, links, the invite link, focus rings, caret, presence timeline bars, the arrivals-board window band and the "Everyone here" window chip. 7.16:1 against white in both directions.
- **Deep Forest** (#34501f): hover on primary buttons and links.
- **Sage Wash** (#e8f0e6): active pills, active segmented and tab-bar items, info banners, inline system cards, the overlap band, `::selection`. Text on it is 13.32:1.
- **Sage Line** (#cbdcc5): the border that edges every sage-wash fill and the overlap band.
- **On Primary** (#ffffff light, #10190c dark): text and icons on a primary fill. In dark it flips to near-black ink because the lifted green is too light for white text.

### Tertiary (state)
- **Engine Amber** (#8a5a00): warning text, the warning banner's 4px left rule, warning icons. 5.49:1 on its tint.
- **Amber Wash** (#fdf6e3), **Amber Line** (#ecd9a8), **Amber Field Edge** (#d9a441), **Amber Field** (#fffdf6): warning banner ground, warning tag border, low-confidence parsed-field border and fill.
- **Brick** (#b3261e): destructive buttons, form errors, the danger banner rule. 6.54:1 on surface. **Brick Wash** (#fdf1f0), **Brick Line** (#e9c4c1), **Brick Field** (#fffcfc) for the danger banner, danger-button hover and errored inputs.
- **Confirmed Green** (#3f6212): confirmed states only.

### Neutral
- **Linen Ground** (#faf9f6): page background, the top bar, and the arrivals board's totals strip.
- **Card White** (#ffffff): cards, panels, tables, inputs, chat bubbles.
- **Oat Rail** (#f2f0ea): sidebar, phone tab bar, neutral tags, secondary-button hover.
- **Ink** (#26241f): primary text, 15.50:1 on surface. Also the fixed initial colour inside every avatar.
- **Driftwood** (#6e6a60): secondary text, captions, column headers, counts. 5.39:1 on surface.
- **Tag Ink** (#5d5a51): text on neutral tags, darker than Driftwood because an 11px tag can be the sole carrier of a state ("excluded", "lands last").
- **Hairline** (#e6e2d9): decorative dividers and card borders. 1.29:1, never the sole carrier of anything.
- **Hairline Strong** (#d8d3c7): secondary-button and input borders, the user-row divider, tab-bar top edge, the board's totals rule. **Hairline Hover** (#c7c1b2) on input hover.
- **Row Hover** (#fbfaf7), **Track** (#f4f2ec), **Average Line** (#a9a598): table-row hover, empty burden and band tracks, the dashed average line.
- **Skeleton** (#efece4 to #f6f4ef): the two stops of the loading sheen.

### Burden ramp and member pastels
- **Burden ramp** (travel #2f4a27, lodging #6f8a52, shared #c9dcc0): stacked burden bar segments, dark to pale, heaviest cost darkest. Adjacent segments sit near 2.5:1 by design; every segment also has a legend label and every bar its figure.
- **Member pastels** (#cfe3d4, #dcd3ee, #f6d3cb, #fae6c0, #cfe0f2, #f3d7e6): one per member, assigned by `colorIndex` and used for that person everywhere (avatar, row marker). Unchanged in dark mode; initials stay Ink.

### Dark theme (app only)
Warm charcoal, not fintech black. It follows `prefers-color-scheme: dark` and is scoped to the `.q-app` wrapper on signed-in screens (trip shell, trips list, new trip, trips loading). It redefines every token in the `dark-*` frontmatter keys plus each supporting tone (lines, fields, washes, track, skeleton, shadows). The green lifts to #8fbd7c so it reads as text; buttons on it switch to dark ink. The burden ramp inverts to bright-to-dim (#cfe8c1, #729a62, #3b5434) so travel still reads as the heaviest cost. `--brand-ink` is set to the lifted green here, so the mark follows. The user approved this theme from real renders: `.impeccable/mocks/dark-overview.png`, `dark-balance.png`, `dark-overview-phone.png`.

### Named Rules
**The One Green Rule.** Forest green is the only brand hue. Never introduce a second accent; a new state gets amber, brick or a neutral, never a new colour.

**The Never Colour Alone Rule.** No state is encoded in colour alone. Every warning carries an icon and text, every pledge state a count, every burden bar its figure, every row marker a word.

**The Amber Means The Engine Rule.** Amber appears only when the overlap engine, extraction or a deadline has flagged something. It is never decoration.

**The Pastels Are People Rule.** The six pastels identify members and nothing else. Never use one for a category, a chart series or a surface.

**The Named Tone Rule.** Components read colours only from tokens. A new tint, line or field becomes a named token in `:root` with a dark counterpart in the `.q-app` block, so the dark theme stays complete in one place.

**The Light Front Door Rule.** Signed-out surfaces (landing, sign-in, invite, 404) stay in the light world regardless of OS preference. Dark mode is for people already inside a trip.

## Typography

**Display Font:** Inter (via `next/font` as `--font-inter`, with Inter var, system UI fallbacks)
**Body Font:** Inter
**Label/Mono Font:** Inter with tabular numerals; no mono face.

**Character:** One friendly geometric sans at every size. Hierarchy comes from size, weight and tight negative tracking on large text, never from a second family.

### Hierarchy
- **Display** (650, 56px, 1.04, -0.035em; 40px at 640px and below): landing hero headline only. Balanced wrap.
- **Section Title** (600, 32px, 1.15, -0.025em; 26px on phone): landing section headings and the closing call.
- **Lead** (400, 18px, 1.55, Driftwood; 16px on phone): the paragraph under a display or section title, held to about 46 to 64ch.
- **Headline** (600, 30px, 1.15, -0.02em; 24px at 480px and below): app page titles. The ceiling of the app scale.
- **Stat Figure** (700, 30px, 1.1, -0.02em, tabular; 26px on phone): the four overview stats.
- **Title** (600, 16px): card titles, including the arrivals board heading. Error-state titles step up to 20px.
- **Body** (400, 14px, 1.5): everything else. Buttons are body size at 600.
- **Caption** (400, 13px, Driftwood): secondary lines, hints, metadata, timestamps.
- **Label** (600, 11px, 0.06em, uppercase, Driftwood): table column headers and stat labels only. These name the data in the column or card beneath them.
- **Wordmark** (700, 16/19/21px, -0.02em): "Quorum" beside the mark, three sizes (sm footer, md signed-out headers, lg sidebar).
- **Supporting steps** (the full ramp is `typography.scale` in the frontmatter): 9px and 10px only inside avatars and the phone tab bar (initials, tab labels, badges); 12px micro text (sidebar counts, tags, chart captions, error references, board column labels on phone); 15px the landing's primary call-to-action label; 20px error and empty-state titles; 22px the sign-in and invite titles; 24px the board's spread figure and the phone page title; 26px the phone stat figure and the invite page title; 40px the phone display. Nothing else is a size.

### Named Rules
**The Tabular Rule.** Every money and time value carries tabular figures (`.tabular`, or built into the stat figure). Columns of figures align down the page; this is what makes the burden comparison readable.

**The Two Tiers Rule.** The display, section-title and lead styles exist only on signed-out pages. The app's scale is unchanged and stops at the 30px page title.

## Layout

**App shell.** A 240px sticky sidebar (Oat Rail) beside a main column: a sticky top bar (Linen Ground, hairline bottom, 14px by 32px padding) above content capped at 1280px with 32px padding. Spacing follows an 8px-based scale (8, 12, 16, 24, 32, 48); card internals run 20px, 24px from 640px. Stat cards sit 1-up, 2-up from 640px, 4-up from 1280px. Side panels are 380px, slide in from the right, and become fixed overlays below 1100px.

**Phone (900px and below) is a primary scene.** The sidebar is replaced by a fixed bottom tab bar (safe-area aware), and its jobs move into the top bar: the breadcrumb's trip name becomes a trip switcher with an up-down chevron, and an icon-only invite button appears beside settings. Content padding drops to 20px by 16px (16px by 14px at 480px) with 96px bottom clearance for the tab bar. Tables become stacked cards, one per row, figure right-aligned. The presence timeline scrolls horizontally with the member column pinned, at a minimum of 300px (540px from 640px); it is never truncated. The activities strip stacks pin labels into up to three rows, keeps edge labels inside the strip, and drops a day label that would crowd the next one (a partial first day) rather than letting two print over each other.

**Marketing.** A 1200px container with 16px gutters (32px from 640px). The hero is a 5/12 to 7/12 grid from 1024px, stacked below. Sections are separated by 96px (128px from 640px), not by rules or bands. Each section opens with a 640px-wide title and lead, then a real component.

**Heights** use `dvh` with a `vh` fallback wherever something spans the viewport (shell, sidebar, panel, modal), so iOS toolbars never hide a submit button.

## Elevation & Depth

Flat with tonal layering. Depth comes from ground versus card (Linen to white, or charcoal to lifted charcoal) and the hairline border; shadows are a whisper on cards and only grow for things that genuinely float.

### Shadow Vocabulary
- **Card** (`box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04)`; dark `rgba(0, 0, 0, 0.3)`): cards and the active nav item.
- **Panel** (`box-shadow: -8px 0 24px rgba(38, 36, 31, 0.06)`; dark 0.35 black): the right side panel.
- **Modal** (`box-shadow: 0 24px 64px rgba(38, 36, 31, 0.18)`; dark 0.5 black): modals over a 42% Ink scrim.
- **Avatar ring** (`box-shadow: 0 0 0 2px var(--surface)`): separates overlapped avatars in a stack.

### Named Rules
**The Hairline First Rule.** A surface is separated by its border and ground first. Shadow strength scales only with how far a thing floats: card, then panel, then modal. Nothing else casts a shadow.

## Shapes

Soft, consistent corners. Cards, buttons, banners, nav items and system cards share 8px; inputs, segmented buttons and tab-bar items 6px; the burden track 4px; modals and chat bubbles 12px, with the bubble's top-left tightened to 4px as its tail. Pills, tags, avatars, timeline bars, range thumbs and the board's window band are fully round (999px). Focus rings are a 2px Forest Green outline at 2px offset with a 4px radius.

The brand mark is the system's one drawn form: three rings of radius 8.3 on a 32-unit square, stroke 2.2, with only the region all three share filled. Rings and fill take one ink: Forest Green on light grounds, the lifted green on dark. Warning and danger banners add a 4px left rule in their state colour; info banners do not.

## Components

### Buttons
Quiet and solid; a filled green button is the one loud thing on a screen.
- **Shape:** gently rounded (8px), 10px by 16px, 14px at 600, never wrapping.
- **Primary:** Forest Green fill, On Primary text; Deep Forest on hover. The landing's hero call enlarges to 12px by 20px at 15px.
- **Secondary:** Card White with a Hairline Strong border; Oat Rail on hover.
- **Quiet:** text-only in Driftwood; Ink and a 4.5% tint on hover. Icon-only quiet buttons (settings, invite) take 8px padding and an sr-only label.
- **Danger:** Card White, Brick text, Hairline Strong border; Brick Wash and Brick Line on hover.
- **Transitions:** background, border and colour at 150ms ease-out.

### Chips
- **Filter pill:** fully round, white with a Hairline border, 13px at 500; active (`aria-pressed`) is Sage Wash, Sage Line border, green 600 text, with its count turning green too.
- **Segmented control:** a 3px-padded white tray of 6px buttons; the active one (pressed or selected) is Sage Wash with green text. Used for view switches and the landing's flight toggle.
- **Tags:** 11px at 600, fully round. Parsed (Sage Wash, green), neutral (Oat Rail, Tag Ink), warning (Amber Wash, Engine Amber, Amber Line border).

### Cards / Containers
- **Corner Style:** 8px.
- **Background:** Card White on Linen Ground.
- **Shadow Strategy:** Card shadow (see Elevation).
- **Border:** 1px Hairline.
- **Internal Padding:** 20px, 24px from 640px. Lists inside cards divide with Hairline rules.
- **Placeholder:** an empty slot is a transparent card with a dashed Hairline Strong border.

### Stat cards (Overview)
Four cards that share one anatomy so their rows line up across the grid.
- **Anatomy:** a flex column: the 11px uppercase stat label with a 22px Driftwood line icon at its right, the stat figure, a caption, any of the viewer's own standing ("you are booked", "your pledge of N is met", "yours needs N more"), then a footer pinned to the bottom with `margin-top: auto`.
- **Footer:** a Hairline divider with 16px above and below it, then a full-width text action, 13px at 500 in Forest Green (Deep Forest on hover), with a trailing 15px arrow that nudges 2px right on hover. The viewer's own status sits above the divider, never in the footer.
- **Actions:** each footer names where it goes, not "View more": Everyone here to "Who arrives when" (Journeys), Cost spread to "What each person carries" (Balance), Decide by to "Deadline settings" (Settings). Quorum's footer is a button, not a link, that opens the pledge dialog and reads "I'm in, if…", "Change pledge" or "Update commitment" by the viewer's state.
- **Pending:** a figure that is not known yet is a muted em dash with a sentence under it, never a greyed-out number.

**The Shared Footer Rule.** Every card in a stat row ends in the same pinned footer, divider and green arrow action, so the four dividers align whatever each card holds above them. A card added to the row takes the footer too.

### Inputs / Fields
- **Style:** Card White, Hairline Strong border, 6px radius, 10px by 12px, 14px text, green caret. Labels 13px at 600 above; hints 13px Driftwood below.
- **Focus:** the global 2px Forest Green outline.
- **Warning (low-confidence extraction):** Amber Field Edge border on Amber Field, plus a confidence note with an icon.
- **Error:** Brick Line border on Brick Field, plus a 13px Brick message led by an icon.
- **Range (rebalance dial):** 6px Hairline track, 26px white thumb with a 3px green ring that scales to 1.08 on hover. Three labelled stops, Split evenly to Equal burden; the position is announced in `aria-valuetext` as the stop's words plus the spread it achieves. The Split evenly end is the group's current split exactly (the stored weights, unchanged), so the dial only ever shows a departure from what the group already agreed. Every figure beside it is `previewRebalance` output; nothing is written until Apply.

### Navigation
- **Sidebar:** Wordmark (lg) at the top, trip switcher card, nav items 14px at 500 with 12px icon gaps. Hover is a 4.5% tint; current page is a white card with a Hairline border, the card shadow, and green 600 text. Counts sit right-aligned at 12px Driftwood, tabular, with an sr-only "items" suffix. The foot holds the invite link (green, underlined on hover) and the user row above a Hairline Strong rule.
- **Top bar:** breadcrumb (trip name in Driftwood, slash in Hairline Strong, current page at 600), settings, sign out, the viewer's avatar.
- **Phone tab bar:** Oat Rail, 10px labels at 600 under icons; the current tab is Sage Wash with green text; a 16px fully round Forest Green badge with On Primary figures sits at the icon's corner.
- **Count semantics (sidebar and tab bar):** one number per section, from `getNavCounts`: Journeys counts members with at least one leg entered, Activities those not cancelled, Expenses every logged expense. A zero shows no badge. Chat deliberately has none: without read state a raw message total says nothing. A new section earns a count only when the number answers a question on its own.
- **Signed-out header:** 64px tall, Wordmark (md) left, quiet Sign in and primary Start a trip right.

### Banners and system cards
- **Warning banner:** Amber Wash, Amber Line border, 4px Engine Amber left rule, icon plus text, 16px by 20px.
- **Danger banner:** the same form in Brick.
- **Info banner and system card:** Sage Wash with a Sage Line border, no left rule. System cards are what the engine posts into chat.

### Loading and error states
- **Skeleton:** 6px-rounded blocks with a slow 1.6s sheen between the two skeleton tones; the block stays fully visible while the sheen moves. One neutral layout serves every trip tab (title, four stat cards, a list card), so a tap answers instantly inside the shell.
- **Error state:** a centred card, at most 480px: a 44px Amber Wash circle with a line icon, a 20px title, a caption that says nothing the user entered was lost, then Try again (primary) and a way home (secondary). The error digest shows at 12px for support. Used by every error boundary.

### Presence timeline (signature)
Day-column grid, one row per member with their avatar pinned left. Each person is a solid 16px green bar; the overlap window is a Sage Wash band edged in Sage Line across every row, labelled with its duration. Appears on Overview, Journeys and the landing; Activities shows it as a slim strip with pins.

### Stacked burden bar (signature)
A 22px track with three contiguous segments (travel, lodging, shared), a right-aligned total, and a dashed Average Line across all rows. The comparison the product exists to make.

### Arrivals board (signature, landing)
A card titled with the example trip: one segmented toggle (Maya's flight home) above rows ranked by landing time (avatar, name, origin and carrier, lands, leaves, what it cost), word tags for "lands last" and "leaves first", and a Linen totals strip under a Hairline Strong rule. The strip carries the window as geometry (a green band on a track over the trip's days), the "Everyone here" window chip (solid green, On Primary text, 6px radius) over the window range, the cost spread as a 24px bold figure, and a warning line with an icon when the toggle cuts the window. Times never break inside themselves: each endpoint of the range stays whole and the line may break only at the arrow, and the gating caption joins day and time with a non-breaking space. On phone the totals move above the rows so both answers are in the first screen.

The toggle's reach is the whole page, not the board. The landing wraps in one variant context; both versions of every dependent section (the cost lenses and the presence-timeline window section) are rendered on the server by the real solvers and the toggle only chooses which is mounted, so no solver runs in the browser. The window section names the version it shows ("Showing Maya on the … flight home", linking back to the board) and carries the shrink warning only for the rebooked version. With JavaScript off the page shows the rebooked trip throughout. A new landing section that depends on the example trip follows the toggle the same way.

### Parsed-field row (signature)
Label, value in an input, pencil affordance, and the warning field treatment plus a confidence note when extraction was unsure. Extraction never saves silently.

### Brand mark
`markSvg` in `src/components/BrandMark.tsx` is the single source: the sidebar and signed-out Wordmarks, the favicon (on a white 7px-rounded tile so it survives dark tab strips), the Apple icon and the link-preview card all embed the same drawing. Rasters are generated in code with `next/og`; no image files ship.

### Motion
Restrained. 150ms ease-out on hover and state change; 200ms on panel, modal and scrim entry. Timeline bars and burden tracks grow once on load (scaleX, 520 to 560ms, `cubic-bezier(0.22, 1, 0.36, 1)`). On the landing only: board rows settle once on load (460ms, staggered 50ms), a value the toggle changed flips in place (380ms), and the window band is re-cut with a clip-path transition (520ms, `cubic-bezier(0.16, 1, 0.3, 1)`). `prefers-reduced-motion` collapses every animation and transition and removes the transforms.

**The Demonstration Motion Rule.** Marketing motion is allowed only where it shows a computation happening. It starts from an already-legible state, runs once, and never loops.

**The One Drawing Rule.** Every appearance of the brand renders `markSvg`. Never redraw the mark, put it in a square badge, or ship a raster that is not generated from it.

**The Utilities Win Rule.** Base rules live in `@layer base` and every `q-*` class in `@layer components`, so a Tailwind utility on a `q-*` element always wins. New component classes go inside the layer, never unlayered.

## Do's and Don'ts

### Do:
- **Do** read every colour from a token; add a missing tone to `:root` and to the `.q-app` dark block together.
- **Do** put tabular figures on every money and time value.
- **Do** pair every state colour with an icon and words, every pledge state with a count, and every bar with its figure.
- **Do** keep Forest Green for action, current place and the overlap window.
- **Do** use member pastels only to identify a person, the same pastel for that person on every screen.
- **Do** design the 390px phone layout as a primary scene: tab bar, stacked cards, horizontally scrolling timeline with the member column pinned.
- **Do** feed every landing figure from the real solvers via `src/lib/example-trip.ts`.
- **Do** render the brand from `markSvg`, with the lifted green on dark grounds.
- **Do** use `dvh` with a `vh` fallback for anything that spans the viewport height.

### Don't:
- **Don't** introduce a second accent hue, an indigo SaaS palette, or a black fintech panel; dark mode is warm charcoal.
- **Don't** apply the dark theme outside `.q-app`; signed-out pages stay light.
- **Don't** use the display, section-title or lead styles inside the app.
- **Don't** use amber for anything the engine did not flag.
- **Don't** use a pastel as a chart series, category colour or surface.
- **Don't** add uppercase labels above headings; the 11px uppercase label names data in a table column or stat card and nothing else.
- **Don't** put an illustration, screenshot or hand-typed figure where the product can compute the real thing.
- **Don't** put unlayered CSS in `globals.css`; it silently beats every Tailwind utility.
- **Don't** loop or autoplay marketing motion, or animate width where a transform or clip-path will do.

## Provenance

- **Landing structure:** the user chose the arrivals board.
- **Dark theme:** the user approved the app-only dark theme as built, from real Playwright renders of the running app, each sidecar marked `approved: true`: `.impeccable/mocks/dark-overview.png`, `dark-balance.png`, `dark-overview-phone.png`.
- **Brand mark:** the user chose F, "Overlap rings" (`.impeccable/mocks/brand/mark-F.png.json`), an authored SVG, after rejecting a first round of glyph-in-square marks.
- **Build path:** code-led. The available OpenAI key has no image models, so no generated rasters ship; the favicon, Apple icon and link-preview card are drawn by `next/og` from `markSvg` and the example trip.

## Known Gaps

Shipped state, recorded so nobody mistakes it for intent.

- The search field and notification bell from the original comps were never built. The `.q-search` class exists in CSS but nothing uses it.
- The orphaned `.q-wordmark-badge` class (a glyph in a green square, the rejected mark style) is still in `globals.css` but unused. It is not part of the system.
- The link-preview card hard-codes the palette's hex values because `next/og` cannot read CSS custom properties. Keep them in step with the tokens by hand.
