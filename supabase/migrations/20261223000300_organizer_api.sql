-- Organizer RPCs: review, corrections, publishing, prize pools and awards.
-- Every function starts with trail_private.require_organizer(); hiding a page is never the control.

create function trail_private.require_organizer() returns uuid
language plpgsql stable set search_path = '' as $$
begin
  perform trail_private.require_user();
  if not trail_private.is_organizer() then
    raise exception 'Organizer access is required.' using errcode = '42501';
  end if;
  return auth.uid();
end $$;

create function trail_private.require_reason(p_reason text) returns text
language plpgsql immutable set search_path = '' as $$
begin
  if length(btrim(coalesce(p_reason, ''))) not between 3 and 500 then
    raise exception 'Add a short reason (3 to 500 characters).';
  end if;
  return btrim(p_reason);
end $$;

create function trail_private.audit(
  p_actor uuid, p_action text, p_week date, p_report uuid, p_reason text, p_before jsonb, p_after jsonb
) returns void
language sql volatile set search_path = '' as $$
  insert into trail.audit_log (at, actor_id, action, week_start, report_id, reason, before, after)
  values (trail_private.challenge_now(), p_actor, p_action, p_week, p_report, p_reason, p_before, p_after)
$$;

create function trail_private.audit_totals(r trail.weekly_reports) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object('tracked_steps', r.tracked_steps, 'swim_minutes', r.swim_minutes,
    'bike_minutes', r.bike_minutes, 'credited_steps', r.credited_steps, 'status', r.status)
$$;

-- Reports whose reviewed state differs from the published snapshot.
create function trail_private.unpublished_changes(p_week date) returns integer
language sql stable set search_path = '' as $$
  select count(*)::integer
  from (select user_id, credited_steps from trail.weekly_reports
        where week_start = p_week and status = 'active') r
  full join (select user_id, credited_steps from trail.published_results
             where week_start = p_week) p using (user_id)
  where r.credited_steps is distinct from p.credited_steps
$$;

create function trail_private.active_week(p_week date) returns trail_private.active_weeks
language plpgsql stable set search_path = '' as $$
declare v trail_private.active_weeks;
begin
  select * into v from trail_private.active_weeks where week_start = p_week;
  if v.week_start is null then
    raise exception 'That week is not part of the challenge.';
  end if;
  return v;
end $$;

create function trail_private.revision(p_week date) returns integer
language sql stable set search_path = '' as
$$ select coalesce((select revision from trail.week_publications where week_start = p_week), 0) $$;

create function trail_private.award_json(a trail.awards) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', a.id, 'winner_id', a.winner_id, 'winner_name', a.winner_name,
    'winner_email', (select u.email from auth.users u where u.id = a.winner_id),
    'prize_awarded', a.prize_awarded, 'reference_value_usd', a.reference_value_usd,
    'note', a.note, 'status', a.status, 'recorded_at', a.recorded_at,
    'voided_at', a.voided_at, 'void_reason', a.void_reason)
  where a.id is not null
$$;

-- ---------------------------------------------------------------------------
-- Pools
-- ---------------------------------------------------------------------------

-- Qualifiers for one weekly drawing. First preference goes to people who have yet to win
-- this prize type; if everyone has, all qualifiers are in.
create function trail_private.weekly_pool(p_week date)
returns table (user_id uuid, credited_steps integer, prior_win boolean, in_pool boolean)
language sql stable set search_path = '' as $$
  with qualifiers as (
    select r.user_id, r.credited_steps, exists (
      select 1 from trail.awards a
      where a.slot = 'weekly' and a.status = 'verified' and a.winner_id = r.user_id
        and a.prize_type = w.prize_type and a.week_start <> p_week) as prior_win
    from trail.published_results r join trail.trail_weeks w using (week_start)
    where r.week_start = p_week and w.prize_type is not null and trail_private.qualifies(r.credited_steps)
  )
  select q.user_id, q.credited_steps, q.prior_win, not q.prior_win or bool_and(q.prior_win) over ()
  from qualifiers q
$$;

create function trail_private.standing_award(p_slot trail.award_slot, p_week date) returns trail.awards
language sql stable set search_path = '' as $$
  select * from trail.awards
  where slot = p_slot and week_start is not distinct from p_week and status = 'verified'
$$;

