-- Phase 2: work RLS policies, guard triggers, helpers and member/lead RPCs.
-- Does not touch app_kv / app_kv_history / kv_allowed (owned by the old app).
--
-- Time model: Asia/Bangkok is a fixed UTC+7 (no DST). The work day D runs from D 20:00 to
-- D+1 19:59, so work day = (Bangkok wall clock - 20h); week_start = Monday date of that day.

-- ── touch_updated_at: only bump on a real change ────────────────────────────
-- A no-op update (new = old ignoring updated_at) keeps updated_at, so audit_row() sees no diff
-- and writes no audit row.
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  if (to_jsonb(new) - 'updated_at') is distinct from (to_jsonb(old) - 'updated_at') then
    new.updated_at := now();
  else
    new.updated_at := old.updated_at;
  end if;
  return new;
end;
$$;

-- ── Time helpers ────────────────────────────────────────────────────────────
create function public.work_day_at(p_at timestamptz)
returns table (ymd date, week_start date, weekday text)
language sql immutable set search_path = public as $$
  with w as (select ((p_at at time zone 'Asia/Bangkok') - interval '20 hours') as t)
  select w.t::date,
         w.t::date - (extract(isodow from w.t)::int - 1),
         (array['จันทร์','อังคาร','พุธ','พฤหัสบดี','ศุกร์','เสาร์','อาทิตย์'])[extract(isodow from w.t)::int]
  from w
$$;

create function public.work_day_now()
returns table (ymd date, week_start date, weekday text)
language sql stable set search_path = public as $$
  select * from public.work_day_at(now())
$$;

-- Ref §5 isLaterEp: empty current => later; either non-numeric => not later; else numeric >.
create function public.is_later_ep(p_cur text, p_new text) returns boolean
language plpgsql immutable set search_path = public as $$
begin
  if btrim(coalesce(p_cur, '')) = '' then
    return true;
  end if;
  if btrim(p_cur) ~ '^-?\d+(\.\d+)?$' and btrim(p_new) ~ '^-?\d+(\.\d+)?$' then
    return btrim(p_new)::numeric > btrim(p_cur)::numeric;
  end if;
  return false;
end;
$$;

-- Canonical text for a stored last_ep: numbers lose trailing zeros ("12.0" -> "12").
create function public.norm_ep(p_ep text) returns text
language sql immutable set search_path = public as $$
  select case when btrim(p_ep) ~ '^-?\d+(\.\d+)?$' then trim_scale(btrim(p_ep)::numeric)::text else btrim(p_ep) end
$$;

-- ── Permission helpers (security definer) ───────────────────────────────────
-- Story is live and the caller is admin, or a non-backup member/lead of its team.
-- Backup never writes, even if the account also holds another role.
create function public.can_work_on(p_story uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.stories s
    where s.id = p_story and s.deleted_at is null
      and not public.is_backup()
      and (public.is_admin() or public.is_in_team(s.team_id))
  )
$$;

-- Raises on failure; returns the story's team id.
create function public.assert_can_work(p_story uuid) returns uuid
language plpgsql stable security definer set search_path = public as $$
declare v_team uuid;
begin
  select s.team_id into v_team from public.stories s where s.id = p_story and s.deleted_at is null;
  if v_team is null then
    raise exception 'ไม่พบเรื่องนี้' using errcode = 'P0001';
  end if;
  if not public.can_work_on(p_story) then
    raise exception 'ไม่มีสิทธิ์ในทีมนี้' using errcode = 'P0001';
  end if;
  return v_team;
end;
$$;

-- Used by policies on story children (evaluated for the invoker, so grants are needed).
create function public.can_read_story(p_story uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.stories s
    where s.id = p_story
      and (public.is_admin() or public.is_backup() or public.is_in_team(s.team_id) or public.is_lead_anywhere())
  )
$$;

