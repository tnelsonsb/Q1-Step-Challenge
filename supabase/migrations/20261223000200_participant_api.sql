-- Participant RPCs. Each one is SECURITY DEFINER with an empty search_path, takes the
-- caller from auth.uid(), and is granted to `authenticated` only.
--
-- Errors with SQLSTATE P0001 carry a message meant for the person using the site.
-- 42501 means the caller lacks the role.

create function trail_private.require_user() returns uuid
language plpgsql stable set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'Please sign in.' using errcode = '42501';
  end if;
  return auth.uid();
end $$;

create function trail_private.require_participant() returns trail.participants
language plpgsql stable set search_path = '' as $$
declare v trail.participants;
begin
  select * into v from trail.participants where user_id = trail_private.require_user();
  if v.user_id is null then
    raise exception 'Join the challenge first.' using errcode = '42501';
  end if;
  return v;
end $$;

create function trail_private.require_member() returns uuid
language plpgsql stable set search_path = '' as $$
begin
  perform trail_private.require_user();
  if not trail_private.is_member() then
    raise exception 'Join the challenge first.' using errcode = '42501';
  end if;
  return auth.uid();
end $$;

-- Reports take this lock shared; publishing and other organizer writes take it exclusively.
-- A report that beat the cutoff is therefore always included in, or ordered after, a publish.
create function trail_private.lock_for_report() returns void
language sql volatile set search_path = '' as $$ select pg_advisory_xact_lock_shared(72027) $$;
create function trail_private.lock_for_organizer() returns void
language sql volatile set search_path = '' as $$ select pg_advisory_xact_lock(72027) $$;

create function trail_private.report_json(r trail.weekly_reports) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'tracked_steps', r.tracked_steps,
    'swim_minutes', r.swim_minutes,
    'swim_credit', trail_private.swim_credit(r.swim_minutes),
    'bike_minutes', r.bike_minutes,
    'bike_credit', trail_private.bike_credit(r.bike_minutes),
    'credited_steps', r.credited_steps,
    'qualifies', trail_private.qualifies(r.credited_steps),
    'badge', trail_private.weekly_badge(r.credited_steps),
    'next_badge', trail_private.next_badge(r.credited_steps),
    'status', r.status,
    'adjusted', r.original is not null,
    'submitted_at', r.submitted_at,
    'updated_at', r.updated_at)
  where r.id is not null
$$;

create function trail_private.clean_display_name(p_name text) returns text
language plpgsql immutable set search_path = '' as $$
declare v text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
begin
  if length(v) not between 2 and 40 then
    raise exception 'Use a display name of 2 to 40 characters.';
  end if;
  if v ~ '[@[:cntrl:]]' then
    raise exception 'Use a name, not an email address, as your display name.';
  end if;
  return v;
end $$;

create function trail_private.season_totals()
returns table (user_id uuid, total bigint, rank integer, qualified_weeks bigint, finale_entries integer)
language sql stable set search_path = '' as $$
  select p.user_id, sum(p.credited_steps),
         (rank() over (order by sum(p.credited_steps) desc))::integer,
         count(*) filter (where trail_private.qualifies(p.credited_steps)),
         trail_private.finale_entries(count(*) filter (where trail_private.qualifies(p.credited_steps)))
  from trail.published_results p
  group by p.user_id
$$;

-- ---------------------------------------------------------------------------

create function trail.get_me() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := trail_private.require_user(); v_p trail.participants;
begin
  select * into v_p from trail.participants where user_id = v_user;
  return jsonb_build_object(
    'enrolled', v_p.user_id is not null,
    'display_name', v_p.display_name,
    'enrolled_at', v_p.enrolled_at,
    'is_organizer', trail_private.is_organizer(),
    'registration_open', trail_private.challenge_now() < trail_private.registration_closes_at(),
    'registration_closes_at', trail_private.registration_closes_at());
end $$;

-- Returns {ok, message} for a wrong code instead of raising, so the failed attempt is kept.
create function trail.enroll(p_display_name text, p_code text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_user uuid := trail_private.require_user();
  v_now timestamptz := trail_private.challenge_now();
  v_name text;
  v_hash text;
begin
  -- Serialize one person's attempts so the limit cannot be raced.
  perform 1 from auth.users where id = v_user and email_confirmed_at is not null for update;
  if not found then
    raise exception 'Verify your email address before joining.';
  end if;
  if exists (select 1 from trail.participants where user_id = v_user) then
    return jsonb_build_object('ok', true);
  end if;
  if v_now >= trail_private.registration_closes_at() then
    raise exception 'Registration closed at the end of Sunday, March 28.';
  end if;
  v_name := trail_private.clean_display_name(p_display_name);

  if (select count(*) from trail_private.signup_failures
      where user_id = v_user and failed_at > v_now - interval '1 hour') >= 8 then
    return jsonb_build_object('ok', false, 'message', 'Too many tries. Wait an hour, then check the code with your organizer.');
  end if;
  select code_hash into v_hash from trail_private.signup_code;
  if v_hash is null then
    raise exception 'Signups are not set up yet. Ask your organizer to set the staff signup code.';
  end if;
  if extensions.crypt(upper(btrim(coalesce(p_code, ''))), v_hash) <> v_hash then
    insert into trail_private.signup_failures values (v_user, v_now);
    return jsonb_build_object('ok', false, 'message', 'That signup code does not match. Check it with your organizer.');
  end if;

  begin
    insert into trail.participants (user_id, display_name, enrolled_at) values (v_user, v_name, v_now);
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'message', 'Someone already uses that display name. Add an initial or department.');
  end;
  return jsonb_build_object('ok', true);
