-- Maui Movement Trail: tables, business-rule helpers, grants and row level security.
--
-- Layout
--   trail          tables and RPCs reachable through the Supabase Data API (RLS on every table)
--   trail_private  helpers, organizer roles, the signup code and migration history. Never exposed.
--
-- This database may be shared with other tools. Nothing here may touch another schema or change
-- database-wide defaults; tests/db/shared-project.test.ts enforces that.
--
-- App roles only ever SELECT from tables. Every write goes through a function in the
-- next two migrations, which derives identity from the session and enforces the rules.

create schema trail;
create schema trail_private;

-- Which files have been applied. Kept here, not in supabase_migrations, so that other tools
-- in a shared project keep a clean migration history of their own.
create table trail_private.schema_migrations (
  version text primary key,
  applied_at timestamptz not null default now()
);

create type trail.prize_type as enum ('coffee', 'merchandise');
create type trail.report_status as enum ('active', 'excluded');
create type trail.award_slot as enum ('weekly', 'trilogy_top', 'trilogy_drawing');
create type trail.award_status as enum ('verified', 'voided');

-- ---------------------------------------------------------------------------
-- Rules: clock and calendar
-- ---------------------------------------------------------------------------

-- The only clock the rules read. Tests replace this function in a disposable database;
-- there is deliberately no runtime override.
create function trail_private.challenge_now() returns timestamptz
language sql volatile set search_path = '' as $$ select clock_timestamp() $$;

create function trail_private.hawaii_midnight(d date) returns timestamptz
language sql immutable set search_path = '' as
$$ select d::timestamp at time zone 'Pacific/Honolulu' $$;

create function trail_private.hawaii_date(ts timestamptz) returns date
language sql immutable set search_path = '' as
$$ select (ts at time zone 'Pacific/Honolulu')::date $$;

-- Monday of the Hawaii calendar week containing ts.
create function trail_private.hawaii_week(ts timestamptz) returns date
language sql immutable set search_path = '' as
$$ select date_trunc('week', ts at time zone 'Pacific/Honolulu')::date $$;

-- Reporting opens the following Monday at 12:00 a.m. ...
create function trail_private.report_opens_at(week date) returns timestamptz
language sql immutable set search_path = '' as $$ select trail_private.hawaii_midnight(week + 7) $$;

-- ... and closes at Wednesday 12:00 a.m. (exclusive), the end of Tuesday.
create function trail_private.report_closes_at(week date) returns timestamptz
language sql immutable set search_path = '' as $$ select trail_private.hawaii_midnight(week + 9) $$;

-- ---------------------------------------------------------------------------
-- Rules: scoring
-- ---------------------------------------------------------------------------

create function trail_private.swim_credit(minutes integer) returns integer
language sql immutable set search_path = '' as $$ select 150 * minutes $$;

create function trail_private.bike_credit(minutes integer) returns integer
language sql immutable set search_path = '' as $$ select 125 * minutes $$;

create function trail_private.credited_steps(tracked integer, swim integer, bike integer) returns integer
language sql immutable set search_path = '' as
$$ select tracked + trail_private.swim_credit(swim) + trail_private.bike_credit(bike) $$;

create function trail_private.qualifies(credited bigint) returns boolean
language sql immutable set search_path = '' as $$ select credited >= 35000 $$;

create function trail_private.weekly_badge(credited bigint) returns text
language sql immutable set search_path = '' as
$$ select case when credited >= 90000 then 'stretch' when credited >= 60000 then 'milestone' end $$;

create function trail_private.next_badge(credited bigint) returns jsonb
language sql immutable set search_path = '' as $$
  select case
    when credited < 60000 then
      jsonb_build_object('badge', 'milestone', 'threshold', 60000, 'remaining', 60000 - credited)
    when credited < 90000 then
      jsonb_build_object('badge', 'stretch', 'threshold', 90000, 'remaining', 90000 - credited)
  end
$$;

create function trail_private.finale_entries(qualified_weeks bigint) returns integer
language sql immutable set search_path = '' as $$ select least(qualified_weeks, 6)::integer $$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

-- One row. launch_date is the single switch between the two launch options.
create table trail.challenge_config (
  id boolean primary key default true check (id),
  launch_date date not null default '2027-01-04'
    check (launch_date in ('2027-01-04', '2027-01-11')),
  final_week_start date not null default '2027-03-22' check (final_week_start = '2027-03-22'),
  finale_date date not null default '2027-03-31',
  updated_at timestamptz not null default now()
);

-- Editable trail content. Scoring never reads anything here except whether a prize is scheduled.
create table trail.trail_weeks (
  week_start date primary key check (extract(isodow from week_start) = 1),
  stop_name text not null check (length(btrim(stop_name)) between 1 and 80),
  prompt text not null check (length(btrim(prompt)) between 1 and 240),
  prize_name text check (length(btrim(prize_name)) between 1 and 120),
  prize_type trail.prize_type,
  updated_at timestamptz not null default now(),
  check ((prize_name is null) = (prize_type is null))
);

