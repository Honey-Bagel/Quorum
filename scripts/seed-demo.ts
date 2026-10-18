/**
 * Demo trip seed — a test account and a fully populated example trip.
 *
 * Creates six confirmed email/password accounts under @demo.quorum.test and
 * one trip they all belong to, with journeys, lodging, expenses, pledges,
 * activities and chat. Used to click through the signed-in screens and to
 * capture real screenshots. Writes to the database in DATABASE_URL, so run it
 * only against a development project.
 *
 * Idempotent: every run deletes the previous demo users and their trip first.
 * Accounts are inserted straight into auth.users with a confirmed email, so no
 * confirmation mail is sent. The shared password comes from DEMO_PASSWORD.
 *
 *     npx tsx --env-file=.env.local scripts/seed-demo.ts
 *     npx tsx --env-file=.env.local scripts/seed-demo.ts --remove
 */

import { randomBytes, randomUUID } from "node:crypto";
import postgres from "postgres";

const DOMAIN = "demo.quorum.test";

interface DemoPerson {
    key: string;
    name: string;
    from: string;
    carrier: string;
    arrive: string;
    leave: string;
    travelCents: number;
    lodging: { kind: "shared" | "hotel"; costCents?: number; nights?: number };
    commitment: "interested" | "pledged" | "committed" | "out";
    pledge?: number;
}

/*
 * Portland is on PST (UTC-8) by mid-November, so every instant below is the
 * local time plus eight hours. Liz arrives last (Fri 1:00pm) and Maya now
 * leaves first (Sat 9:00pm), which makes a 32h full-group window.
 */
const PEOPLE: DemoPerson[] = [
    {
        key: "sam.ortiz",
        name: "Sam Ortiz",
        from: "Seattle",
        carrier: "Amtrak Cascades",
        arrive: "2026-11-13T00:00:00Z",
        leave: "2026-11-16T02:00:00Z",
        travelCents: 6800,
        lodging: { kind: "shared" },
        commitment: "committed",
    },
    {
        key: "maya.chen",
        name: "Maya Chen",
        from: "MNL",
        carrier: "Philippine Airlines",
        arrive: "2026-11-13T07:40:00Z",
        leave: "2026-11-15T05:00:00Z",
        travelCents: 114000,
        lodging: { kind: "hotel", costCents: 38400, nights: 2 },
        commitment: "interested",
    },
    {
        key: "alex.lee",
        name: "Alex Lee",
        from: "ORD",
        carrier: "United",
        arrive: "2026-11-13T17:15:00Z",
        leave: "2026-11-16T00:00:00Z",
        travelCents: 41200,
        lodging: { kind: "shared" },
        commitment: "pledged",
        pledge: 3,
    },
    {
        key: "jae.park",
        name: "Jae Park",
        from: "YYZ",
        carrier: "Air Canada",
        arrive: "2026-11-13T18:05:00Z",
        leave: "2026-11-15T22:00:00Z",
        travelCents: 52000,
        lodging: { kind: "shared" },
        commitment: "pledged",
        pledge: 3,
    },
    {
        key: "liz.brooks",
        name: "Liz Brooks",
        from: "San Francisco",
        carrier: "Driving",
        arrive: "2026-11-13T21:00:00Z",
        leave: "2026-11-16T01:00:00Z",
        travelCents: 9600,
        lodging: { kind: "shared" },
        commitment: "committed",
    },
    {
        key: "noah.walsh",
        name: "Noah Walsh",
        from: "Vancouver",
        carrier: "FlixBus",
        arrive: "2026-11-13T19:00:00Z",
        leave: "2026-11-16T00:00:00Z",
        travelCents: 5400,
        lodging: { kind: "shared" },
        commitment: "pledged",
        pledge: 4,
    },
];

const email = (p: DemoPerson) => `${p.key}@${DOMAIN}`;