-- Weighted consistency drawing. Empty until the top-total certificate is recorded, because
-- that winner has to be left out. Falls back to anyone with a published report, one ticket each.
create function trail_private.finale_drawing_pool()
returns table (user_id uuid, total bigint, tickets integer, fallback boolean)
language sql stable set search_path = '' as $$
  with others as (
    select s.user_id, s.total, s.finale_entries
    from trail_private.season_totals() s
    join trail.awards a on a.slot = 'trilogy_top' and a.status = 'verified' and a.winner_id <> s.user_id
  ), basis as (select not exists (select 1 from others where finale_entries > 0) as fallback)
  select o.user_id, o.total, case when b.fallback then 1 else o.finale_entries end, b.fallback
  from others o cross join basis b
  where b.fallback or o.finale_entries > 0
$$;

create function trail_private.weekly_pool_json(p_week date) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('user_id', p.user_id, 'display_name', n.display_name,
      'credited_steps', p.credited_steps, 'prior_win', p.prior_win, 'in_pool', p.in_pool, 'tickets', 1)
      order by p.in_pool desc, lower(n.display_name)), '[]')
  from trail_private.weekly_pool(p_week) p join trail.participants n using (user_id)
$$;

create function trail_private.finale_leaders_json() returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('user_id', s.user_id, 'display_name', n.display_name,
      'credited_steps', s.total, 'in_pool', true, 'tickets', 1) order by lower(n.display_name)), '[]')
  from trail_private.season_totals() s join trail.participants n using (user_id) where s.rank = 1
$$;

create function trail_private.finale_drawing_json() returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('user_id', p.user_id, 'display_name', n.display_name,
      'credited_steps', p.total, 'in_pool', true, 'tickets', p.tickets, 'fallback', p.fallback)
      order by p.tickets desc, lower(n.display_name)), '[]')
  from trail_private.finale_drawing_pool() p join trail.participants n using (user_id)
$$;

-- ---------------------------------------------------------------------------
-- Review and publish
-- ---------------------------------------------------------------------------

create function trail.org_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_now timestamptz := trail_private.challenge_now();
begin
  perform trail_private.require_organizer();
  return jsonb_build_object(
    'launch_date', (select launch_date from trail.challenge_config),
    'launch_locked', exists (select 1 from trail.weekly_reports) or exists (select 1 from trail.week_publications),
    'signup_code_set', exists (select 1 from trail_private.signup_code),
    'participants', (select count(*) from trail.participants),
    'weeks', (select jsonb_agg(jsonb_build_object(
        'week_start', w.week_start, 'stop_name', w.stop_name, 'stop_number', w.stop_number,
        'prize_name', w.prize_name, 'opens_at', w.opens_at, 'closes_at', w.closes_at,
        'state', case when pub.week_start is not null then 'published'
                      when v_now >= w.closes_at then 'ready'
                      when v_now >= w.opens_at then 'reporting'
                      when trail_private.hawaii_week(v_now) = w.week_start then 'current'
                      else 'upcoming' end,
        'reports', (select count(*) from trail.weekly_reports r where r.week_start = w.week_start),
        'revision', coalesce(pub.revision, 0), 'published_at', pub.published_at,
        'unpublished_changes', case when pub.week_start is null then 0
                                    else trail_private.unpublished_changes(w.week_start) end,
        'award', (select a.winner_name from trail.awards a
                  where a.slot = 'weekly' and a.week_start = w.week_start and a.status = 'verified')
      ) order by w.week_start)
      from trail_private.active_weeks w left join trail.week_publications pub using (week_start)));
end $$;