create table trail.participants (
  user_id uuid primary key references auth.users (id) on delete restrict,
  display_name text not null check (
    display_name = btrim(display_name)
    and length(display_name) between 2 and 40
    and display_name !~ '[@[:cntrl:]]'
  ),
  enrolled_at timestamptz not null default now()
);
create unique index participants_display_name_key on trail.participants (lower(display_name));

create table trail.weekly_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references trail.participants (user_id) on delete restrict,
  week_start date not null references trail.trail_weeks (week_start) on delete restrict,
  tracked_steps integer not null check (tracked_steps between 0 and 1000000),
  swim_minutes integer not null default 0 check (swim_minutes between 0 and 10080),
  bike_minutes integer not null default 0 check (bike_minutes between 0 and 10080),
  credited_steps integer not null
    generated always as (trail_private.credited_steps(tracked_steps, swim_minutes, bike_minutes)) stored,
  status trail.report_status not null default 'active',
  -- Totals as the participant submitted them, kept once an organizer corrects the report.
  original jsonb,
  submitted_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, week_start)
);
create index weekly_reports_week_idx on trail.weekly_reports (week_start);

create table trail.week_publications (
  week_start date primary key references trail.trail_weeks (week_start) on delete restrict,
  revision integer not null check (revision > 0),
  first_published_at timestamptz not null,
  published_at timestamptz not null,
  published_by uuid not null
);

-- The published snapshot. Standings, entries and prize pools read only from here.
create table trail.published_results (
  week_start date not null references trail.week_publications (week_start) on delete restrict,
  user_id uuid not null references trail.participants (user_id) on delete restrict,
  report_id uuid not null unique references trail.weekly_reports (id) on delete restrict,
  credited_steps integer not null check (credited_steps >= 0),
  rank integer not null check (rank > 0),
  primary key (week_start, user_id)
);
create index published_results_user_idx on trail.published_results (user_id);

create table trail.awards (
  id uuid primary key default gen_random_uuid(),
  slot trail.award_slot not null,
  week_start date references trail.trail_weeks (week_start) on delete restrict,
  prize_type trail.prize_type,
  prize_awarded text not null check (length(btrim(prize_awarded)) between 1 and 160),
  reference_value_usd integer,
  winner_id uuid not null references trail.participants (user_id) on delete restrict,
  winner_name text not null,
  -- The entrants the winner was chosen from, frozen when the award is recorded.
  pool jsonb not null,
  note text,
  status trail.award_status not null default 'verified',
  recorded_by uuid not null,
  recorded_at timestamptz not null,
  voided_by uuid,
  voided_at timestamptz,
  void_reason text,
  check ((slot = 'weekly') = (week_start is not null)),
  check ((slot = 'weekly') = (prize_type is not null)),
  check ((status = 'voided') = (voided_at is not null))
);
-- At most one standing award per weekly prize and per certificate.
create unique index awards_one_verified_per_slot
  on trail.awards (slot, week_start) nulls not distinct where status = 'verified';
create index awards_winner_idx on trail.awards (winner_id);

create table trail.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null,
  actor_id uuid not null,
  action text not null,
  week_start date,
  report_id uuid,
  reason text,
  before jsonb,
  after jsonb
);
create index audit_log_week_idx on trail.audit_log (week_start, id desc);

create function trail_private.audit_is_append_only() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'The audit log is append-only.';
end $$;
create trigger audit_log_append_only before update or delete or truncate on trail.audit_log
  for each statement execute function trail_private.audit_is_append_only();

-- Roles live outside the API and outside user-editable auth metadata.
create table trail_private.organizers (
  user_id uuid primary key references auth.users (id) on delete cascade,
  granted_at timestamptz not null default now()
);

create table trail_private.signup_code (
  id boolean primary key default true check (id),
  code_hash text not null,
  updated_at timestamptz not null default now()
);

create table trail_private.signup_failures (
  user_id uuid not null references auth.users (id) on delete cascade,
  failed_at timestamptz not null
);
create index signup_failures_user_idx on trail_private.signup_failures (user_id, failed_at);

-- ---------------------------------------------------------------------------
-- Derived calendar and identity helpers
-- ---------------------------------------------------------------------------

create view trail_private.active_weeks as
  select w.week_start, w.stop_name, w.prompt, w.prize_name, w.prize_type,
         (row_number() over (order by w.week_start))::integer as stop_number,
         trail_private.report_opens_at(w.week_start) as opens_at,
         trail_private.report_closes_at(w.week_start) as closes_at
  from trail.trail_weeks w cross join trail.challenge_config c
  where w.week_start between c.launch_date and c.final_week_start;