async function main() {
    const url = process.env.DATABASE_URL;
    const password = process.env.DEMO_PASSWORD;
    if (!url) throw new Error("DATABASE_URL is not set — run with --env-file=.env.local");
    if (!password) throw new Error("DEMO_PASSWORD is not set in .env.local");

    const sql = postgres(url, { prepare: false, max: 1 });

    try {
        await sql.begin(async (tx) => {
            await removeDemo(tx);
            if (process.argv.includes("--remove")) return;

            const ids = new Map<string, string>();
            for (const p of PEOPLE) {
                const id = randomUUID();
                ids.set(p.key, id);
                await createAuthUser(tx, id, email(p), p.name, password);
                await tx`
                    insert into public.users (id, email, display_name, home_timezone)
                    values (${id}, ${email(p)}, ${p.name}, 'America/Los_Angeles')
                `;
            }
            const uid = (key: string) => ids.get(key)!;

            const [trip] = await tx`
                insert into trips (name, destination, destination_timezone, start_date,
                                   end_date, decision_deadline, invite_code, created_by)
                values ('Kumoricon 2026', 'Portland', 'America/Los_Angeles', '2026-11-13',
                        '2026-11-15', '2026-10-26T06:59:00Z',
                        ${randomBytes(9).toString("base64url")}, ${uid("sam.ortiz")})
                returning id
            `;

            const memberships = new Map<string, string>();
            for (const [i, p] of PEOPLE.entries()) {
                const [m] = await tx`
                    insert into memberships (trip_id, user_id, role, commitment_state, color_index)
                    values (${trip.id}, ${uid(p.key)}, ${i === 0 ? "organizer" : "member"},
                            ${p.commitment}, ${i + 1})
                    returning id
                `;
                memberships.set(p.key, m.id);

                await tx`
                    insert into segments (membership_id, kind, datetime_utc, origin,
                                          destination, carrier, cost_cents)
                    values (${m.id}, 'arrival', ${p.arrive}, ${p.from}, 'Portland',
                            ${p.carrier}, ${p.travelCents})
                `;
                await tx`
                    insert into segments (membership_id, kind, datetime_utc, origin,
                                          destination, carrier, cost_cents)
                    values (${m.id}, 'departure', ${p.leave}, 'Portland', ${p.from},
                            ${p.carrier}, ${0})
                `;
                await tx`
                    insert into lodging (membership_id, kind, cost_cents, nights)
                    values (${m.id}, ${p.lodging.kind}, ${p.lodging.costCents ?? null},
                            ${p.lodging.nights ?? null})
                `;
                if (p.pledge !== undefined) {
                    await tx`
                        insert into pledges (membership_id, threshold_count)
                        values (${m.id}, ${p.pledge})
                    `;
                }
            }

            // Maya's return flight moved earlier two hours ago: the overview's
            // standing shrink banner reads this row.
            await tx`
                insert into segment_changes (trip_id, membership_id, changed_by, action,
                                             before_hours, after_hours, created_at)
                values (${trip.id}, ${memberships.get("maya.chen")!}, ${uid("maya.chen")},
                        'update', 49, 32, now() - interval '2 hours')
            `;

            const everyone = PEOPLE.map((p) => p.key);
            const stayers = everyone.filter((k) => k !== "maya.chen");
            const expenses: [string, number, string, string, string[]][] = [
                ["Airbnb in Kerns, 3 nights", 114000, "Lodging", "sam.ortiz", stayers],
                ["Groceries", 14260, "Food", "liz.brooks", everyone],
                ["Group dinner", 23600, "Food", "alex.lee", everyone],
                ["Uber from PDX", 4840, "Transport", "jae.park", ["alex.lee", "jae.park"]],
            ];
            for (const [description, cents, category, payer, sharers] of expenses) {
                const [e] = await tx`
                    insert into expenses (trip_id, payer_id, amount_cents, description,
                                          category, occurred_at)
                    values (${trip.id}, ${uid(payer)}, ${cents}, ${description}, ${category},
                            '2026-11-13T22:00:00Z')
                    returning id
                `;
                for (const s of sharers) {
                    await tx`
                        insert into expense_shares (expense_id, user_id, weight)
                        values (${e.id}, ${uid(s)}, 1)
                    `;
                }
            }

            const activities: [string, string | null, string | null, string, string[]][] = [
                ["Artist Alley", "2026-11-14T18:00:00Z", "2026-11-14T21:00:00Z", "alex.lee", ["alex.lee", "jae.park", "maya.chen"]],
                ["Group dinner", "2026-11-15T03:00:00Z", "2026-11-15T05:00:00Z", "sam.ortiz", everyone],
                ["Karaoke", "2026-11-15T06:00:00Z", null, "liz.brooks", ["liz.brooks", "jae.park", "noah.walsh"]],
                ["Powell's Books run", null, null, "noah.walsh", ["noah.walsh"]],
            ];
            for (const [title, starts, ends, by, going] of activities) {
                const [a] = await tx`
                    insert into activities (trip_id, title, status, starts_at_utc, ends_at_utc,
                                            proposed_by)
                    values (${trip.id}, ${title}, ${starts ? "confirmed" : "proposed"},
                            ${starts}, ${ends}, ${uid(by)})
                    returning id
                `;
                for (const k of everyone) {
                    await tx`
                        insert into activity_rsvps (activity_id, user_id, state)
                        values (${a.id}, ${uid(k)}, ${going.includes(k) ? "going" : "undecided"})
                    `;
                }
            }

            const chat: [string, string, number][] = [
                ["sam.ortiz", "Airbnb is booked, 3 nights in Kerns. Added it as an expense.", 30],
                ["maya.chen", "Had to move my return to Saturday night, work called me back early. Sorry all", 3],
                ["jae.park", "No worries! Alex and I land 50 min apart, we'll grab one Uber from PDX", 2],
                ["liz.brooks", "Driving up Friday morning, can bring snacks for the room", 1],
            ];
            for (const [author, body, hoursAgo] of chat) {
                await tx`
                    insert into messages (trip_id, author_id, body, created_at)
                    values (${trip.id}, ${uid(author)}, ${body},
                            now() - make_interval(hours => ${hoursAgo}))
                `;
            }

            console.log(`Seeded trip ${trip.id} with ${PEOPLE.length} members.`);
            console.log(`Sign in as ${email(PEOPLE[0])} (organizer) with DEMO_PASSWORD.`);
        });
        if (process.argv.includes("--remove")) console.log("Removed demo users and trip.");
    } finally {
        await sql.end();
    }
}