create function trail.org_week(p_week_start date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_week trail_private.active_weeks; v_now timestamptz := trail_private.challenge_now(); v_award trail.awards;
begin
  perform trail_private.require_organizer();
  v_week := trail_private.active_week(p_week_start);
  v_award := trail_private.standing_award('weekly', p_week_start);
  return jsonb_build_object(
    'week_start', v_week.week_start, 'stop_name', v_week.stop_name, 'stop_number', v_week.stop_number,
    'prize_name', v_week.prize_name, 'prize_type', v_week.prize_type,
    'opens_at', v_week.opens_at, 'closes_at', v_week.closes_at, 'closed', v_now >= v_week.closes_at,
    'revision', trail_private.revision(p_week_start),
    'published_at', (select published_at from trail.week_publications where week_start = p_week_start),
    'unpublished_changes', trail_private.unpublished_changes(p_week_start),
    'eligible_participants', (select count(*) from trail.participants
      where trail_private.first_eligible_week(enrolled_at) <= p_week_start),
    'reports', (select coalesce(jsonb_agg(trail_private.report_json(r) || jsonb_build_object(
          'id', r.id, 'display_name', p.display_name, 'email', u.email, 'original', r.original,
          'published_credited_steps', res.credited_steps, 'published_rank', res.rank)
          order by r.credited_steps desc, lower(p.display_name)), '[]')
        from trail.weekly_reports r
        join trail.participants p using (user_id)
        join auth.users u on u.id = r.user_id
        left join trail.published_results res on res.report_id = r.id
        where r.week_start = p_week_start),
    'audit', (select coalesce(jsonb_agg(jsonb_build_object(
          'id', l.id, 'at', l.at, 'action', l.action, 'reason', l.reason, 'before', l.before, 'after', l.after,
          'actor', coalesce(ap.display_name, au.email, 'Removed account'),
          'participant', rp.display_name) order by l.id desc), '[]')
        from trail.audit_log l
        left join auth.users au on au.id = l.actor_id
        left join trail.participants ap on ap.user_id = l.actor_id
        left join trail.weekly_reports r on r.id = l.report_id
        left join trail.participants rp on rp.user_id = r.user_id
        where l.week_start = p_week_start),
    -- Once an award stands, show the pool it was drawn from rather than recomputing it.
    'pool', case when v_award.id is not null then v_award.pool else trail_private.weekly_pool_json(p_week_start) end,
    'award', trail_private.award_json(v_award),
    'voided_awards', (select coalesce(jsonb_agg(trail_private.award_json(a) order by a.recorded_at desc), '[]')
      from trail.awards a where a.slot = 'weekly' and a.week_start = p_week_start and a.status = 'voided'));
end $$;

create function trail_private.report_for_review(p_report uuid) returns trail.weekly_reports
language plpgsql volatile set search_path = '' as $$
declare v trail.weekly_reports;
begin
  select * into v from trail.weekly_reports where id = p_report for update;
  if v.id is null then raise exception 'That report no longer exists.'; end if;
  if trail_private.challenge_now() < trail_private.report_closes_at(v.week_start) then
    raise exception 'Review starts after the reporting deadline. Until then the participant can still edit this report.';
  end if;
  return v;
end $$;

create function trail.org_correct_report(
  p_report_id uuid, p_tracked_steps integer, p_swim_minutes integer, p_bike_minutes integer, p_reason text
) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_actor uuid := trail_private.require_organizer(); v_old trail.weekly_reports; v_new trail.weekly_reports;
  v_reason text := trail_private.require_reason(p_reason);
begin
  perform trail_private.lock_for_organizer();
  v_old := trail_private.report_for_review(p_report_id);
  if p_tracked_steps is null or p_tracked_steps not between 0 and 1000000
     or coalesce(p_swim_minutes, 0) not between 0 and 10080 or coalesce(p_bike_minutes, 0) not between 0 and 10080 then
    raise exception 'Enter whole numbers: steps up to 1,000,000 and minutes up to 10,080.';
  end if;
  if (v_old.tracked_steps, v_old.swim_minutes, v_old.bike_minutes)
     = (p_tracked_steps, coalesce(p_swim_minutes, 0), coalesce(p_bike_minutes, 0)) then
    return;  -- nothing to change, including a repeated request
  end if;
  update trail.weekly_reports set
    tracked_steps = p_tracked_steps, swim_minutes = coalesce(p_swim_minutes, 0),
    bike_minutes = coalesce(p_bike_minutes, 0), updated_at = trail_private.challenge_now(),
    original = coalesce(original, trail_private.audit_totals(v_old) - 'status')
  where id = p_report_id returning * into v_new;
  perform trail_private.audit(v_actor, 'report_corrected', v_old.week_start, v_old.id, v_reason,
    trail_private.audit_totals(v_old), trail_private.audit_totals(v_new));
end $$;

create function trail.org_set_report_status(p_report_id uuid, p_status trail.report_status, p_reason text)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_actor uuid := trail_private.require_organizer(); v_old trail.weekly_reports; v_new trail.weekly_reports;
  v_reason text := trail_private.require_reason(p_reason);
begin
  perform trail_private.lock_for_organizer();
  v_old := trail_private.report_for_review(p_report_id);
  if p_status is null then raise exception 'Choose a status.'; end if;
  if v_old.status = p_status then return; end if;
  update trail.weekly_reports set status = p_status, updated_at = trail_private.challenge_now()
  where id = p_report_id returning * into v_new;
  perform trail_private.audit(v_actor, case p_status when 'excluded' then 'report_excluded' else 'report_restored' end,
    v_old.week_start, v_old.id, v_reason, trail_private.audit_totals(v_old), trail_private.audit_totals(v_new));
end $$;

-- p_expected_revision is the revision the organizer was looking at (0 = not yet published).
-- A retry or a stale tab carries an old revision and changes nothing. Republishing needs a reason.
create function trail.publish_week(p_week_start date, p_expected_revision integer, p_reason text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := trail_private.require_organizer();
  v_week trail_private.active_weeks; v_now timestamptz; v_revision integer; v_reason text; v_before jsonb; v_count integer;
begin
  perform trail_private.lock_for_organizer();
  v_now := trail_private.challenge_now();
  v_week := trail_private.active_week(p_week_start);
  if v_now < v_week.closes_at then
    raise exception 'This week can be published once reporting closes.';
  end if;
  v_revision := trail_private.revision(p_week_start);
  if p_expected_revision is distinct from v_revision then
    return jsonb_build_object('changed', false, 'revision', v_revision);
  end if;
  if v_revision > 0 then
    v_reason := trail_private.require_reason(p_reason);
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('user_id', user_id, 'credited_steps', credited_steps, 'rank', rank)
                            order by rank), '[]')
  into v_before from trail.published_results where week_start = p_week_start;

  insert into trail.week_publications as w (week_start, revision, first_published_at, published_at, published_by)
  values (p_week_start, 1, v_now, v_now, v_actor)
  on conflict (week_start) do update
    set revision = w.revision + 1, published_at = excluded.published_at, published_by = excluded.published_by;
  delete from trail.published_results where week_start = p_week_start;
  insert into trail.published_results (week_start, user_id, report_id, credited_steps, rank)
  select week_start, user_id, id, credited_steps, rank() over (order by credited_steps desc)
  from trail.weekly_reports where week_start = p_week_start and status = 'active';
  get diagnostics v_count = row_count;

  perform trail_private.audit(v_actor, case when v_revision = 0 then 'week_published' else 'week_republished' end,
    p_week_start, null, v_reason,
    case when v_revision > 0 then jsonb_build_object('revision', v_revision, 'results', v_before) end,
    jsonb_build_object('revision', v_revision + 1, 'results_count', v_count));
  return jsonb_build_object('changed', true, 'revision', v_revision + 1, 'results', v_count);
