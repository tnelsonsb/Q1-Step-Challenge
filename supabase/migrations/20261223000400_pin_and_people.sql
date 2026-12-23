-- Sign-in with email and PIN, and the organizer's People page.
--
-- The app sends no email, so an address is only what the person typed. Organizer accounts
-- therefore get a generated password, and organizers handle forgotten PINs and mistakes.

alter table trail.participants add column removed_at timestamptz;

-- ---------------------------------------------------------------------------
-- Identity
-- ---------------------------------------------------------------------------

-- Signing someone out leaves their access token valid for up to an hour, so organizer
-- access also requires that the session behind the token still exists.
create or replace function trail_private.is_organizer() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from trail_private.organizers where user_id = (select auth.uid()))
     and (auth.jwt() ->> 'session_id' is null
          or exists (select 1 from auth.sessions where id = (auth.jwt() ->> 'session_id')::uuid))
$$;

create or replace function trail_private.is_member() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from trail.participants where user_id = (select auth.uid()) and removed_at is null)
      or trail_private.is_organizer()
$$;

create or replace function trail_private.require_participant() returns trail.participants
language plpgsql stable set search_path = '' as $$
declare v trail.participants;
begin
  select * into v from trail.participants where user_id = trail_private.require_user();
  if v.user_id is null then
    raise exception 'Join the challenge first.' using errcode = '42501';
  end if;
  if v.removed_at is not null then
    raise exception 'An organizer removed this account from the challenge.' using errcode = '42501';
  end if;
  return v;
end $$;

create or replace function trail.get_me() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := trail_private.require_user(); v_p trail.participants;
begin
  select * into v_p from trail.participants where user_id = v_user;
  return jsonb_build_object(
    'enrolled', v_p.user_id is not null and v_p.removed_at is null,
    'removed', v_p.removed_at is not null,
    'display_name', v_p.display_name,
    'enrolled_at', v_p.enrolled_at,
    'is_organizer', trail_private.is_organizer(),
    'registration_open', trail_private.challenge_now() < trail_private.registration_closes_at(),
    'registration_closes_at', trail_private.registration_closes_at());
end $$;

create or replace function trail.enroll(p_display_name text, p_code text) returns jsonb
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
    raise exception 'This account is not active. Contact your organizer.';
  end if;
  if exists (select 1 from trail.participants where user_id = v_user and removed_at is not null) then
    return jsonb_build_object('ok', false, 'message', 'An organizer removed this account from the challenge. Contact them to rejoin.');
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

-- ---------------------------------------------------------------------------
-- PINs and passwords
-- ---------------------------------------------------------------------------