end $$;

create function trail.update_display_name(p_display_name text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_p trail.participants := trail_private.require_participant(); v_name text;
begin
  v_name := trail_private.clean_display_name(p_display_name);
  if v_name = v_p.display_name then return; end if;
  begin
    update trail.participants set display_name = v_name where user_id = v_p.user_id;
  exception when unique_violation then
    raise exception 'Someone already uses that display name. Add an initial or department.';
  end;
  insert into trail.audit_log (at, actor_id, action, before, after)
  values (trail_private.challenge_now(), v_p.user_id, 'display_name_changed',
          jsonb_build_object('display_name', v_p.display_name), jsonb_build_object('display_name', v_name));
end $$;

create function trail.get_home() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_p trail.participants := trail_private.require_participant();
  v_now timestamptz := trail_private.challenge_now();
  v_today date := trail_private.hawaii_date(v_now);
  v_first date := trail_private.first_eligible_week(v_p.enrolled_at);
  v_cfg trail.challenge_config;
  v_stop jsonb; v_report jsonb; v_latest jsonb; v_stops jsonb;
begin
  select * into v_cfg from trail.challenge_config;

  -- The stop for this week, or the first/last stop outside the season.
  select jsonb_build_object('week_start', w.week_start, 'stop_name', w.stop_name, 'prompt', w.prompt,
                            'prize_name', w.prize_name, 'stop_number', w.stop_number)
  into v_stop from trail_private.active_weeks w
  where w.week_start = least(greatest(trail_private.hawaii_week(v_now), v_cfg.launch_date), v_cfg.final_week_start);

  select jsonb_agg(jsonb_build_object('week_start', w.week_start, 'stop_name', w.stop_name) order by w.week_start)
  into v_stops from trail_private.active_weeks w;

  -- The earliest eligible week whose deadline is still ahead.
  select jsonb_build_object('week_start', w.week_start, 'stop_name', w.stop_name,
                            'opens_at', w.opens_at, 'closes_at', w.closes_at,
                            'is_open', v_now >= w.opens_at, 'report', trail_private.report_json(r))
  into v_report
  from trail_private.active_weeks w
  left join trail.weekly_reports r on r.week_start = w.week_start and r.user_id = v_p.user_id
  where w.week_start >= v_first and w.closes_at > v_now
  order by w.week_start limit 1;

  select jsonb_build_object('week_start', w.week_start, 'stop_name', w.stop_name,
                            'rank', r.rank, 'credited_steps', r.credited_steps)
  into v_latest
  from trail.week_publications pub
  join trail_private.active_weeks w on w.week_start = pub.week_start
  left join trail.published_results r on r.week_start = pub.week_start and r.user_id = v_p.user_id
  order by pub.week_start desc limit 1;

  return jsonb_build_object(
    'phase', case when v_today < v_cfg.launch_date then 'before'
                  when v_today < v_cfg.final_week_start + 7 then 'active' else 'finished' end,
    'launch_date', v_cfg.launch_date, 'finale_date', v_cfg.finale_date,
    'stop', v_stop, 'stops', v_stops, 'report_week', v_report, 'latest_published', v_latest);
end $$;

create function trail.submit_report(
  p_week_start date, p_tracked_steps integer, p_swim_minutes integer default 0, p_bike_minutes integer default 0
) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_p trail.participants := trail_private.require_participant();
  v_week record; v_now timestamptz; v_swim integer := coalesce(p_swim_minutes, 0);
  v_bike integer := coalesce(p_bike_minutes, 0); v_row trail.weekly_reports;
begin
  perform trail_private.lock_for_report();
  v_now := trail_private.challenge_now();  -- read after the lock: waiting must not extend a deadline

  select * into v_week from trail_private.active_weeks where week_start = p_week_start;
  if not found then
    raise exception 'That week is not part of the challenge.';
  end if;
  if p_week_start < trail_private.first_eligible_week(v_p.enrolled_at) then
    raise exception 'Your first eligible week is the week you signed up.';
  end if;
  if v_now < v_week.opens_at then
    raise exception 'Reporting for this week has not opened yet.';
  end if;
  if v_now >= v_week.closes_at then
    raise exception 'Reporting for this week has closed.';
  end if;
  if p_tracked_steps is null then
    raise exception 'Enter your device-tracked steps. Zero is fine.';
  end if;
  if p_tracked_steps not between 0 and 1000000 then
    raise exception 'Steps must be a whole number from 0 to 1,000,000.';
  end if;
  if v_swim not between 0 and 10080 or v_bike not between 0 and 10080 then
    raise exception 'Minutes must be a whole number from 0 to 10,080, the minutes in a week.';
  end if;

  insert into trail.weekly_reports as r
    (user_id, week_start, tracked_steps, swim_minutes, bike_minutes, submitted_at, updated_at)
  values (v_p.user_id, p_week_start, p_tracked_steps, v_swim, v_bike, v_now, v_now)
  on conflict (user_id, week_start) do update
    set tracked_steps = excluded.tracked_steps, swim_minutes = excluded.swim_minutes,
        bike_minutes = excluded.bike_minutes, updated_at = excluded.updated_at
  returning * into v_row;
  return trail_private.report_json(v_row);
end $$;

create function trail.get_progress() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_p trail.participants := trail_private.require_participant();
  v_now timestamptz := trail_private.challenge_now();
  v_first date := trail_private.first_eligible_week(v_p.enrolled_at);
  v_weeks jsonb; v_season jsonb; v_next jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object(
      'week_start', w.week_start, 'stop_name', w.stop_name, 'prize_name', w.prize_name,
      'opens_at', w.opens_at, 'closes_at', w.closes_at,
      'state', case
        when res.user_id is not null then 'published'
        when r.status = 'excluded' then 'excluded'
        when r.id is not null then 'pending'
        when v_now >= w.closes_at then 'missed'
        when v_now >= w.opens_at then 'open'
        else 'in_progress' end,
      'report', trail_private.report_json(r),
      'published', case when res.user_id is not null then jsonb_build_object(
        'credited_steps', res.credited_steps, 'rank', res.rank,
        'qualifies', trail_private.qualifies(res.credited_steps),
        'badge', trail_private.weekly_badge(res.credited_steps)) end
    ) order by w.week_start desc), '[]')
  into v_weeks
  from trail_private.active_weeks w
  left join trail.weekly_reports r on r.week_start = w.week_start and r.user_id = v_p.user_id
  left join trail.published_results res on res.week_start = w.week_start and res.user_id = v_p.user_id
  where w.week_start >= v_first and w.week_start <= trail_private.hawaii_week(v_now);

  select jsonb_build_object('total', s.total, 'rank', s.rank, 'finale_entries', s.finale_entries)
  into v_season from trail_private.season_totals() s where s.user_id = v_p.user_id;

  -- The badge to aim for next, measured from the most recent report that still counts.
  select trail_private.next_badge(r.credited_steps)
      || jsonb_build_object('week_start', r.week_start) into v_next
  from trail.weekly_reports r
  where r.user_id = v_p.user_id and r.status = 'active'
  order by r.week_start desc limit 1;

  return jsonb_build_object(
    'display_name', v_p.display_name, 'first_week', v_first, 'weeks', v_weeks, 'season', v_season,
    'has_report', exists (select 1 from trail.weekly_reports r where r.user_id = v_p.user_id and r.status = 'active'),
    'next_badge', v_next);