end $$;

-- ---------------------------------------------------------------------------
-- Finale and awards
-- ---------------------------------------------------------------------------

create function trail_private.finale_blockers() returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('week_start', w.week_start, 'stop_name', w.stop_name,
      'published', trail_private.revision(w.week_start) > 0) order by w.week_start), '[]')
  from trail_private.active_weeks w
  where trail_private.revision(w.week_start) = 0 or trail_private.unpublished_changes(w.week_start) > 0
$$;

create function trail.org_finale() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_top trail.awards := trail_private.standing_award('trilogy_top', null);
  v_draw trail.awards := trail_private.standing_award('trilogy_drawing', null);
begin
  perform trail_private.require_organizer();
  return jsonb_build_object(
    'finale_date', (select finale_date from trail.challenge_config),
    'blockers', trail_private.finale_blockers(),
    'leaders', case when v_top.id is not null then v_top.pool else trail_private.finale_leaders_json() end,
    'top_award', trail_private.award_json(v_top),
    'drawing_pool', case when v_draw.id is not null then v_draw.pool else trail_private.finale_drawing_json() end,
    'drawing_award', trail_private.award_json(v_draw),
    'voided_awards', (select coalesce(jsonb_agg(trail_private.award_json(a) || jsonb_build_object('slot', a.slot)
        order by a.recorded_at desc), '[]')
      from trail.awards a where a.slot <> 'weekly' and a.status = 'voided'),
    'ticket_counts', (select coalesce(jsonb_agg(jsonb_build_object('user_id', s.user_id,
        'display_name', p.display_name, 'credited_steps', s.total, 'rank', s.rank,
        'qualified_weeks', s.qualified_weeks, 'tickets', s.finale_entries)
        order by s.rank, lower(p.display_name)), '[]')
      from trail_private.season_totals() s join trail.participants p using (user_id)));
