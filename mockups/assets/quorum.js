/* ============================================================================
   Quorum — shared demo data, icons, and app-shell renderers.

   PORTING NOTE
   Each render* function below corresponds to one React component in the
   eventual Next.js App Router build:

     QUORUM.icon()          -> components/Icon.tsx            (lucide-react)
     renderSidebar()        -> components/Sidebar.tsx         (app/(trip)/layout.tsx)
     renderTopBar()         -> components/TopBar.tsx
     renderTabBar()         -> components/MobileTabBar.tsx
     renderAvatar()         -> components/Avatar.tsx
     QUORUM.members         -> server data from Supabase `memberships` join
     QUORUM.burden          -> computed by lib/burden.ts        (STUB)
     QUORUM.overlap         -> computed by lib/overlap.ts       (STUB)
     QUORUM.transfers       -> computed by lib/settle.ts        (STUB)
     QUORUM.rebalance       -> computed by lib/rebalance.ts     (STUB)

   The three STUB blocks are the "real logic" pieces from the design doc.
   Every consumer reads them through these shapes, so a real solver drops in
   by replacing the object literal with a function call of the same shape.
   ========================================================================== */

const QUORUM = (function () {
    "use strict";

    /* --- Trip ------------------------------------------------------------ */

    const trip = {
        name: "Kumoricon · Portland",
        dateRange: "24–27 Oct",
        memberCount: 6,
        organizer: "Sam",
        decideBy: "12 Sep",
        daysLeft: 9
    };

    /* --- Roster ----------------------------------------------------------- */
    /* Fixed demo roster from the comps. `tone` is the member's assigned pastel
       and is used consistently on every screen: avatar, bar, row marker. */

    const members = [
        { id: "sam",  name: "Sam Ortiz",  first: "Sam",  initials: "SO", city: "Portland",  tone: "var(--member-1)", role: "Organizer" },
        { id: "maya", name: "Maya Chen",  first: "Maya", initials: "MC", city: "Toronto",   tone: "var(--member-2)", role: "Member" },
        { id: "alex", name: "Alex Lee",   first: "Alex", initials: "AL", city: "Vancouver", tone: "var(--member-5)", role: "Member" },
        { id: "jae",  name: "Jae Park",   first: "Jae",  initials: "JP", city: "Seoul",     tone: "var(--member-3)", role: "Member" },
        { id: "liz",  name: "Liz Barnes", first: "Liz",  initials: "LB", city: "Chicago",   tone: "var(--member-4)", role: "Member" },
        { id: "noah", name: "Noah Wells", first: "Noah", initials: "NW", city: "Austin",    tone: "#cfe9e3", role: "Member" }
    ];

    const byId = Object.fromEntries(members.map((m) => [m.id, m]));

    /* --- STUB: lib/burden.ts --------------------------------------------- */
    /* Real shape: travel + lodging + weighted share of shared expenses.
       burden.rows is already sorted high → low; spread is max − min. */

    const burden = {
        rows: [
            { id: "maya", travel: 612, lodging: 207, shared: 110, total: 929 },
            { id: "sam",  travel: 0,   lodging: 207, shared: 605, total: 812 },
            { id: "alex", travel: 284, lodging: 207, shared: 220, total: 711 },
            { id: "jae",  travel: 340, lodging: 207, shared: 101, total: 648 },
            { id: "liz",  travel: 240, lodging: 207, shared: 121, total: 568 },
            { id: "noah", travel: 48,  lodging: 207, shared: 252, total: 507 }
        ],
        total: 4912,
        average: 696,
        spread: 422,
        highest: "maya",
        lowest: "noah"
    };

    /* --- STUB: lib/overlap.ts -------------------------------------------- */
    /* Real shape: maximal window where all members are simultaneously present,
       expressed as fractions of the rendered day axis so the markup is
       resolution-independent. `present` is [startPct, endPct] per member. */

    const overlap = {
        days: ["Thu 24", "Fri 25", "Sat 26", "Sun 27"],
        windowLabel: "Everyone here · 41h",
        windowHours: 41,
        windowText: "Fri 2:00pm — Sun 11:00am",
        bandStartPct: 37.5,
        bandEndPct: 65.5,
        lastArrival: "Maya arrives last, Thu 11:40pm",
        firstDeparture: "Noah leaves first, Sun 11:00am",
        present: {
            sam:  [18.5, 90.0],
            maya: [37.5, 82.0],
            alex: [12.0, 87.0],
            jae:  [8.5, 84.0],
            liz:  [18.0, 86.0],
            noah: [15.0, 65.5]
        },
        // Shrink warning produced by the solver when a segment changes.
        warning: {
            headline: "Maya's new return flight cuts the full-group window from 41h to 19h",
            meta: "Changed 2 hours ago by Maya"
        }
    };

    /* --- STUB: lib/settle.ts (debt simplification) ------------------------ */

    const transfers = {
        count: 3,
        simplifiedFrom: 9,
        list: [
            { from: "maya", to: "sam",  amount: 233 },
            { from: "jae",  to: "sam",  amount: 101 },
            { from: "liz",  to: "noah", amount: 88 }
        ]
    };

    /* --- STUB: lib/rebalance.ts ------------------------------------------ */
    /* Keyed by slider position 0..2. A real solver returns the same shape for
       any continuous target. */

    const rebalance = {
        steps: [
            {
                label: "Split evenly",
                spread: 422,
                note: "Shared costs divided equally, regardless of travel cost",
                deltas: []
            },
            {
                label: "Partly adjusted",
                spread: 180,
                note: "Shifts shared-expense weights toward people who spent less getting here",
                deltas: [
                    { id: "maya", text: "Maya pays $94 less" },
                    { id: "noah", text: "Noah pays $88 more" }
                ]
            },
            {
                label: "Equal burden",
                spread: 0,
                note: "Everyone's all-in cost lands on the $696 average",
                deltas: [
                    { id: "maya", text: "Maya pays $233 less" },
                    { id: "noah", text: "Noah pays $189 more" }
                ]
            }
        ]
    };

    /* --- Quorum / pledges ------------------------------------------------- */

    const quorum = { pledged: 5, threshold: 4, met: true };

    /* --- Activities ------------------------------------------------------- */

    const activities = [
        {
            id: "dinner", title: "Group dinner", icon: "utensils", status: "confirmed",
            when: "Sat 26 Oct · 7:00–9:00pm", place: "Shigezo Izakaya", cost: "~$35 per person",
            going: ["sam", "maya", "alex", "liz"], undecided: 0, youreIn: false, inWindow: true
        },
        {
            id: "alley", title: "Artist alley", icon: "star", status: "confirmed",
            when: "Sat 26 Oct · 12:00–2:00pm", place: "Oregon Convention Center", cost: "Free",
            going: ["sam", "maya", "alex"], undecided: 2, youreIn: true, inWindow: true
        },
        {
            id: "karaoke", title: "Karaoke", icon: "mic", status: "proposed",
            when: "Sat 26 Oct · 9:00–11:00pm", place: "Ambient Karaoke", cost: "~$15 per person",
            going: ["sam", "jae", "liz"], undecided: 0, youreIn: false, inWindow: true,
            proposedBy: "Liz"
        },
        {
            id: "hike", title: "Morning hike", icon: "mountain", status: "proposed",
            when: "Fri 25 Oct · 8:00–10:00am", place: "Forest Park", cost: "Free",
            going: ["sam", "noah"], undecided: 0, youreIn: true, inWindow: false
        }
    ];

    /* --- Journeys --------------------------------------------------------- */

    const journeys = [
        { id: "maya", from: "YYZ", to: "PDX", arrives: "Thu 24 Oct, 11:40pm", departs: "Sun 27 Oct, 6:15pm", tz: "PDT", carrier: "Air Canada",       code: "AC1234", cost: 612 },
        { id: "alex", from: "YVR", to: "PDX", arrives: "Thu 24 Oct, 9:05pm",  departs: "Sun 27 Oct, 3:20pm", tz: "PDT", carrier: "Alaska Airlines",   code: "AS456",  cost: 284 },
        { id: "jae",  from: "ICN", to: "PDX", arrives: "Thu 24 Oct, 6:50pm",  departs: "Sun 27 Oct, 1:10pm", tz: "PDT", carrier: "Korean Air",        code: "KE093",  cost: 980, parsed: true },
        { id: "liz",  from: "ORD", to: "PDX", arrives: "Thu 24 Oct, 8:10pm",  departs: "Sun 27 Oct, 2:45pm", tz: "PDT", carrier: "American Airlines", code: "AA789",  cost: null },
        { id: "sam",  from: "PDX", to: "PDX", arrives: "Thu 24 Oct, 12:00pm", departs: "Sun 27 Oct, 12:00pm", tz: "PDT", carrier: "Local",            code: "N/A",    cost: 0 },
        { id: "noah", from: "AUS", to: "PDX", arrives: "Thu 24 Oct, 10:25pm", departs: "Sun 27 Oct, 4:55pm", tz: "PDT", carrier: "United Airlines",   code: "UA246",  cost: 473 }
    ];

    /* --- Expenses --------------------------------------------------------- */

    const expenses = [
        { id: "airbnb",  title: "Airbnb — 3 nights", category: "Lodging",   icon: "bed",      payer: "alex", date: "24 Oct", split: ["sam","maya","alex","jae","liz","noah"], amount: 1240.00 },
        { id: "dinner",  title: "Group dinner",      category: "Food",      icon: "utensils", payer: "sam",  date: "26 Oct", split: ["sam","maya","alex","jae"],               amount: 318.40, excluded: ["liz","noah"] },
        { id: "badges",  title: "Con badges ×6",     category: "Tickets",   icon: "tag",      payer: "maya", date: "25 Oct", split: ["sam","maya","alex","jae","liz","noah"], amount: 390.00 },
        { id: "parking", title: "Airport parking",   category: "Transport", icon: "car",      payer: "noah", date: "24 Oct", split: ["sam","maya","alex","jae"],               amount: 48.00 },
        { id: "karaoke", title: "Karaoke room",      category: "Food",      icon: "mic",      payer: "liz",  date: "26 Oct", split: ["sam","maya","alex","jae","liz","noah"], amount: 120.00 }
    ];

    const expenseTotals = { logged: 2386, count: 11 };

    /* --- Nav -------------------------------------------------------------- */

    const nav = [
        { id: "overview",   label: "Overview",   href: "overview.html",   icon: "home" },
        { id: "journeys",   label: "Journeys",   href: "journeys.html",   icon: "plane",    count: 6 },
        { id: "activities", label: "Activities", href: "activities.html", icon: "calendar", count: 4 },
        { id: "expenses",   label: "Expenses",   href: "expenses.html",   icon: "receipt" },
        { id: "balance",    label: "Balance",    href: "balance.html",    icon: "scale" },
        { id: "chat",       label: "Chat",       href: "chat.html",       icon: "message",  count: 12 }
    ];

    /* --- Icons ------------------------------------------------------------ */
    /* Inline 24px stroke icons (lucide geometry). In Next.js these become
       lucide-react imports; the call signature is the same. */

    const PATHS = {
        home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/>',
        plane: '<path d="M17.8 19.2 16 11l3.5-3.5a2.1 2.1 0 0 0-3-3L13 8 4.8 6.2a.7.7 0 0 0-.7 1.1L8 11l-2 2H4l-1 1 3 1 1 3 1-1v-2l2-2 3.7 3.9a.7.7 0 0 0 1.1-.7Z"/>',
        calendar: '<rect x="3" y="4.5" width="18" height="16" rx="2"/><path d="M3 9.5h18M8 3v3M16 3v3"/>',
        receipt: '<path d="M5 3h14v18l-2.5-1.5L14 21l-2-1.5L10 21l-2.5-1.5L5 21Z"/><path d="M9 8h6M9 12h6"/>',
        scale: '<path d="M12 3v18M7 21h10"/><path d="M5 7h14"/><path d="M5 7 2.5 13h5L5 7ZM19 7l-2.5 6h5L19 7Z"/>',
        message: '<path d="M21 12a8 8 0 0 1-8 8H7l-4 3 1-4.5A8 8 0 1 1 21 12Z"/>',
        search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
        bell: '<path d="M18 9a6 6 0 0 0-12 0c0 5-2 6-2 6h16s-2-1-2-6"/><path d="M10.5 20a2 2 0 0 0 3 0"/>',
        chevronDown: '<path d="m6 9 6 6 6-6"/>',
        chevronLeft: '<path d="m14 6-6 6 6 6"/>',
        chevronRight: '<path d="m10 6 6 6-6 6"/>',
        arrowRight: '<path d="M4 12h15M13 6l6 6-6 6"/>',
        alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4.5M12 17.2v.1"/>',
        alertCircle: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5V13M12 16.4v.1"/>',
        check: '<path d="m5 12.5 5 5L19 7"/>',
        checkCircle: '<circle cx="12" cy="12" r="9"/><path d="m8 12.3 2.7 2.7L16 9.6"/>',
        users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M17 5.2a3.5 3.5 0 0 1 0 6.6"/><path d="M18 14.5a6.5 6.5 0 0 1 3.5 5.5"/>',
        userCheck: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="m16.5 11.5 2 2 4-4"/>',
        userPlus: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M19 8v6M16 11h6"/>',
        tag: '<path d="M3 12.5V4a1 1 0 0 1 1-1h8.5L21 11.5 12.5 20 3 12.5Z"/><circle cx="8" cy="8" r="1.4"/>',
        calendarCheck: '<rect x="3" y="4.5" width="18" height="16" rx="2"/><path d="M3 9.5h18M8 3v3M16 3v3"/><path d="m9 14 2 2 4-4"/>',
        plus: '<path d="M12 5v14M5 12h14"/>',
        plusCircle: '<circle cx="12" cy="12" r="9"/><path d="M12 8.5v7M8.5 12h7"/>',
        upload: '<path d="M12 16V4M8 8l4-4 4 4"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>',
        clipboard: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1"/><path d="M9 11h6M9 15h4"/>',
        pencil: '<path d="M4 20h4L20 8a2.8 2.8 0 0 0-4-4L4 16v4Z"/>',
        trash: '<path d="M4 7h16M10 7V4h4v3"/><path d="M6 7v13a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V7"/>',
        dots: '<circle cx="5.5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18.5" cy="12" r="1.6"/>',
        close: '<path d="M6 6 18 18M18 6 6 18"/>',
        clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5.3l3.5 2"/>',
        pin: '<path d="M12 21v-6"/><path d="M8 3h8l-1 6 3 3H6l3-3-1-6Z"/>',
        mapPin: '<path d="M12 21s7-5.5 7-11a7 7 0 1 0-14 0c0 5.5 7 11 7 11Z"/><circle cx="12" cy="10" r="2.6"/>',
        dollar: '<circle cx="12" cy="12" r="9"/><path d="M14.5 9.2A2.6 2.6 0 0 0 12 7.8c-1.5 0-2.5.8-2.5 2s1 1.8 2.5 2.1 2.6.8 2.6 2-1.1 2.1-2.6 2.1a2.7 2.7 0 0 1-2.6-1.5"/><path d="M12 6.4v11.2"/>',
        utensils: '<path d="M4 3v7a2 2 0 0 0 4 0V3"/><path d="M6 10v11"/><path d="M17 3c-1.5 1.5-2 3-2 5.5V13h3.5V3Z"/><path d="M17 13v8"/>',
        bed: '<path d="M3 19V7"/><path d="M3 12h18v7"/><path d="M21 19v-4"/><circle cx="7.5" cy="9.5" r="1.8"/><path d="M11 12V9.5h10"/>',
        car: '<path d="M4 16v3M20 16v3"/><path d="M3 16h18v-3.5l-1.6-4A2 2 0 0 0 17.5 7h-11a2 2 0 0 0-1.9 1.5L3 12.5V16Z"/><circle cx="7.5" cy="16" r="0"/><path d="M4.5 12.5h15"/>',
        mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0"/><path d="M12 18v3"/>',
        star: '<path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1.1 5.9L12 17l-5.3 2.7 1.1-5.9L3.5 9.7l5.9-.8L12 3.5Z"/>',
        mountain: '<path d="m3 19 6.5-11L14 15l2-3 5 7H3Z"/>',
        sparkles: '<path d="m12 3 1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6L12 3Z"/><path d="M18.5 15.5 19.2 17l1.5.7-1.5.7-.7 1.5-.7-1.5-1.5-.7 1.5-.7.7-1.5Z"/>',
        paperclip: '<path d="M20 11.5 12 19.5a4.5 4.5 0 0 1-6.4-6.4l8.3-8.3a3 3 0 0 1 4.3 4.3l-8.3 8.3a1.5 1.5 0 0 1-2.2-2.2l7.6-7.6"/>',
        at: '<circle cx="12" cy="12" r="3.6"/><path d="M15.6 12v1.4a2.6 2.6 0 0 0 5.2 0V12a8.8 8.8 0 1 0-3.5 7"/>',
        send: '<path d="M21 3 3 10.5l7 3 3 7L21 3Z"/>',
        list: '<path d="M4 7h16M4 12h16M4 17h16"/>',
        gantt: '<path d="M3 12h4.5"/><circle cx="10" cy="12" r="2.6"/><path d="M12.6 12H21"/>',
        board: '<rect x="3" y="4" width="7" height="16" rx="1.5"/><rect x="14" y="4" width="7" height="10" rx="1.5"/>',
        ticket: '<path d="M4 8V6a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v2a2.5 2.5 0 0 0 0 8v2a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-2a2.5 2.5 0 0 0 0-8Z"/><path d="M12 7v10"/>',
        minus: '<path d="M6 12h12"/>'
    };

    function icon(name, size, cls) {
        const d = PATHS[name] || "";
        const s = size || 20;
        return (
            '<svg viewBox="0 0 24 24" width="' + s + '" height="' + s + '" fill="none" ' +
            'stroke="currentColor" stroke-width="1.75" stroke-linecap="round" ' +
            'stroke-linejoin="round" aria-hidden="true" focusable="false" ' +
            'class="' + (cls || "") + '" style="flex:none">' + d + "</svg>"
        );
    }

    /* --- Small view helpers ---------------------------------------------- */

    function avatar(id, size, extraClass) {
        const m = byId[id];
        const cls = "q-avatar q-avatar-" + (size || "sm") + " " + (extraClass || "");
        return (
            '<span class="' + cls.trim() + '" style="background:' + m.tone + '" ' +
            'aria-hidden="true">' + m.initials + "</span>"
        );
    }

    function avatarStack(ids, size) {
        return (
            '<span class="q-avatar-stack">' +
            ids.map((id) => avatar(id, size || "xs")).join("") +
            "</span>"
        );
    }

    function money(n, opts) {
        const o = opts || {};
        const v = Math.abs(n).toLocaleString("en-US", {
            minimumFractionDigits: o.cents ? 2 : 0,
            maximumFractionDigits: o.cents ? 2 : 0
        });
        return (n < 0 ? "−$" : "$") + v;
    }

    /* --- Shell renderers -------------------------------------------------- */

    function renderSidebar(active) {
        const items = nav.map((n) => {
            const isActive = n.id === active;
            return (
                '<a href="' + n.href + '" class="q-nav-item"' +
                (isActive ? ' aria-current="page"' : "") + ">" +
                icon(n.icon, 20) +
                '<span class="q-nav-label">' + n.label + "</span>" +
                (n.count
                    ? '<span class="q-nav-count tabular">' + n.count +
                      '<span class="q-sr-only"> items</span></span>'
                    : "") +
                "</a>"
            );
        }).join("");

        return (
            '<aside class="q-sidebar" aria-label="Trip navigation">' +
                '<div class="q-wordmark">' +
                    '<span class="q-wordmark-badge" aria-hidden="true">Q</span>' +
                    '<span class="q-wordmark-text">Quorum</span>' +
                "</div>" +

                '<button type="button" class="q-trip-switcher">' +
                    "<span>" + trip.name + "</span>" +
                    icon("chevronDown", 18, "text-[var(--text-muted)]") +
                    '<span class="q-sr-only">Switch trip</span>' +
                "</button>" +

                '<nav class="q-nav">' + items + "</nav>" +

                '<div class="q-sidebar-foot">' +
                    '<div class="flex flex-wrap gap-1.5" role="list" aria-label="Trip members">' +
                        members.map((m) =>
                            '<span role="listitem" class="q-avatar q-avatar-md" ' +
                            'style="background:' + m.tone + '" title="' + m.name + '">' +
                            '<span aria-hidden="true">' + m.initials + "</span>" +
                            '<span class="q-sr-only">' + m.name + "</span></span>"
                        ).join("") +
                    "</div>" +

                    '<a href="#" class="q-invite">' + icon("userPlus", 20) + "<span>Invite people</span></a>" +

                    '<button type="button" class="q-user-row">' +
                        avatar("sam", "lg") +
                        '<span class="min-w-0 flex-1">' +
                            '<span class="block text-[14px] font-semibold leading-tight">Sam Ortiz</span>' +
                            '<span class="block text-[13px] text-[var(--text-muted)] leading-tight">Organizer</span>' +
                        "</span>" +
                        icon("chevronDown", 18, "text-[var(--text-muted)]") +
                        '<span class="q-sr-only">Account menu</span>' +
                    "</button>" +
                "</div>" +
            "</aside>"
        );
    }

    function renderTopBar(pageLabel) {
        return (
            '<header class="q-topbar">' +
                '<nav aria-label="Breadcrumb" class="min-w-0 flex-1">' +
                    '<ol class="flex items-center gap-2 text-[14px] min-w-0">' +
                        '<li class="truncate text-[var(--text-muted)]">' +
                            '<a href="overview.html" class="hover:text-[var(--text)] hover:underline">' +
                            trip.name + "</a></li>" +
                        '<li aria-hidden="true" class="text-[var(--border-strong)]">/</li>' +
                        '<li class="font-semibold" aria-current="page">' + pageLabel + "</li>" +
                    "</ol>" +
                "</nav>" +

                '<div class="q-search w-[320px] max-w-[38vw] hidden sm:flex">' +
                    icon("search", 18) +
                    '<label class="q-sr-only" for="q-search-input">Search this trip</label>' +
                    '<input id="q-search-input" type="search" placeholder="Search" />' +
                "</div>" +

                '<button type="button" class="relative p-2 rounded-lg hover:bg-[rgba(38,36,31,0.045)] transition-colors">' +
                    icon("bell", 20) +
                    '<span class="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[var(--primary)]" aria-hidden="true"></span>' +
                    '<span class="q-sr-only">Notifications, 1 unread</span>' +
                "</button>" +

                '<button type="button" aria-label="Sam Ortiz, account menu">' + avatar("sam", "lg") + "</button>" +
            "</header>"
        );
    }

    function renderTabBar(active) {
        const items = nav.map((n) => {
            const isActive = n.id === active;
            return (
                '<a href="' + n.href + '" class="q-tabbar-item"' +
                (isActive ? ' aria-current="page"' : "") + ">" +
                icon(n.icon, 21) +
                "<span>" + n.label + "</span>" +
                (n.count
                    ? '<span class="q-tabbar-badge tabular" aria-hidden="true">' + n.count + "</span>"
                    : "") +
                "</a>"
            );
        }).join("");

        return '<nav class="q-tabbar" aria-label="Trip sections">' + items + "</nav>";
    }

    /* Mount the shell into any page that declares the standard slots. */
    function mountShell(active, pageLabel) {
        const sb = document.querySelector("[data-slot='sidebar']");
        const tb = document.querySelector("[data-slot='topbar']");
        const bb = document.querySelector("[data-slot='tabbar']");
        if (sb) sb.outerHTML = renderSidebar(active);
        if (tb) tb.outerHTML = renderTopBar(pageLabel);
        if (bb) bb.outerHTML = renderTabBar(active);
    }

    return {
        trip, members, byId, burden, overlap, transfers, rebalance, quorum,
        activities, journeys, expenses, expenseTotals, nav,
        icon, avatar, avatarStack, money,
        renderSidebar, renderTopBar, renderTabBar, mountShell
    };
})();
