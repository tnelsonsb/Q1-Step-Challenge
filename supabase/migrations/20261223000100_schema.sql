-- Maui Movement Trail: tables, business-rule helpers, grants and row level security.
--
-- Layout
--   public   tables and RPCs reachable through the Supabase Data API (RLS on every table)
--   private  helpers, organizer roles and the signup code. Never exposed through the API.
--
-- App roles only ever SELECT from tables. Every write goes through a function in the
-- next two migrations, which derives identity from the session and enforces the rules.

create schema if not exists private;
revoke all on schema private from public;

-- Nothing created here is reachable unless it is granted explicitly.
alter default privileges revoke execute on functions from public;
alter default privileges in schema public revoke all on tables from anon, authenticated, service_role;
alter default privileges in schema public revoke all on sequences from anon, authenticated, service_role;
alter default privileges in schema public revoke execute on functions from anon, authenticated, service_role;

create type public.prize_type as enum ('coffee', 'merchandise');
create type public.report_status as enum ('active', 'excluded');
create type public.award_slot as enum ('weekly', 'trilogy_top', 'trilogy_drawing');
create type public.award_status as enum ('verified', 'voided');

-- ---------------------------------------------------------------------------
-- Rules: clock and calendar
-- ---------------------------------------------------------------------------

-- The only clock the rules read. Tests replace this function in a disposable database;
-- there is deliberately no runtime override.
create function private.challenge_now() returns timestamptz
language sql volatile set search_path = '' as $$ select clock_timestamp() $$;

create function private.hawaii_midnight(d date) returns timestamptz
language sql immutable set search_path = '' as
$$ select d::timestamp at time zone 'Pacific/Honolulu' $$;

create function private.hawaii_date(ts timestamptz) returns date
language sql immutable set search_path = '' as
$$ select (ts at time zone 'Pacific/Honolulu')::date $$;

-- Monday of the Hawaii calendar week containing ts.
create function private.hawaii_week(ts timestamptz) returns date
language sql immutable set search_path = '' as
$$ select date_trunc('week', ts at time zone 'Pacific/Honolulu')::date $$;

-- Reporting opens the following Monday at 12:00 a.m. ...
create function private.report_opens_at(week date) returns timestamptz
language sql immutable set search_path = '' as $$ select private.hawaii_midnight(week + 7) $$;

-- ... and closes at Wednesday 12:00 a.m. (exclusive), the end of Tuesday.
create function private.report_closes_at(week date) returns timestamptz
language sql immutable set search_path = '' as $$ select private.hawaii_midnight(week + 9) $$;

-- ---------------------------------------------------------------------------
-- Rules: scoring
-- ---------------------------------------------------------------------------

create function private.swim_credit(minutes integer) returns integer
language sql immutable set search_path = '' as $$ select 150 * minutes $$;

create function private.bike_credit(minutes integer) returns integer
language sql immutable set search_path = '' as $$ select 125 * minutes $$;

create function private.credited_steps(tracked integer, swim integer, bike integer) returns integer
language sql immutable set search_path = '' as
$$ select tracked + private.swim_credit(swim) + private.bike_credit(bike) $$;

create function private.qualifies(credited bigint) returns boolean
language sql immutable set search_path = '' as $$ select credited >= 35000 $$;

create function private.weekly_badge(credited bigint) returns text
language sql immutable set search_path = '' as
$$ select case when credited >= 90000 then 'stretch' when credited >= 60000 then 'milestone' end $$;

create function private.next_badge(credited bigint) returns jsonb
language sql immutable set search_path = '' as $$
  select case
    when credited < 60000 then
      jsonb_build_object('badge', 'milestone', 'threshold', 60000, 'remaining', 60000 - credited)
    when credited < 90000 then
      jsonb_build_object('badge', 'stretch', 'threshold', 90000, 'remaining', 90000 - credited)
  end
$$;

create function private.finale_entries(qualified_weeks bigint) returns integer
language sql immutable set search_path = '' as $$ select least(qualified_weeks, 6)::integer $$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

-- One row. launch_date is the single switch between the two launch options.
create table public.challenge_config (
  id boolean primary key default true check (id),
  launch_date date not null default '2027-01-04'
    check (launch_date in ('2027-01-04', '2027-01-11')),
  final_week_start date not null default '2027-03-22' check (final_week_start = '2027-03-22'),
  finale_date date not null default '2027-03-31',
  updated_at timestamptz not null default now()
);