async function removeDemo(tx: postgres.TransactionSql) {
    const demo = await tx`select id from auth.users where email like ${"%@" + DOMAIN}`;
    const ids = demo.map((r) => r.id as string);
    if (ids.length === 0) return;
    // Trips cascade to memberships, segments, expenses, activities and chat.
    await tx`delete from trips where created_by in ${tx(ids)}`;
    await tx`delete from public.users where id in ${tx(ids)}`;
    await tx`delete from auth.users where id in ${tx(ids)}`;
}

async function createAuthUser(
    tx: postgres.TransactionSql,
    id: string,
    address: string,
    name: string,
    password: string,
) {
    await tx`
        insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
                                email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
                                created_at, updated_at, confirmation_token, email_change,
                                email_change_token_new, email_change_token_current,
                                recovery_token, phone_change, phone_change_token,
                                reauthentication_token)
        values ('00000000-0000-0000-0000-000000000000', ${id}, 'authenticated',
                'authenticated', ${address},
                extensions.crypt(${password}, extensions.gen_salt('bf')), now(),
                '{"provider":"email","providers":["email"]}'::jsonb,
                ${tx.json({ full_name: name })}, now(), now(),
                '', '', '', '', '', '', '', '')
    `;
    // GoTrue scans these token columns as plain strings and fails the whole
    // sign-in ("Database error querying schema") on a NULL in any of them.
    await tx`
        insert into auth.identities (id, user_id, provider_id, identity_data, provider,
                                     last_sign_in_at, created_at, updated_at)
        values (${randomUUID()}, ${id}, ${id},
                ${tx.json({ sub: id, email: address, email_verified: true })},
                'email', now(), now(), now())
    `;
}

main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
});