-- Six digits, not all the same and not a straight run such as 123456 or 987654.
create function trail_private.pin_ok(p_pin text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(p_pin ~ '^[0-9]{6}$' and p_pin !~ '^(.)\1*$'
    and position(p_pin in '01234567890') = 0 and position(p_pin in '09876543210') = 0, false)
$$;

create function trail_private.set_secret(p_user uuid, p_secret text) returns void
language sql volatile set search_path = '' as $$
  update auth.users set encrypted_password = extensions.crypt(p_secret, extensions.gen_salt('bf', 10)), updated_at = now()
  where id = p_user
$$;

-- Returns a new password each time, and signs the account out everywhere. Run it again if the
-- password is lost. It is generated so that a guessable PIN never opens the organizer pages.
create or replace function trail_private.grant_organizer(p_email text) returns text
language plpgsql set search_path = '' as $$
declare v_id uuid; v_password text;
begin
  select id into v_id from auth.users
  where lower(email) = lower(btrim(p_email)) and email_confirmed_at is not null;
  if v_id is null then
    raise exception 'No account for %. Create it on the site first, then retry.', p_email;
  end if;
  v_password := btrim(regexp_replace(encode(extensions.gen_random_bytes(10), 'hex'), '(.{4})', '\1-', 'g'), '-');
  perform trail_private.set_secret(v_id, v_password);
  delete from auth.sessions where user_id = v_id;
  insert into trail_private.organizers (user_id) values (v_id) on conflict do nothing;
  return 'Organizer access granted. Password: ' || v_password;
end $$;

-- Returns {ok, message} like enroll.
create function trail.change_pin(p_current text, p_new text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_p trail.participants := trail_private.require_participant();
begin
  if trail_private.is_organizer() then
    raise exception 'Organizer accounts use a long password instead of a PIN.';
  end if;
  if not trail_private.pin_ok(p_new) then
    return jsonb_build_object('ok', false, 'message', 'Choose 6 digits that are not all the same or in a row, like 123456.');
  end if;
  perform 1 from auth.users where id = v_p.user_id
    and encrypted_password = extensions.crypt(coalesce(p_current, ''), encrypted_password);
  if not found then
    return jsonb_build_object('ok', false, 'message', 'Your current PIN does not match.');
  end if;
  perform trail_private.set_secret(v_p.user_id, p_new);
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------------------
-- People
-- ---------------------------------------------------------------------------

create function trail.org_people() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform trail_private.require_organizer();
  return jsonb_build_object(
    'people', (select coalesce(jsonb_agg(jsonb_build_object(
        'user_id', p.user_id, 'display_name', p.display_name, 'email', u.email,
        'enrolled_at', p.enrolled_at, 'removed_at', p.removed_at,
        'is_organizer', exists (select 1 from trail_private.organizers o where o.user_id = p.user_id),
        'reports', (select count(*) from trail.weekly_reports r where r.user_id = p.user_id))
        order by lower(p.display_name)), '[]')
      from trail.participants p join auth.users u on u.id = p.user_id),
    -- Accounts that stopped before entering the signup code, or that hold someone else's address.
    'not_joined', (select coalesce(jsonb_agg(jsonb_build_object(
        'user_id', u.id, 'email', u.email, 'created_at', u.created_at) order by lower(u.email)), '[]')
      from auth.users u
      where not exists (select 1 from trail.participants p where p.user_id = u.id)
        and not exists (select 1 from trail_private.organizers o where o.user_id = u.id)));
end $$;

create function trail_private.require_person(p_user uuid) returns trail.participants
language plpgsql volatile set search_path = '' as $$
declare v trail.participants;
begin
  select * into v from trail.participants where user_id = p_user for update;
  if v.user_id is null then raise exception 'That person is no longer in the challenge.'; end if;
  return v;
end $$;

-- The PIN is returned once and never stored in readable form, including in the audit log.
create function trail.org_reset_pin(p_user_id uuid) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare v_actor uuid := trail_private.require_organizer(); v_p trail.participants; v_pin text;
begin
  v_p := trail_private.require_person(p_user_id);
  if exists (select 1 from trail_private.organizers where user_id = p_user_id) then
    raise exception 'Organizer accounts use a long password. Run grant_organizer again to replace it.';
  end if;
  loop
    v_pin := lpad(((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint) % 1000000)::text, 6, '0');
    exit when trail_private.pin_ok(v_pin);
  end loop;
  perform trail_private.set_secret(p_user_id, v_pin);
  delete from auth.sessions where user_id = p_user_id;
  perform trail_private.audit(v_actor, 'pin_reset', null, null, null, null,
    jsonb_build_object('user_id', p_user_id, 'display_name', v_p.display_name));
  return v_pin;
end $$;

create function trail.org_rename_person(p_user_id uuid, p_display_name text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_actor uuid := trail_private.require_organizer(); v_p trail.participants; v_name text;
begin
  v_p := trail_private.require_person(p_user_id);
  v_name := trail_private.clean_display_name(p_display_name);
  if v_name = v_p.display_name then return; end if;
  begin
    update trail.participants set display_name = v_name where user_id = p_user_id;
  exception when unique_violation then
    raise exception 'Someone already uses that display name. Add an initial or department.';
  end;
  perform trail_private.audit(v_actor, 'display_name_changed', null, null, null,
    jsonb_build_object('user_id', p_user_id, 'display_name', v_p.display_name), jsonb_build_object('display_name', v_name));
end $$;

-- With no reports or awards the account is deleted, which frees the email address. Otherwise the
-- record is kept: access ends, reports are excluded, and published weeks wait for a republish.
create function trail.org_remove_person(p_user_id uuid, p_reason text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_actor uuid := trail_private.require_organizer(); v_reason text := trail_private.require_reason(p_reason);
  v_p trail.participants; v_email text; v_old trail.weekly_reports; v_new trail.weekly_reports; v_deleted boolean;
begin
  perform trail_private.lock_for_organizer();
  select email into v_email from auth.users where id = p_user_id;
  if not found then raise exception 'That account no longer exists.'; end if;
  if exists (select 1 from trail_private.organizers where user_id = p_user_id) then
    raise exception 'This is an organizer account. Remove organizer access first.';
  end if;
  if exists (select 1 from trail.awards where winner_id = p_user_id and status = 'verified') then
    raise exception 'This person has a recorded award. Void it first.';
  end if;
  select * into v_p from trail.participants where user_id = p_user_id for update;
  if v_p.removed_at is not null then return jsonb_build_object('deleted', false); end if;

  v_deleted := not exists (select 1 from trail.weekly_reports where user_id = p_user_id)
           and not exists (select 1 from trail.awards where winner_id = p_user_id);
  if v_deleted then
    delete from trail.participants where user_id = p_user_id;
    delete from auth.users where id = p_user_id;
  else
    for v_old in select * from trail.weekly_reports where user_id = p_user_id and status = 'active' order by week_start for update loop
      update trail.weekly_reports set status = 'excluded', updated_at = trail_private.challenge_now()
      where id = v_old.id returning * into v_new;
      perform trail_private.audit(v_actor, 'report_excluded', v_old.week_start, v_old.id, v_reason,
        trail_private.audit_totals(v_old), trail_private.audit_totals(v_new));
    end loop;
    update trail.participants set removed_at = trail_private.challenge_now() where user_id = p_user_id;
    delete from auth.sessions where user_id = p_user_id;
  end if;
  perform trail_private.audit(v_actor, 'person_removed', null, null, v_reason,
    jsonb_build_object('user_id', p_user_id, 'display_name', v_p.display_name, 'email', v_email),
    jsonb_build_object('deleted', v_deleted));
  return jsonb_build_object('deleted', v_deleted);
end $$;

-- Gives access back. Excluded reports stay excluded until restored one by one under their week.
create function trail.org_restore_person(p_user_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_actor uuid := trail_private.require_organizer(); v_p trail.participants;
begin
  perform trail_private.lock_for_organizer();
  v_p := trail_private.require_person(p_user_id);
  if v_p.removed_at is null then return; end if;
  update trail.participants set removed_at = null where user_id = p_user_id;
  perform trail_private.audit(v_actor, 'person_restored', null, null, null, null,
    jsonb_build_object('user_id', p_user_id, 'display_name', v_p.display_name));
end $$;

-- ---------------------------------------------------------------------------
-- Counts that now leave out removed people. Otherwise unchanged.
-- ---------------------------------------------------------------------------

create or replace function trail.org_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_now timestamptz := trail_private.challenge_now();
begin
  perform trail_private.require_organizer();
  return jsonb_build_object(
    'launch_date', (select launch_date from trail.challenge_config),
    'launch_locked', exists (select 1 from trail.weekly_reports) or exists (select 1 from trail.week_publications),
    'signup_code_set', exists (select 1 from trail_private.signup_code),
    'participants', (select count(*) from trail.participants where removed_at is null),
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

create or replace function trail.org_week(p_week_start date) returns jsonb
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
      where removed_at is null and trail_private.first_eligible_week(enrolled_at) <= p_week_start),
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

revoke all on function
  trail_private.pin_ok(text), trail_private.set_secret(uuid, text), trail_private.require_person(uuid),
  trail.change_pin(text, text), trail.org_people(), trail.org_reset_pin(uuid), trail.org_rename_person(uuid, text),
  trail.org_remove_person(uuid, text), trail.org_restore_person(uuid)
from public, anon, authenticated;
grant execute on function
  trail.change_pin(text, text), trail.org_people(), trail.org_reset_pin(uuid), trail.org_rename_person(uuid, text),
  trail.org_remove_person(uuid, text), trail.org_restore_person(uuid)
to authenticated;

insert into trail_private.schema_migrations (version) values ('20261223000400');