-- Editable trail content. Scoring never reads anything here except whether a prize is scheduled.
create table public.trail_weeks (
  week_start date primary key check (extract(isodow from week_start) = 1),
  stop_name text not null check (length(btrim(stop_name)) between 1 and 80),
  prompt text not null check (length(btrim(prompt)) between 1 and 240),
  prize_name text check (length(btrim(prize_name)) between 1 and 120),
  prize_type public.prize_type,
  updated_at timestamptz not null default now(),
  check ((prize_name is null) = (prize_type is null))
);

create table public.participants (
  user_id uuid primary key references auth.users (id) on delete restrict,
  display_name text not null check (
    display_name = btrim(display_name)
    and length(display_name) between 2 and 40
    and display_name !~ '[@[:cntrl:]]'
  ),
  enrolled_at timestamptz not null default now()
);
create unique index participants_display_name_key on public.participants (lower(display_name));

create table public.weekly_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.participants (user_id) on delete restrict,
  week_start date not null references public.trail_weeks (week_start) on delete restrict,
  tracked_steps integer not null check (tracked_steps between 0 and 1000000),
  swim_minutes integer not null default 0 check (swim_minutes between 0 and 10080),
  bike_minutes integer not null default 0 check (bike_minutes between 0 and 10080),
  credited_steps integer not null
    generated always as (private.credited_steps(tracked_steps, swim_minutes, bike_minutes)) stored,
  status public.report_status not null default 'active',
  -- Totals as the participant submitted them, kept once an organizer corrects the report.
  original jsonb,
  submitted_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, week_start)
);
create index weekly_reports_week_idx on public.weekly_reports (week_start);

create table public.week_publications (
  week_start date primary key references public.trail_weeks (week_start) on delete restrict,
  revision integer not null check (revision > 0),
  first_published_at timestamptz not null,
  published_at timestamptz not null,
  published_by uuid not null
);

-- The published snapshot. Standings, entries and prize pools read only from here.
create table public.published_results (
  week_start date not null references public.week_publications (week_start) on delete restrict,
  user_id uuid not null references public.participants (user_id) on delete restrict,
  report_id uuid not null unique references public.weekly_reports (id) on delete restrict,
  credited_steps integer not null check (credited_steps >= 0),
  rank integer not null check (rank > 0),
  primary key (week_start, user_id)
);
create index published_results_user_idx on public.published_results (user_id);

create table public.awards (
  id uuid primary key default gen_random_uuid(),
  slot public.award_slot not null,
  week_start date references public.trail_weeks (week_start) on delete restrict,
  prize_type public.prize_type,
  prize_awarded text not null check (length(btrim(prize_awarded)) between 1 and 160),
  reference_value_usd integer,
  winner_id uuid not null references public.participants (user_id) on delete restrict,
  winner_name text not null,
  -- The entrants the winner was chosen from, frozen when the award is recorded.
  pool jsonb not null,
  note text,
  status public.award_status not null default 'verified',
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
  on public.awards (slot, week_start) nulls not distinct where status = 'verified';
create index awards_winner_idx on public.awards (winner_id);

create table public.audit_log (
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
create index audit_log_week_idx on public.audit_log (week_start, id desc);

create function private.audit_is_append_only() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'The audit log is append-only.';
end $$;
create trigger audit_log_append_only before update or delete or truncate on public.audit_log
  for each statement execute function private.audit_is_append_only();

-- Roles live outside the API and outside user-editable auth metadata.
create table private.organizers (
  user_id uuid primary key references auth.users (id) on delete cascade,
  granted_at timestamptz not null default now()
);

create table private.signup_code (
  id boolean primary key default true check (id),
  code_hash text not null,
  updated_at timestamptz not null default now()
);

create table private.signup_failures (
  user_id uuid not null references auth.users (id) on delete cascade,
  failed_at timestamptz not null
);
create index signup_failures_user_idx on private.signup_failures (user_id, failed_at);

-- ---------------------------------------------------------------------------
-- Derived calendar and identity helpers
-- ---------------------------------------------------------------------------

create view private.active_weeks as
  select w.week_start, w.stop_name, w.prompt, w.prize_name, w.prize_type,
         (row_number() over (order by w.week_start))::integer as stop_number,
         private.report_opens_at(w.week_start) as opens_at,
         private.report_closes_at(w.week_start) as closes_at
  from public.trail_weeks w cross join public.challenge_config c
  where w.week_start between c.launch_date and c.final_week_start;

create function private.registration_closes_at() returns timestamptz
language sql stable set search_path = '' as
$$ select private.hawaii_midnight(final_week_start + 7) from public.challenge_config $$;

-- The later of the launch week and the Hawaii week of enrollment.
create function private.first_eligible_week(enrolled timestamptz) returns date
language sql stable set search_path = '' as
$$ select greatest(launch_date, private.hawaii_week(enrolled)) from public.challenge_config $$;

create function private.is_organizer() returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from private.organizers where user_id = (select auth.uid())) $$;

create function private.is_member() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.participants where user_id = (select auth.uid()))
      or private.is_organizer()
