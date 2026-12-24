-- Tiered entries for the weekly prize drawings: 1, 2 or 3 by published credited steps.
--
-- Who is in the pool does not change, and neither do the finale entries. Counts are derived
-- from the published score each time, so nothing is stored and republishing cannot add entries.

-- Built on the existing qualifying and badge rules, so each threshold keeps one definition.
create function trail_private.weekly_entries(credited bigint) returns integer
language sql immutable set search_path = '' as $$
  select case trail_private.weekly_badge(credited)
    when 'stretch' then 3
    when 'milestone' then 2
    else trail_private.qualifies(credited)::integer end
$$;

-- One person's entries for a prize week. "remaining" is null at the top tier.
create function trail_private.drawing_json(credited bigint, estimated boolean) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'entries', trail_private.weekly_entries(credited),
    'estimated', estimated,
    'remaining', case when trail_private.qualifies(credited)
      then (trail_private.next_badge(credited) ->> 'remaining')::integer
      else 35000 - credited end)
$$;

-- As before, with the tiered ticket count in place of 1.
create or replace function trail_private.weekly_pool_json(p_week date) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('user_id', p.user_id, 'display_name', n.display_name,
      'credited_steps', p.credited_steps, 'prior_win', p.prior_win, 'in_pool', p.in_pool,
      'tickets', trail_private.weekly_entries(p.credited_steps))
      order by p.in_pool desc, lower(n.display_name)), '[]')
  from trail_private.weekly_pool(p_week) p join trail.participants n using (user_id)
$$;

-- As before, plus "drawing" on each week.
create or replace function trail.get_progress() returns jsonb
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
        'badge', trail_private.weekly_badge(res.credited_steps)) end,
      -- The published score decides. A report still waiting to be published gives an estimate.
      'drawing', case
        when w.prize_type is null then null
        when res.user_id is not null then trail_private.drawing_json(res.credited_steps, false)
        when r.status = 'active' then trail_private.drawing_json(r.credited_steps, true) end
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

revoke all on function trail_private.weekly_entries(bigint), trail_private.drawing_json(bigint, boolean)
from public, anon, authenticated;

insert into trail_private.schema_migrations (version) values ('20261224000100');