create function public.can_lead_story(p_story uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select not public.is_backup() and (
    public.is_admin()
    or exists (select 1 from public.stories s where s.id = p_story and public.is_lead_of(s.team_id))
  )
$$;

-- ── stories ─────────────────────────────────────────────────────────────────
-- Server-side snapshot taken by lc_check, used by lc_undo (never trust a client-supplied snapshot).
alter table public.stories add column lc_prev jsonb;

create policy stories_select on public.stories for select to authenticated
  using (public.is_admin() or public.is_backup() or public.is_in_team(team_id) or public.is_lead_anywhere());
create policy stories_insert on public.stories for insert to authenticated
  with check (not public.is_backup() and (public.is_admin() or public.is_lead_of(team_id)));
create policy stories_update on public.stories for update to authenticated
  using (not public.is_backup() and (public.is_admin() or public.is_lead_of(team_id)))
  with check (not public.is_backup() and (public.is_admin() or public.is_lead_of(team_id)));
create policy stories_delete on public.stories for delete to authenticated
  using (not public.is_backup() and (public.is_admin() or public.is_lead_of(team_id)));

-- Guard (security invoker; skipped for the membership check without a JWT, like the phase-1 guards).
create function public.guard_stories() returns trigger
language plpgsql set search_path = public as $$
begin
  -- Owner must be a live member of the story's team (only checked when the owner or team changes,
  -- so a story whose owner later left the team can still be edited).
  if new.person_id is not null and auth.uid() is not null
     and (tg_op = 'INSERT' or new.person_id is distinct from old.person_id or new.team_id <> old.team_id) then
    if not exists (
      select 1 from public.team_members tm
      join public.people p on p.id = tm.person_id and p.deleted_at is null
      where tm.team_id = new.team_id and tm.person_id = new.person_id
    ) then
      raise exception 'คนนี้ไม่ได้อยู่ในทีมนี้' using errcode = 'P0001';
    end if;
  end if;

  -- days / month_dates consistency (Ref §3 normalizeDays)
  if 'ตามวันที่' = any (new.days) then
    if new.month_dates_since is null then
      new.month_dates_since := (select ymd from public.work_day_now());
    end if;
  else
    new.month_dates := '{}';
    new.month_dates_since := null;
  end if;

  -- Debt owned by the new owner becomes his own.
  if tg_op = 'UPDATE' and new.person_id is not null and new.person_id is distinct from old.person_id then
    update public.backlog_episodes set owner_person_id = null
    where story_id = new.id and owner_person_id = new.person_id;
  end if;
  return new;
end;
$$;
create trigger guard_stories before insert or update on public.stories
  for each row execute function public.guard_stories();

-- ── story_status / backlog_episodes ─────────────────────────────────────────
-- Members go through the RPCs; leads and admins may write directly.
create policy story_status_select on public.story_status for select to authenticated
  using (public.can_read_story(story_id));
create policy story_status_insert on public.story_status for insert to authenticated
  with check (public.can_lead_story(story_id));
create policy story_status_delete on public.story_status for delete to authenticated
  using (public.can_lead_story(story_id));
-- story_status only has select/insert/delete grants, so an upsert-by-update is not possible
-- directly; leads replace rows by delete + insert.

create policy backlog_select on public.backlog_episodes for select to authenticated
  using (public.can_read_story(story_id));
create policy backlog_insert on public.backlog_episodes for insert to authenticated
  with check (public.can_lead_story(story_id));
create policy backlog_update on public.backlog_episodes for update to authenticated
  using (public.can_lead_story(story_id)) with check (public.can_lead_story(story_id));
create policy backlog_delete on public.backlog_episodes for delete to authenticated
  using (public.can_lead_story(story_id));

-- ── day_links (shared by every team; backup is read-only) ───────────────────
create policy day_links_select on public.day_links for select to authenticated using (true);
create policy day_links_insert on public.day_links for insert to authenticated
  with check ((public.is_admin() or public.my_person_id() is not null) and not public.is_backup());
