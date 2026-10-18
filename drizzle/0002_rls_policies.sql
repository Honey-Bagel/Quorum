-- Row Level Security — phase 6.
--
-- INVARIANT 5 SAYS RLS IS "DEFENCE IN DEPTH, NOT THE GUARD". That ordering
-- matters and this file does not change it. The guard is `requireMembership`
-- in src/lib/auth.ts, which every page and server action calls; these policies
-- are the second lock, for the case where a future query forgets it or where a
-- leaked anon key is pointed straight at the REST endpoint.
--
-- WHY THE APP STILL WORKS WITH THESE ON. The app connects through
-- `DATABASE_URL` as the `postgres` role, which is the table owner and is
-- therefore exempt from RLS unless FORCE is set. Drizzle queries are unaffected.
-- What these policies actually close is the PostgREST surface that Supabase
-- exposes to the `anon` and `authenticated` roles with the publishable key —
-- the surface invariant 7 forbids the app from using, and which would
-- otherwise be readable by anyone holding a key that ships to the browser.
--
-- HOW TO APPLY. `npm run db:push` is broken against this database (a
-- drizzle-kit introspection bug, documented in the README), so apply this file
-- directly — Supabase SQL editor, or psql against DATABASE_URL.
--
-- Every policy is expressed in terms of one helper so the membership rule
-- exists in exactly one place, which is the same reason `shareOf()` is the
-- only path to a share (invariant 3).

-- The membership test, as a function. STABLE because it only reads, and
-- SECURITY DEFINER so it can consult `memberships` without the caller needing
-- its own policy to pass first — otherwise the membership policy would have to
-- consult itself.
create or replace function public.is_trip_member(target_trip uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1
        from memberships m
        where m.trip_id = target_trip
          and m.user_id = auth.uid()
    );
$$;

-- Same, for the organizer-only operations.
create or replace function public.is_trip_organizer(target_trip uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1
        from memberships m
        where m.trip_id = target_trip
          and m.user_id = auth.uid()
          and m.role = 'organizer'
    );
$$;