$$;

-- ---------------------------------------------------------------------------
-- Administration (SQL editor / owner connection only; not granted to app roles)
-- ---------------------------------------------------------------------------

create function private.grant_organizer(p_email text) returns text
language plpgsql set search_path = '' as $$
declare v_id uuid;
begin
  select id into v_id from auth.users
  where lower(email) = lower(btrim(p_email)) and email_confirmed_at is not null;
  if v_id is null then
    raise exception 'No verified account for %. Ask them to sign in to the site once, then retry.', p_email;
  end if;
  insert into private.organizers (user_id) values (v_id) on conflict do nothing;
  return 'organizer access granted';
end $$;

create function private.revoke_organizer(p_email text) returns text
language plpgsql set search_path = '' as $$
begin
  delete from private.organizers o using auth.users u
  where u.id = o.user_id and lower(u.email) = lower(btrim(p_email));
  return case when found then 'organizer access removed' else 'no organizer with that email' end;
end $$;

-- Codes are compared without regard to case or surrounding spaces, and stored only as a hash.
create function private.set_signup_code(p_code text) returns text
language plpgsql set search_path = '' as $$
begin
  if length(btrim(coalesce(p_code, ''))) not between 8 and 64 then
    raise exception 'The signup code must be 8 to 64 characters.';
  end if;
  insert into private.signup_code (code_hash)
  values (extensions.crypt(upper(btrim(p_code)), extensions.gen_salt('bf', 8)))
  on conflict (id) do update set code_hash = excluded.code_hash, updated_at = now();
  return 'signup code updated';
end $$;

-- ---------------------------------------------------------------------------
-- Grants and row level security
-- ---------------------------------------------------------------------------

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all tables in schema private from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;

-- Policies call these two helpers. The schema itself is not exposed by the API.
grant usage on schema private to authenticated;
grant execute on function private.is_organizer(), private.is_member() to authenticated;

alter table public.challenge_config enable row level security;
alter table public.trail_weeks enable row level security;
alter table public.participants enable row level security;
alter table public.weekly_reports enable row level security;
alter table public.week_publications enable row level security;
alter table public.published_results enable row level security;
alter table public.awards enable row level security;
alter table public.audit_log enable row level security;
alter table private.organizers enable row level security;
alter table private.signup_code enable row level security;
alter table private.signup_failures enable row level security;

grant select on public.challenge_config, public.trail_weeks, public.participants,
  public.weekly_reports, public.week_publications, public.published_results,
  public.awards, public.audit_log to authenticated;

create policy "members read the configuration" on public.challenge_config
  for select to authenticated using ((select private.is_member()));
create policy "members read the trail" on public.trail_weeks
  for select to authenticated using ((select private.is_member()));
create policy "own profile or organizer" on public.participants
  for select to authenticated using (user_id = (select auth.uid()) or (select private.is_organizer()));
create policy "own reports or organizer" on public.weekly_reports
  for select to authenticated using (user_id = (select auth.uid()) or (select private.is_organizer()));
create policy "own published results or organizer" on public.published_results
  for select to authenticated using (user_id = (select auth.uid()) or (select private.is_organizer()));
create policy "organizers read publications" on public.week_publications
  for select to authenticated using ((select private.is_organizer()));
create policy "organizers read awards" on public.awards
  for select to authenticated using ((select private.is_organizer()));
create policy "organizers read the audit log" on public.audit_log
  for select to authenticated using ((select private.is_organizer()));