end $$;

-- Published standings: display name, rank, credited score and "is this me". Nothing else leaves.
create function trail.published_weeks() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform trail_private.require_member();
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'week_start', w.week_start, 'stop_name', w.stop_name, 'prompt', w.prompt, 'prize_name', w.prize_name,
      'stop_number', w.stop_number, 'published_at', pub.published_at, 'revision', pub.revision,
      'total_stops', (select count(*) from trail_private.active_weeks))
      order by w.week_start desc), '[]')
    from trail.week_publications pub join trail_private.active_weeks w using (week_start));
end $$;

create function trail.weekly_standings(p_week_start date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform trail_private.require_member();
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'rank', r.rank, 'display_name', p.display_name, 'credited_steps', r.credited_steps,
      'is_me', r.user_id = auth.uid()) order by r.rank, lower(p.display_name)), '[]')
    from trail.published_results r join trail.participants p using (user_id)
    where r.week_start = p_week_start);
end $$;

create function trail.season_standings() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform trail_private.require_member();
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'rank', s.rank, 'display_name', p.display_name, 'credited_steps', s.total,
      'is_me', s.user_id = auth.uid()) order by s.rank, lower(p.display_name)), '[]')
    from trail_private.season_totals() s join trail.participants p using (user_id));
end $$;

revoke all on all functions in schema trail, trail_private from public, anon, authenticated;
grant execute on function trail_private.is_organizer(), trail_private.is_member() to authenticated;
grant execute on function
  trail.get_me(), trail.enroll(text, text), trail.update_display_name(text), trail.get_home(),
  trail.submit_report(date, integer, integer, integer), trail.get_progress(),
  trail.published_weeks(), trail.weekly_standings(date), trail.season_standings()
to authenticated;

insert into trail_private.schema_migrations (version) values ('20261223000200');
