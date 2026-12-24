-- Finale entries now follow the weekly tiers: 1, 2 or 3 per published week at 35,000, 60,000 or
-- 90,000 credited steps, in all 12 weeks and with no season cap. Prize weeks give the same number
-- of entries in that week's drawing, so one count serves both.
--
-- Counts are still derived from published scores, so nothing is stored or needs recalculating.

-- As before, adding up each week's entries instead of counting qualified weeks up to six.
create or replace function trail_private.season_totals()
returns table (user_id uuid, total bigint, rank integer, qualified_weeks bigint, finale_entries integer)
language sql stable set search_path = '' as $$
  select p.user_id, sum(p.credited_steps),
         (rank() over (order by sum(p.credited_steps) desc))::integer,
         count(*) filter (where trail_private.qualifies(p.credited_steps)),
         sum(trail_private.weekly_entries(p.credited_steps))::integer
  from trail.published_results p
  group by p.user_id
$$;

drop function trail_private.finale_entries(bigint);

-- As before, plus "entries".
create or replace function trail_private.report_json(r trail.weekly_reports) returns jsonb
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
    'entries', trail_private.weekly_entries(r.credited_steps),
    'next_badge', trail_private.next_badge(r.credited_steps),
    'status', r.status,
    'adjusted', r.original is not null,
    'submitted_at', r.submitted_at,
    'updated_at', r.updated_at)
  where r.id is not null
$$;

-- The count applies to every week now, not only prize drawings.
alter function trail_private.drawing_json(bigint, boolean) rename to entries_json;

-- As before, with "entries" on every counted week in place of "drawing" on prize weeks.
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
      'entries', case
        when res.user_id is not null then trail_private.entries_json(res.credited_steps, false)
        when r.status = 'active' then trail_private.entries_json(r.credited_steps, true) end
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

insert into trail_private.schema_migrations (version) values ('20261224000200');