create policy day_links_update on public.day_links for update to authenticated
  using ((public.is_admin() or public.my_person_id() is not null) and not public.is_backup())
  with check ((public.is_admin() or public.my_person_id() is not null) and not public.is_backup());
create policy day_links_delete on public.day_links for delete to authenticated
  using ((public.is_admin() or public.my_person_id() is not null) and not public.is_backup());

-- Archive rows are inserted only by archive_day_links().
create policy day_links_archive_select on public.day_links_archive for select to authenticated using (true);
create policy day_links_archive_delete on public.day_links_archive for delete to authenticated
  using ((public.is_admin() or public.my_person_id() is not null) and not public.is_backup());

-- ── Member RPCs ─────────────────────────────────────────────────────────────

-- p_key: weekday / ไม่ระบุวัน / จบแล้ว (current week) or an occurrence date YYYY-MM-DD (by-date stories).
-- 'pending' deletes the row without checking the key against the story's days (R1).
create function public.set_story_status(p_story uuid, p_key text, p_status text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_story public.stories;
  v_today record;
  v_date date;
  v_week date;
  v_bad constant text := 'วันนี้ไม่ได้อยู่ในรอบของเรื่องนี้';
begin
  perform public.assert_can_work(p_story);
  if p_status is null or p_status not in ('pending', 'done', 'skipped', 'delayed') then
    raise exception 'สถานะไม่ถูกต้อง' using errcode = 'P0001';
  end if;
  select * into v_story from public.stories where id = p_story;
  select * into v_today from public.work_day_now();

  if p_key ~ '^\d{4}-\d{2}-\d{2}$' then
    begin
      v_date := p_key::date;
    exception when others then
      v_date := null;
    end;
    if v_date is null then
      if p_status = 'pending' then
        return;
      end if;
      raise exception '%', v_bad using errcode = 'P0001';
    end if;
    v_week := v_date - (extract(isodow from v_date)::int - 1);
    if p_status <> 'pending' then
      -- Ref §3: a day-of-month that does not exist in the month (31 in a 30-day month) is skipped,
      -- so an occurrence is any real date whose day-of-month is in month_dates.
      if not ('ตามวันที่' = any (v_story.days))
         or not (extract(day from v_date)::int = any (v_story.month_dates))
         or v_date > v_today.ymd
         or v_date < v_today.ymd - 100 then
        raise exception '%', v_bad using errcode = 'P0001';
      end if;
    end if;
  else
    v_week := v_today.week_start;
    if p_status <> 'pending' and not (p_key = any (v_story.days)
        and p_key = any (array['จันทร์','อังคาร','พุธ','พฤหัสบดี','ศุกร์','เสาร์','อาทิตย์','ไม่ระบุวัน','จบแล้ว'])) then
      raise exception '%', v_bad using errcode = 'P0001';
    end if;
  end if;

  if p_status = 'pending' then
    delete from public.story_status where story_id = p_story and week_start = v_week and day = p_key;
  else
    insert into public.story_status (story_id, week_start, day, status, set_by, set_at)
    values (p_story, v_week, p_key, p_status, auth.uid(), now())
    on conflict (story_id, week_start, day) do update
      set status = excluded.status, set_by = excluded.set_by, set_at = excluded.set_at
      where public.story_status.status is distinct from excluded.status;
  end if;
end;
$$;

-- Returns how many episodes were actually added; keys already live are skipped (idempotent).
create function public.add_backlog(p_story uuid, p_eps text[]) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_ep text;
  v_added int := 0;
  v_n int;
begin
  perform public.assert_can_work(p_story);
  foreach v_ep in array coalesce(p_eps, '{}') loop
    v_ep := btrim(v_ep);
    continue when v_ep is null or v_ep = '';
    insert into public.backlog_episodes (story_id, ep, added_by)
    values (p_story, v_ep, auth.uid())
    on conflict (story_id, ep_key) where done_at is null and deleted_at is null do nothing;
    get diagnostics v_n = row_count;
    v_added := v_added + v_n;
  end loop;
  return v_added;
end;
$$;

-- Bump stories.last_ep when the episode is numerically later (atomic, so concurrent bumps are safe).
create function public.bump_last_ep(p_story uuid, p_ep text) returns void
language sql security definer set search_path = public as $$
  update public.stories set last_ep = public.norm_ep(p_ep)
  where id = p_story and public.is_later_ep(last_ep, p_ep)
$$;

create function public.finish_backlog(p_ep uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_story uuid;
  v_text text;
begin
  select story_id into v_story from public.backlog_episodes where id = p_ep and deleted_at is null;
  if v_story is null then
    raise exception 'ไม่พบเรื่องนี้' using errcode = 'P0001';
  end if;
  perform public.assert_can_work(v_story);
  update public.backlog_episodes set done_at = now(), done_by = auth.uid()
  where id = p_ep and done_at is null and deleted_at is null
  returning ep into v_text;
  if not found then
    return; -- already finished (or removed) by someone else: no-op
  end if;
  perform public.bump_last_ep(v_story, v_text);
end;
$$;

create function public.unfinish_backlog(p_ep uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_story uuid;
  v_team uuid;
  v_row public.backlog_episodes;
begin
  select story_id into v_story from public.backlog_episodes where id = p_ep and deleted_at is null;
  if v_story is null then
    raise exception 'ไม่พบเรื่องนี้' using errcode = 'P0001';
  end if;
  v_team := public.assert_can_work(v_story);
  select * into v_row from public.backlog_episodes where id = p_ep for update;
  if v_row.done_at is null or v_row.deleted_at is not null then
    return;
  end if;
  if not (v_row.done_by is not distinct from auth.uid() or public.is_admin() or public.is_lead_of(v_team)) then
    raise exception 'ไม่มีสิทธิ์ในทีมนี้' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.backlog_episodes b
    where b.story_id = v_story and b.ep_key = v_row.ep_key and b.id <> p_ep
      and b.done_at is null and b.deleted_at is null
  ) then
    return; -- the same episode is already live again; nothing to restore
  end if;
  update public.backlog_episodes set done_at = null, done_by = null where id = p_ep;
  -- last_ep is not lowered here; the client undo restores it through set_last_ep.
end;
$$;

-- "เพิ่มผิด". Phase 4 will refund coins here.
create function public.remove_backlog(p_ep uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_story uuid;
begin
  select story_id into v_story from public.backlog_episodes where id = p_ep and deleted_at is null;
  if v_story is null then
    raise exception 'ไม่พบเรื่องนี้' using errcode = 'P0001';
  end if;
  perform public.assert_can_work(v_story);
  update public.backlog_episodes set deleted_at = now()
  where id = p_ep and deleted_at is null and done_at is null;
end;
$$;

create function public.clear_backlog(p_story uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  perform public.assert_can_work(p_story);
  -- Numbers ascending, then text, so the numeric max wins (Ref §5 bumpLastEp).
  for r in
    select id, ep from public.backlog_episodes
    where story_id = p_story and done_at is null and deleted_at is null
    order by (ep_key like 's:%'), case when ep_key like 'n:%' then substr(ep_key, 3)::numeric end, ep_key
    for update
  loop
    update public.backlog_episodes set done_at = now(), done_by = auth.uid() where id = r.id;
    perform public.bump_last_ep(p_story, r.ep);
  end loop;
end;
$$;

-- Add the episodes and mark the day delayed in one transaction.
create function public.missed_to_backlog(p_story uuid, p_key text, p_eps text[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.assert_can_work(p_story);
  perform public.add_backlog(p_story, p_eps);
  perform public.set_story_status(p_story, p_key, 'delayed');
end;
$$;

-- null leaves a field unchanged.
create function public.set_story_links(p_story uuid, p_link text, p_gdrive text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.assert_can_work(p_story);
  update public.stories
  set link = coalesce(btrim(p_link), link), gdrive = coalesce(btrim(p_gdrive), gdrive)
  where id = p_story;
end;
$$;

create function public.set_last_ep(p_story uuid, p_last_ep text) returns void
language plpgsql security definer set search_path = public as $$
declare v text := nullif(btrim(coalesce(p_last_ep, '')), '');
begin
  perform public.assert_can_work(p_story);
  if v is not null and length(v) > 30 then
    raise exception 'ตอนยาวเกินไป (ไม่เกิน 30 ตัวอักษร)' using errcode = 'P0001';
  end if;
  update public.stories set last_ep = case when v is null then null else public.norm_ep(v) end where id = p_story;
end;
$$;

-- Returns the previous {lc_checked_at, lc_checked_by, lc_found, dropped} for undo.
-- Ruling: the LC path is the only way a member can drop a story.
create function public.lc_check(p_story uuid, p_found boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_prev jsonb;
begin
  perform public.assert_can_work(p_story);
  select jsonb_build_object('lc_checked_at', lc_checked_at, 'lc_checked_by', lc_checked_by,
                            'lc_found', lc_found, 'dropped', dropped)
    into v_prev from public.stories where id = p_story for update;
  update public.stories
  set lc_checked_at = now(), lc_checked_by = public.my_person_id(), lc_found = coalesce(p_found, false),
      dropped = case when coalesce(p_found, false) then 'lc' else dropped end,
      lc_prev = v_prev
  where id = p_story;
  return v_prev;
end;
$$;

-- Restores the snapshot stored by lc_check. p_prev is accepted for API compatibility but ignored:
-- a client-supplied snapshot could forge drops, timestamps or the checker.
create function public.lc_undo(p_story uuid, p_prev jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_team uuid;
  v_cur public.stories;
  v_prev jsonb;
begin
  v_team := public.assert_can_work(p_story);
  select * into v_cur from public.stories where id = p_story for update;
  if v_cur.lc_prev is null then
    return; -- nothing to undo (already undone)
  end if;
  if not (public.is_admin() or public.is_lead_of(v_team)) and not (
    v_cur.lc_checked_by is not null and v_cur.lc_checked_by = public.my_person_id()
    and v_cur.lc_checked_at > now() - interval '10 minutes'
  ) then
    raise exception 'ไม่มีสิทธิ์ในทีมนี้' using errcode = 'P0001';
  end if;
  v_prev := v_cur.lc_prev;
  update public.stories
  set lc_checked_at = nullif(v_prev ->> 'lc_checked_at', '')::timestamptz,
      lc_checked_by = nullif(v_prev ->> 'lc_checked_by', '')::uuid,
      lc_found = coalesce((v_prev ->> 'lc_found')::boolean, false),
      dropped = v_prev ->> 'dropped',
      lc_prev = null
  where id = p_story;
end;
$$;

create function public.season_check(p_story uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.assert_can_work(p_story);
  update public.stories set season_checked_at = now(), season_checked_by = public.my_person_id()
  where id = p_story;
end;
$$;

-- Snapshot all day links into the archive, clear them, keep the newest 52 snapshots.
-- p_by_name is accepted for signature compatibility but ignored: the saver's name is derived
-- server-side (person name, else profile display name, else 'แอดมิน'); never the email.
create function public.archive_day_links(p_by_name text) returns void
language plpgsql security definer set search_path = public as $$
declare v_name text;
begin
  if auth.uid() is null or public.is_backup()
     or not (public.is_admin() or public.my_person_id() is not null) then
    raise exception 'ไม่มีสิทธิ์ในทีมนี้' using errcode = 'P0001';
  end if;
  select coalesce(
           (select p.name from public.people p where p.id = public.my_person_id()),
           (select nullif(btrim(pr.display_name), '') from public.profiles pr where pr.user_id = auth.uid()),
           'แอดมิน')
    into v_name;
  -- delete + insert in one statement so links added concurrently are never dropped unarchived
  with d as (delete from public.day_links returning *)
  insert into public.day_links_archive (saved_at, saved_by, saved_by_name, links)
  select clock_timestamp(), auth.uid(), v_name,
         jsonb_agg(jsonb_build_object('day', d.day, 'url', d.url, 'label', d.label)
           order by array_position(array['จันทร์','อังคาร','พุธ','พฤหัสบดี','ศุกร์','เสาร์','อาทิตย์'], d.day), d.sort)
  from d
  having count(*) > 0; -- nothing to archive
  delete from public.day_links_archive
  where id in (
    select a.id from public.day_links_archive a order by a.saved_at desc, a.id offset 52
  );
end;
$$;

-- ── Lead RPC ────────────────────────────────────────────────────────────────
-- Move a person (and the live stories they own) between two teams. Backlog follows the story.
create function public.move_person_team(p_person uuid, p_from uuid, p_to uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_role text;
begin
  if public.is_backup() or not (public.is_admin() or (public.is_lead_of(p_from) and public.is_lead_of(p_to))) then
    raise exception 'เฉพาะหัวหน้าทีม' using errcode = 'P0001';
  end if;
  if p_from = p_to then
    return;
  end if;
  select role into v_role from public.team_members
  where team_id = p_from and person_id = p_person for update;
  if not found then
    raise exception 'คนนี้ไม่ได้อยู่ในทีมนี้' using errcode = 'P0001';
  end if;
  -- Phase-1 rule: a non-admin lead may only move a member, or themselves.
  if not public.is_admin() and v_role <> 'member' and p_person is distinct from public.my_person_id() then
    raise exception 'เฉพาะหัวหน้าทีม' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.team_members where team_id = p_to and person_id = p_person) then
    delete from public.team_members where team_id = p_from and person_id = p_person;
  else
    update public.team_members
    set team_id = p_to, role = case when public.is_admin() and v_role = 'lead' then 'lead' else 'member' end
    where team_id = p_from and person_id = p_person;
  end if;
  update public.stories set team_id = p_to
  where person_id = p_person and team_id = p_from and deleted_at is null;
end;
$$;

-- ── Grants ──────────────────────────────────────────────────────────────────
-- Internal helpers and trigger functions: callable only from other definer functions / triggers.
revoke all on function public.is_later_ep(text, text), public.norm_ep(text),
  public.can_work_on(uuid), public.assert_can_work(uuid), public.bump_last_ep(uuid, text),
  public.guard_stories() from public, anon, authenticated;

-- Used by RLS policies (evaluated as the invoker) and by the app.
revoke all on function public.work_day_at(timestamptz), public.work_day_now(), public.can_read_story(uuid), public.can_lead_story(uuid)
  from public, anon;
grant execute on function public.work_day_at(timestamptz), public.work_day_now(), public.can_read_story(uuid), public.can_lead_story(uuid)
  to authenticated;

revoke all on function
  public.set_story_status(uuid, text, text), public.add_backlog(uuid, text[]), public.finish_backlog(uuid),
  public.unfinish_backlog(uuid), public.remove_backlog(uuid), public.clear_backlog(uuid),
  public.missed_to_backlog(uuid, text, text[]), public.set_story_links(uuid, text, text),
  public.set_last_ep(uuid, text), public.lc_check(uuid, boolean), public.lc_undo(uuid, jsonb),
  public.season_check(uuid), public.archive_day_links(text), public.move_person_team(uuid, uuid, uuid)
  from public, anon;
grant execute on function
  public.set_story_status(uuid, text, text), public.add_backlog(uuid, text[]), public.finish_backlog(uuid),
  public.unfinish_backlog(uuid), public.remove_backlog(uuid), public.clear_backlog(uuid),
  public.missed_to_backlog(uuid, text, text[]), public.set_story_links(uuid, text, text),
  public.set_last_ep(uuid, text), public.lc_check(uuid, boolean), public.lc_undo(uuid, jsonb),
  public.season_check(uuid), public.archive_day_links(text), public.move_person_team(uuid, uuid, uuid)
  to authenticated;