create function trail_private.registration_closes_at() returns timestamptz
language sql stable set search_path = '' as
$$ select trail_private.hawaii_midnight(final_week_start + 7) from trail.challenge_config $$;

-- The later of the launch week and the Hawaii week of enrollment.
create function trail_private.first_eligible_week(enrolled timestamptz) returns date
language sql stable set search_path = '' as
$$ select greatest(launch_date, trail_private.hawaii_week(enrolled)) from trail.challenge_config $$;

create function trail_private.is_organizer() returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from trail_private.organizers where user_id = (select auth.uid())) $$;

create function trail_private.is_member() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from trail.participants where user_id = (select auth.uid()))
      or trail_private.is_organizer()
$$;

-- ---------------------------------------------------------------------------
-- Administration (SQL editor / owner connection only; not granted to app roles)
-- ---------------------------------------------------------------------------

create function trail_private.grant_organizer(p_email text) returns text
language plpgsql set search_path = '' as $$
declare v_id uuid;
begin
  select id into v_id from auth.users
  where lower(email) = lower(btrim(p_email)) and email_confirmed_at is not null;
  if v_id is null then
    raise exception 'No verified account for %. Ask them to sign in to the site once, then retry.', p_email;
  end if;
  insert into trail_private.organizers (user_id) values (v_id) on conflict do nothing;
  return 'organizer access granted';
end $$;

create function trail_private.revoke_organizer(p_email text) returns text
language plpgsql set search_path = '' as $$
begin
  delete from trail_private.organizers o using auth.users u
  where u.id = o.user_id and lower(u.email) = lower(btrim(p_email));
  return case when found then 'organizer access removed' else 'no organizer with that email' end;
end $$;

-- Codes are compared without regard to case or surrounding spaces, and stored only as a hash.
create function trail_private.set_signup_code(p_code text) returns text
language plpgsql set search_path = '' as $$
begin
  if length(btrim(coalesce(p_code, ''))) not between 8 and 64 then
    raise exception 'The signup code must be 8 to 64 characters.';
  end if;
  insert into trail_private.signup_code (code_hash)
  values (extensions.crypt(upper(btrim(p_code)), extensions.gen_salt('bf', 8)))
  on conflict (id) do update set code_hash = excluded.code_hash, updated_at = now();
  return 'signup code updated';
end $$;

-- ---------------------------------------------------------------------------
-- Grants and row level security
-- ---------------------------------------------------------------------------

revoke all on all tables in schema trail from anon, authenticated;
revoke all on all sequences in schema trail from anon, authenticated;
revoke all on all tables in schema trail_private from public, anon, authenticated;
revoke all on all functions in schema trail_private from public, anon, authenticated;

grant usage on schema trail to authenticated;
-- Policies call these two helpers. The schema itself is not exposed by the API.
grant usage on schema trail_private to authenticated;
grant execute on function trail_private.is_organizer(), trail_private.is_member() to authenticated;

alter table trail.challenge_config enable row level security;
alter table trail.trail_weeks enable row level security;
alter table trail.participants enable row level security;
alter table trail.weekly_reports enable row level security;
alter table trail.week_publications enable row level security;
alter table trail.published_results enable row level security;
alter table trail.awards enable row level security;
alter table trail.audit_log enable row level security;
alter table trail_private.schema_migrations enable row level security;
alter table trail_private.organizers enable row level security;
alter table trail_private.signup_code enable row level security;
alter table trail_private.signup_failures enable row level security;

grant select on trail.challenge_config, trail.trail_weeks, trail.participants,
  trail.weekly_reports, trail.week_publications, trail.published_results,
  trail.awards, trail.audit_log to authenticated;

create policy "members read the configuration" on trail.challenge_config
  for select to authenticated using ((select trail_private.is_member()));
create policy "members read the trail" on trail.trail_weeks
  for select to authenticated using ((select trail_private.is_member()));
create policy "own profile or organizer" on trail.participants
  for select to authenticated using (user_id = (select auth.uid()) or (select trail_private.is_organizer()));
create policy "own reports or organizer" on trail.weekly_reports
  for select to authenticated using (user_id = (select auth.uid()) or (select trail_private.is_organizer()));
create policy "own published results or organizer" on trail.published_results
  for select to authenticated using (user_id = (select auth.uid()) or (select trail_private.is_organizer()));
create policy "organizers read publications" on trail.week_publications
  for select to authenticated using ((select trail_private.is_organizer()));
create policy "organizers read awards" on trail.awards
  for select to authenticated using ((select trail_private.is_organizer()));
create policy "organizers read the audit log" on trail.audit_log
  for select to authenticated using ((select trail_private.is_organizer()));

insert into trail_private.schema_migrations (version) values ('20261223000100');