end $$;

create function trail.org_record_award(
  p_slot trail.award_slot, p_winner_id uuid, p_prize_awarded text, p_verified boolean,
  p_week_start date default null, p_note text default null
) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := trail_private.require_organizer();
  v_now timestamptz; v_week trail_private.active_weeks; v_standing trail.awards; v_pool jsonb; v_id uuid;
begin
  if p_slot is null or p_winner_id is null then raise exception 'Choose a winner from the pool.'; end if;
  if (p_slot = 'weekly') <> (p_week_start is not null) then raise exception 'Choose the week for a weekly prize.'; end if;
  if p_verified is not true then
    raise exception 'Confirm that you checked the winner''s tracker summary or activity log.';
  end if;
  if length(btrim(coalesce(p_prize_awarded, ''))) not between 1 and 160 then
    raise exception 'Enter the prize that was awarded.';
  end if;

  perform trail_private.lock_for_organizer();
  v_now := trail_private.challenge_now();
  v_standing := trail_private.standing_award(p_slot, p_week_start);
  if v_standing.id is not null then
    if v_standing.winner_id = p_winner_id then return v_standing.id; end if;
    raise exception 'A winner is already recorded. Void that award before recording a different one.';
  end if;

  if p_slot = 'weekly' then
    v_week := trail_private.active_week(p_week_start);
    if v_week.prize_type is null then raise exception 'This week has no scheduled prize.'; end if;
    if trail_private.revision(p_week_start) = 0 then raise exception 'Publish this week before recording a winner.'; end if;
    if trail_private.unpublished_changes(p_week_start) > 0 then
      raise exception 'This week has corrections that are not published. Republish it first.';
    end if;
    v_pool := trail_private.weekly_pool_json(p_week_start);
  else
    if jsonb_array_length(trail_private.finale_blockers()) > 0 then
      raise exception 'Publish every week, including any corrections, before awarding the certificates.';
    end if;
    if p_slot = 'trilogy_drawing' and (trail_private.standing_award('trilogy_top', null)).id is null then
      raise exception 'Record the highest-total certificate first. Its winner is left out of this drawing.';
    end if;
    v_pool := case p_slot when 'trilogy_top' then trail_private.finale_leaders_json() else trail_private.finale_drawing_json() end;
  end if;

  if not exists (select 1 from jsonb_array_elements(v_pool) e
                 where (e->>'user_id')::uuid = p_winner_id and (e->>'in_pool')::boolean) then
    raise exception 'That person is not in the eligible pool for this prize.';
  end if;

  insert into trail.awards (slot, week_start, prize_type, prize_awarded, reference_value_usd, winner_id, winner_name,
                             pool, note, recorded_by, recorded_at)
  values (p_slot, p_week_start, v_week.prize_type, btrim(p_prize_awarded),
          case when p_slot <> 'weekly' then 277 end, p_winner_id,
          (select display_name from trail.participants where user_id = p_winner_id),
          v_pool, nullif(btrim(coalesce(p_note, '')), ''), v_actor, v_now)
  returning id into v_id;
  perform trail_private.audit(v_actor, 'award_recorded', p_week_start, null, null, null,
    jsonb_build_object('award_id', v_id, 'slot', p_slot, 'winner_id', p_winner_id, 'prize_awarded', btrim(p_prize_awarded)));
  return v_id;
end $$;