-- Resolve a membership id to its trip, for the tables that hang off a
-- membership rather than a trip (segments, lodging, pledges).
create or replace function public.trip_of_membership(target_membership uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
    select m.trip_id from memberships m where m.id = target_membership;
$$;

-- Resolve an expense to its trip.
create or replace function public.trip_of_expense(target_expense uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
    select e.trip_id from expenses e where e.id = target_expense;
$$;

-- Resolve an activity to its trip.
create or replace function public.trip_of_activity(target_activity uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
    select a.trip_id from activities a where a.id = target_activity;
$$;

/* --- users --------------------------------------------------------------- */

-- A profile row is readable by the person it belongs to, and by anyone who
-- shares a trip with them: the roster shows display names, so co-members must
-- be able to read them. Nobody else sees that a given user exists.
alter table public.users enable row level security;

drop policy if exists users_select on public.users;
create policy users_select on public.users
    for select
    using (
        id = auth.uid()
        or exists (
            select 1
            from memberships mine
            join memberships theirs on theirs.trip_id = mine.trip_id
            where mine.user_id = auth.uid()
              and theirs.user_id = users.id
        )
    );

-- Only the owner may change their own profile. Inserts come from the app's
-- first-sign-in path as the owner role, which RLS does not restrict.
drop policy if exists users_update_self on public.users;
create policy users_update_self on public.users
    for update
    using (id = auth.uid())
    with check (id = auth.uid());

/* --- trips --------------------------------------------------------------- */

-- Readable by members only. NOTE: this deliberately does NOT carve out an
-- exception for invite-code lookup. `findTripByInviteCode` runs server-side as
-- the owner role, which is exempt; exposing trips by code to the anon role
-- would make the invite code a read capability on the whole row.
alter table public.trips enable row level security;

drop policy if exists trips_select on public.trips;
create policy trips_select on public.trips
    for select
    using (public.is_trip_member(id));

drop policy if exists trips_update on public.trips;
create policy trips_update on public.trips
    for update
    using (public.is_trip_organizer(id))
    with check (public.is_trip_organizer(id));

drop policy if exists trips_delete on public.trips;
create policy trips_delete on public.trips
    for delete
    using (public.is_trip_organizer(id));

/* --- memberships --------------------------------------------------------- */

alter table public.memberships enable row level security;

drop policy if exists memberships_select on public.memberships;
create policy memberships_select on public.memberships
    for select
    using (public.is_trip_member(trip_id));

-- A member may change their own row — that is how commitment state is set.
-- The organizer may change anyone's, which is how the role is handed over.
drop policy if exists memberships_update on public.memberships;
create policy memberships_update on public.memberships
    for update
    using (user_id = auth.uid() or public.is_trip_organizer(trip_id))
    with check (user_id = auth.uid() or public.is_trip_organizer(trip_id));

-- Leaving is deleting your own row; removing someone is the organizer's.
drop policy if exists memberships_delete on public.memberships;
create policy memberships_delete on public.memberships
    for delete
    using (user_id = auth.uid() or public.is_trip_organizer(trip_id));

/* --- segments ------------------------------------------------------------ */

alter table public.segments enable row level security;

drop policy if exists segments_select on public.segments;
create policy segments_select on public.segments
    for select
    using (public.is_trip_member(public.trip_of_membership(membership_id)));

-- Anyone on the trip may write anyone's journey. This matches the app: the
-- journeys screen lets a member enter a flight on behalf of someone who has
-- not got round to it, which is a real thing groups do.
drop policy if exists segments_write on public.segments;
create policy segments_write on public.segments
    for all
    using (public.is_trip_member(public.trip_of_membership(membership_id)))
    with check (public.is_trip_member(public.trip_of_membership(membership_id)));

/* --- lodging ------------------------------------------------------------- */

alter table public.lodging enable row level security;

drop policy if exists lodging_all on public.lodging;
create policy lodging_all on public.lodging
    for all
    using (public.is_trip_member(public.trip_of_membership(membership_id)))
    with check (public.is_trip_member(public.trip_of_membership(membership_id)));

/* --- pledges ------------------------------------------------------------- */

-- THE PRIVACY ONE. Design doc section 4 says pledges show as a count without
-- exposing who is wavering, and at 4-10 people a single named threshold is
-- enough to reconstruct the rest by elimination. `publicQuorumView` enforces
-- that in the application; this is the matching rule in the database.
--
-- A member can read ONLY THEIR OWN pledge row. The aggregate counts the UI
-- needs are computed server-side by the owner role, which is exempt — so this
-- policy costs the app nothing and closes the hole where someone with a
-- browser key could read the whole table and name every pledger.
alter table public.pledges enable row level security;

drop policy if exists pledges_select_own on public.pledges;
create policy pledges_select_own on public.pledges
    for select
    using (
        exists (
            select 1 from memberships m
            where m.id = pledges.membership_id
              and m.user_id = auth.uid()
        )
    );

drop policy if exists pledges_write_own on public.pledges;
create policy pledges_write_own on public.pledges
    for all
    using (
        exists (
            select 1 from memberships m
            where m.id = pledges.membership_id
              and m.user_id = auth.uid()
        )
    )
    with check (
        exists (
            select 1 from memberships m
            where m.id = pledges.membership_id
              and m.user_id = auth.uid()
        )
    );

/* --- expenses and shares ------------------------------------------------- */

alter table public.expenses enable row level security;

drop policy if exists expenses_all on public.expenses;
create policy expenses_all on public.expenses
    for all
    using (public.is_trip_member(trip_id))
    with check (public.is_trip_member(trip_id));

alter table public.expense_shares enable row level security;

drop policy if exists expense_shares_all on public.expense_shares;
create policy expense_shares_all on public.expense_shares
    for all
    using (public.is_trip_member(public.trip_of_expense(expense_id)))
    with check (public.is_trip_member(public.trip_of_expense(expense_id)));

/* --- activities and RSVPs ------------------------------------------------ */

alter table public.activities enable row level security;

drop policy if exists activities_select on public.activities;
create policy activities_select on public.activities
    for select
    using (public.is_trip_member(trip_id));

drop policy if exists activities_insert on public.activities;
create policy activities_insert on public.activities
    for insert
    with check (public.is_trip_member(trip_id) and proposed_by = auth.uid());

-- Editing is the proposer's or the organizer's, matching the action layer.
drop policy if exists activities_update on public.activities;
create policy activities_update on public.activities
    for update
    using (proposed_by = auth.uid() or public.is_trip_organizer(trip_id))
    with check (proposed_by = auth.uid() or public.is_trip_organizer(trip_id));

drop policy if exists activities_delete on public.activities;
create policy activities_delete on public.activities
    for delete
    using (proposed_by = auth.uid() or public.is_trip_organizer(trip_id));

alter table public.activity_rsvps enable row level security;

-- An RSVP is readable by the trip, writable only by its owner. "Who is going"
-- is group information; answering for someone else is not.
drop policy if exists activity_rsvps_select on public.activity_rsvps;
create policy activity_rsvps_select on public.activity_rsvps
    for select
    using (public.is_trip_member(public.trip_of_activity(activity_id)));

drop policy if exists activity_rsvps_write_own on public.activity_rsvps;
create policy activity_rsvps_write_own on public.activity_rsvps
    for all
    using (user_id = auth.uid())
    with check (user_id = auth.uid() and public.is_trip_member(public.trip_of_activity(activity_id)));

/* --- messages ------------------------------------------------------------ */

alter table public.messages enable row level security;

drop policy if exists messages_select on public.messages;
create policy messages_select on public.messages
    for select
    using (public.is_trip_member(trip_id));

-- A member may post as themselves only. `author_id = auth.uid()` also means a
-- member cannot forge a system card, which has author_id null — the property
-- that makes the thread trustworthy about which cards the app emitted.
drop policy if exists messages_insert on public.messages;
create policy messages_insert on public.messages
    for insert
    with check (public.is_trip_member(trip_id) and author_id = auth.uid());

-- Own messages only, and never a system card.
drop policy if exists messages_delete_own on public.messages;
create policy messages_delete_own on public.messages
    for delete
    using (author_id = auth.uid());

/* --- segment_changes ----------------------------------------------------- */

-- Read-only to members: this is an audit trail, and the app only ever appends
-- to it server-side. No insert policy, deliberately — nothing holding a
-- browser key should be able to fabricate a window-shrink record.
alter table public.segment_changes enable row level security;

drop policy if exists segment_changes_select on public.segment_changes;
create policy segment_changes_select on public.segment_changes
    for select
    using (public.is_trip_member(trip_id));