create function trail.org_void_award(p_award_id uuid, p_reason text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_actor uuid := trail_private.require_organizer(); v_reason text := trail_private.require_reason(p_reason); v trail.awards;
begin
  perform trail_private.lock_for_organizer();
  select * into v from trail.awards where id = p_award_id;
  if v.id is null then raise exception 'That award no longer exists.'; end if;
  if v.status = 'voided' then return; end if;
  if v.slot = 'trilogy_top' and (trail_private.standing_award('trilogy_drawing', null)).id is not null then
    raise exception 'Void the consistency drawing first. Its pool depended on this winner.';
  end if;
  update trail.awards set status = 'voided', voided_by = v_actor, voided_at = trail_private.challenge_now(), void_reason = v_reason
  where id = p_award_id;
  perform trail_private.audit(v_actor, 'award_voided', v.week_start, null, v_reason,
    jsonb_build_object('award_id', v.id, 'slot', v.slot, 'winner_id', v.winner_id, 'prize_awarded', v.prize_awarded),
    jsonb_build_object('status', 'voided'));
end $$;

-- ---------------------------------------------------------------------------
-- Settings
-- ---------------------------------------------------------------------------

create function trail.org_set_launch_date(p_launch_date date) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_actor uuid := trail_private.require_organizer(); v_old date;
begin
  perform trail_private.lock_for_organizer();
  if p_launch_date is null or p_launch_date not in ('2027-01-04', '2027-01-11') then
    raise exception 'Choose January 4 or January 11, 2027.';
  end if;
  select launch_date into v_old from trail.challenge_config;
  if v_old = p_launch_date then return; end if;
  if exists (select 1 from trail.weekly_reports) or exists (select 1 from trail.week_publications) then
    raise exception 'The launch date is locked once reports have been submitted.';
  end if;
  update trail.challenge_config set launch_date = p_launch_date, updated_at = trail_private.challenge_now() where id;
  perform trail_private.audit(v_actor, 'launch_date_changed', null, null, null,
    jsonb_build_object('launch_date', v_old), jsonb_build_object('launch_date', p_launch_date));
end $$;

create function trail.org_set_signup_code(p_code text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_actor uuid := trail_private.require_organizer();
begin
  perform trail_private.set_signup_code(p_code);
  perform trail_private.audit(v_actor, 'signup_code_changed', null, null, null, null, null);
end $$;

create function trail.org_update_trail_week(
  p_week_start date, p_stop_name text, p_prompt text,
  p_prize_name text default null, p_prize_type trail.prize_type default null
) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_actor uuid := trail_private.require_organizer(); v_old trail.trail_weeks; v_new trail.trail_weeks;
  v_prize text := nullif(btrim(coalesce(p_prize_name, '')), '');
begin
  perform trail_private.lock_for_organizer();
  select * into v_old from trail.trail_weeks where week_start = p_week_start;
  if v_old.week_start is null then raise exception 'That week is not part of the challenge.'; end if;
  if length(btrim(coalesce(p_stop_name, ''))) not between 1 and 80
     or length(btrim(coalesce(p_prompt, ''))) not between 1 and 240 or length(v_prize) > 120 then
    raise exception 'Enter a stop name (up to 80 characters), a prompt (up to 240) and, optionally, a prize (up to 120).';
  end if;
  if (v_prize is null) <> (p_prize_type is null) then
    raise exception 'A prize needs both a name and a type. Leave both empty for no prize.';
  end if;
  if p_prize_type is distinct from v_old.prize_type
     and (trail_private.standing_award('weekly', p_week_start)).id is not null then
    raise exception 'A winner is recorded for this week, so its prize type is locked.';
  end if;
  update trail.trail_weeks set stop_name = btrim(p_stop_name), prompt = btrim(p_prompt), prize_name = v_prize,
    prize_type = p_prize_type, updated_at = trail_private.challenge_now()
  where week_start = p_week_start returning * into v_new;
  if to_jsonb(v_old) - 'updated_at' <> to_jsonb(v_new) - 'updated_at' then
    perform trail_private.audit(v_actor, 'trail_content_changed', p_week_start, null, null,
      to_jsonb(v_old) - 'updated_at', to_jsonb(v_new) - 'updated_at');
  end if;
end $$;

revoke all on all functions in schema trail, trail_private from public, anon, authenticated;
grant execute on function trail_private.is_organizer(), trail_private.is_member() to authenticated;
-- Functions are executable by PUBLIC when created, so revoke everything and list what is allowed.
grant execute on function
  trail.get_me(), trail.enroll(text, text), trail.update_display_name(text), trail.get_home(),
  trail.submit_report(date, integer, integer, integer), trail.get_progress(),
  trail.published_weeks(), trail.weekly_standings(date), trail.season_standings(),
  trail.org_overview(), trail.org_week(date),
  trail.org_correct_report(uuid, integer, integer, integer, text),
  trail.org_set_report_status(uuid, trail.report_status, text),
  trail.publish_week(date, integer, text), trail.org_finale(),
  trail.org_record_award(trail.award_slot, uuid, text, boolean, date, text),
  trail.org_void_award(uuid, text), trail.org_set_launch_date(date), trail.org_set_signup_code(text),
  trail.org_update_trail_week(date, text, text, text, trail.prize_type)
to authenticated;

insert into trail_private.schema_migrations (version) values ('20261223000300');
