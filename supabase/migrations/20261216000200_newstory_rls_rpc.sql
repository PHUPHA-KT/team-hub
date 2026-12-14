-- Phase 3 (task 2): policies, guard triggers, helpers and member/lead RPCs for the new-story and
-- schedule tables. The repo is public: policies and definer RPCs are the only security boundary.
--
-- Trusted-write flags: `app.rpc` and `app.chain_ok` are only ever set by the RPCs below with
-- set_config(name, 'on', true) (transaction-local) and reset to '' right after the privileged
-- statement. No exposed function lets a caller set a setting, and every RPC derives chain_id from the
-- source row itself; none accepts it from the caller.

-- ── indexes ─────────────────────────────────────────────────────────────────
create index new_stories_from_schedule_idx on public.new_stories (from_schedule_id);
create index new_stories_promoted_story_idx on public.new_stories (promoted_story_id);

-- ── helpers ─────────────────────────────────────────────────────────────────
-- Card is live and the caller is admin, or a non-backup member/lead of its team. Internal only.
create function public.can_work_on_new(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.new_stories n
    where n.id = p_id and n.deleted_at is null
      and not public.is_backup()
      and (public.is_admin() or public.is_in_team(n.team_id))
  )
$$;

-- Raises on failure; returns the card's team id. Internal only.
create function public.assert_can_work_new(p_id uuid) returns uuid
language plpgsql stable security definer set search_path = public as $$
declare v_team uuid;
begin
  select n.team_id into v_team from public.new_stories n where n.id = p_id and n.deleted_at is null;
  if v_team is null then
    raise exception 'ไม่พบเรื่องนี้' using errcode = 'P0001';
  end if;
  if not public.can_work_on_new(p_id) then
    raise exception 'ไม่มีสิทธิ์ในทีมนี้' using errcode = 'P0001';
  end if;
  return v_team;
end;
$$;

-- Used by the ticks policy (evaluated as the invoker).
create function public.can_read_new_story(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.new_stories n
    where n.id = p_id
      and (public.is_admin() or public.is_backup() or public.is_in_team(n.team_id) or public.is_lead_anywhere())
  )
$$;

-- Ref §4.1 splitConf(team).rotate: split_rotate filtered to current members and not the fixed last,
-- then every other current member (not last, not already listed) in membership creation order.
-- team_members has created_at; ties (same transaction) break by people.name, then id. Internal only.
create function public.split_rotation(p_team uuid) returns uuid[]
language plpgsql stable security definer set search_path = public as $$
declare
  v_rot uuid[];
  v_last uuid;
  v_members uuid[];
  v_out uuid[] := '{}';
  v_p uuid;
begin
  select t.split_rotate, t.split_last into v_rot, v_last from public.teams t where t.id = p_team;
  select coalesce(array_agg(x.person_id order by x.created_at, x.name, x.person_id), '{}')
    into v_members
    from (select tm.person_id, tm.created_at, p.name
          from public.team_members tm
          join public.people p on p.id = tm.person_id and p.deleted_at is null
          where tm.team_id = p_team) x;
  if v_last is not null and not (v_last = any (v_members)) then
    v_last := null;
  end if;
  foreach v_p in array coalesce(v_rot, '{}') loop
    if v_p = any (v_members) and v_p is distinct from v_last and not (v_p = any (v_out)) then
      v_out := v_out || v_p;
    end if;
  end loop;
  foreach v_p in array v_members loop
    if v_p is distinct from v_last and not (v_p = any (v_out)) then
      v_out := v_out || v_p;
    end if;
  end loop;
  return v_out;
end;
$$;

-- ── guard triggers (security invoker; skipped without a JWT like the phase-1 guards) ─────────────
-- Server-owned columns change only inside the RPCs (app.rpc = 'on') or by an admin; on INSERT they
-- are forced to their defaults unless the RPC set the flag.
create function public.guard_new_story_cols() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' and auth.uid() is not null then
    new.created_by := auth.uid();
  end if;
  if auth.uid() is null or coalesce(current_setting('app.rpc', true), '') = 'on' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.split := null;
    new.done_at := null;
    new.promoted_story_id := null;
    new.from_schedule_id := null;
  elsif not public.is_admin() and (
    new.split is distinct from old.split
    or new.done_at is distinct from old.done_at
    or new.promoted_story_id is distinct from old.promoted_story_id
    or new.from_schedule_id is distinct from old.from_schedule_id
  ) then
    raise exception 'แก้ได้เฉพาะแอดมิน' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger c_guard_cols before insert or update on public.new_stories
  for each row execute function public.guard_new_story_cols();

create function public.guard_schedule_cols() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' and auth.uid() is not null then
    new.created_by := auth.uid();
  end if;
  if auth.uid() is null or coalesce(current_setting('app.rpc', true), '') = 'on' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.sent_to_new := false;
  elsif not public.is_admin() and new.sent_to_new is distinct from old.sent_to_new then
    raise exception 'แก้ได้เฉพาะแอดมิน' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger c_guard_cols before insert or update on public.schedule_entries
  for each row execute function public.guard_schedule_cols();

create function public.guard_team_notes() returns trigger
language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null then
    new.updated_by := auth.uid();
  end if;
  return new;
end;
$$;
create trigger guard_team_notes_ins before insert on public.team_notes
  for each row execute function public.guard_team_notes();

-- ── policies ────────────────────────────────────────────────────────────────
-- new_stories follow the stories rules. Soft-deleted rows stay readable (history needs them).
create policy new_stories_select on public.new_stories for select to authenticated
  using (public.is_admin() or public.is_backup() or public.is_in_team(team_id) or public.is_lead_anywhere());
create policy new_stories_insert on public.new_stories for insert to authenticated
  with check (not public.is_backup() and (public.is_admin() or public.is_lead_of(team_id)));
create policy new_stories_update on public.new_stories for update to authenticated
  using (not public.is_backup() and (public.is_admin() or public.is_lead_of(team_id)))
  with check (not public.is_backup() and (public.is_admin() or public.is_lead_of(team_id)));
create policy new_stories_delete on public.new_stories for delete to authenticated
  using (not public.is_backup() and (public.is_admin() or public.is_lead_of(team_id)));

-- Ticks: read only; writes go through set_new_story_tick.
create policy new_story_ticks_select on public.new_story_ticks for select to authenticated
  using (public.can_read_new_story(new_story_id));

-- Schedule entries belong to all teams: everyone reads; admin, the team's lead, or (no team) any lead writes.
create policy schedule_select on public.schedule_entries for select to authenticated using (true);
create policy schedule_insert on public.schedule_entries for insert to authenticated
  with check (not public.is_backup() and (public.is_admin() or public.is_lead_of(team_id)
    or (team_id is null and public.is_lead_anywhere())));
create policy schedule_update on public.schedule_entries for update to authenticated
  using (not public.is_backup() and (public.is_admin() or public.is_lead_of(team_id)
    or (team_id is null and public.is_lead_anywhere())))
  with check (not public.is_backup() and (public.is_admin() or public.is_lead_of(team_id)
    or (team_id is null and public.is_lead_anywhere())));
create policy schedule_delete on public.schedule_entries for delete to authenticated
  using (not public.is_backup() and (public.is_admin() or public.is_lead_of(team_id)
    or (team_id is null and public.is_lead_anywhere())));

-- Team notes: the team (and admin / backup) reads; the lead or admin writes.
create policy team_notes_select on public.team_notes for select to authenticated
  using (public.is_admin() or public.is_backup() or public.is_in_team(team_id));
create policy team_notes_insert on public.team_notes for insert to authenticated
  with check (not public.is_backup() and (public.is_admin() or public.is_lead_of(team_id)));
create policy team_notes_update on public.team_notes for update to authenticated
  using (not public.is_backup() and (public.is_admin() or public.is_lead_of(team_id)))
  with check (not public.is_backup() and (public.is_admin() or public.is_lead_of(team_id)));

-- ── member RPCs ─────────────────────────────────────────────────────────────

-- Idempotent tick / untick for any current member of the card's team, then recompute done_at:
-- every current member ticked (and at least one member, PR2) => coalesce(done_at, max(ticked_at)), else null.
create function public.set_new_story_tick(p_id uuid, p_person uuid, p_on boolean) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare
  v_team uuid;
  v_members int;
  v_ticked int;
  v_done timestamptz;
begin
  v_team := public.assert_can_work_new(p_id);
  if p_on is null then
    raise exception 'ข้อมูลไม่ครบ' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from public.team_members tm
    join public.people p on p.id = tm.person_id and p.deleted_at is null
    where tm.team_id = v_team and tm.person_id = p_person
  ) then
    raise exception 'ไม่มีสมาชิกในทีมนี้' using errcode = 'P0001';
  end if;
  perform 1 from public.new_stories where id = p_id for update; -- serialize concurrent ticks per card
  if p_on then
    insert into public.new_story_ticks (new_story_id, person_id) values (p_id, p_person)
    on conflict (new_story_id, person_id) do nothing;
  else
    delete from public.new_story_ticks where new_story_id = p_id and person_id = p_person;
  end if;
  select count(*) into v_members
    from public.team_members tm
    join public.people p on p.id = tm.person_id and p.deleted_at is null
    where tm.team_id = v_team;
  select count(*), max(t.ticked_at) into v_ticked, v_done
    from public.new_story_ticks t
    join public.team_members tm on tm.team_id = v_team and tm.person_id = t.person_id
    join public.people p on p.id = tm.person_id and p.deleted_at is null
    where t.new_story_id = p_id;
  perform set_config('app.rpc', 'on', true);
  if v_members >= 1 and v_ticked = v_members then
    update public.new_stories set done_at = coalesce(done_at, v_done) where id = p_id
    returning done_at into v_done;
  else
    update public.new_stories set done_at = null where id = p_id;
    v_done := null;
  end if;
  perform set_config('app.rpc', '', true);
  return v_done;
end;
$$;

-- Ref §4.4: validate, store the split, and advance teams.split_next only for a first-time split.
create function public.save_split(p_id uuid, p_from int, p_to int, p_order uuid[]) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_team uuid;
  v_old jsonb;
  v_next int;
  v_rot uuid[];
  v_n int;
  v_used int;
  v_p uuid;
begin
  v_team := public.assert_can_work_new(p_id);
  if p_from is null or p_to is null or p_from < 0 or p_to < p_from or p_to - p_from >= 2000 then
    raise exception 'ใส่ตอนแรกและถึงตอนให้ถูก (ถึงตอน ≥ ตอนแรก)' using errcode = 'P0001';
  end if;
  if p_order is null or cardinality(p_order) = 0 or array_ndims(p_order) <> 1
     or (select count(distinct x) from unnest(p_order) x) <> cardinality(p_order)
     or exists (select 1 from unnest(p_order) x where x is null) then
    raise exception 'ใส่ลำดับคนให้ถูก' using errcode = 'P0001';
  end if;
  select n.split into v_old from public.new_stories n where n.id = p_id for update;
  -- Each person must be a current member, or already part of this card's saved order (someone who
  -- left after the first split stays in it).
  foreach v_p in array p_order loop
    if not exists (
         select 1 from public.team_members tm
         join public.people p on p.id = tm.person_id and p.deleted_at is null
         where tm.team_id = v_team and tm.person_id = v_p)
       and not (coalesce(v_old -> 'order', '[]'::jsonb) ? v_p::text) then
      raise exception 'ไม่มีสมาชิกในทีมนี้' using errcode = 'P0001';
    end if;
  end loop;

  perform set_config('app.rpc', 'on', true);
  update public.new_stories
  set split = jsonb_build_object('from', p_from, 'to', p_to, 'order', to_jsonb(p_order),
                                 'at', now(), 'by', public.my_person_id())
  where id = p_id;
  perform set_config('app.rpc', '', true);

  if v_old is null then
    select t.split_next into v_next from public.teams t where t.id = v_team for update;
    v_rot := public.split_rotation(v_team);
    v_n := greatest(coalesce(cardinality(v_rot), 0), 1);
    v_used := array_position(v_rot, p_order[1]);
    update public.teams
    set split_next = (case when v_used is null then ((coalesce(v_next, 0) % v_n) + v_n) % v_n else v_used - 1 end + 1) % v_n
    where id = v_team;
  end if;
end;
$$;

-- ── lead RPCs ───────────────────────────────────────────────────────────────

-- p_story keys are the StoryInput columns (snake_case). Anything else is ignored. The partial/complete
-- toast is client-side, so this just returns the new story id.
create function public.promote_new_story(p_id uuid, p_story jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_team uuid;
  v_card public.new_stories;
  v_r public.stories;
  v_id uuid;
begin
  begin
    v_team := (p_story ->> 'team_id')::uuid;
  exception when others then
    v_team := null;
  end;
  if v_team is null or public.is_backup() or not (public.is_admin() or public.is_lead_of(v_team)) then
    raise exception 'เฉพาะหัวหน้าทีม' using errcode = 'P0001';
  end if;
  select * into v_card from public.new_stories where id = p_id and deleted_at is null for update;
  if not found then
    raise exception 'ไม่พบเรื่องนี้' using errcode = 'P0001';
  end if;
  if v_card.promoted_story_id is not null
     and exists (select 1 from public.stories s where s.id = v_card.promoted_story_id and s.deleted_at is null) then
    raise exception 'เรื่องนี้อยู่ในงานประจำแล้ว' using errcode = 'P0001';
  end if;

  v_r := jsonb_populate_record(null::public.stories, p_story);
  begin
    perform set_config('app.chain_ok', 'on', true);
    insert into public.stories (team_id, person_id, code, name, orig_name, days, month_dates, month_dates_since,
                                link, gdrive, last_ep, coins_per_ep, chain_id)
    values (v_team, v_r.person_id, coalesce(v_r.code, ''), coalesce(v_r.name, ''), coalesce(v_r.orig_name, ''),
            coalesce(v_r.days, '{ไม่ระบุวัน}'), coalesce(v_r.month_dates, '{}'), v_r.month_dates_since,
            coalesce(v_r.link, ''), coalesce(v_r.gdrive, ''), v_r.last_ep, v_r.coins_per_ep, v_card.chain_id)
    returning id into v_id;
    perform set_config('app.chain_ok', '', true);
  exception when unique_violation then
    perform set_config('app.chain_ok', '', true);
    raise exception 'รหัสนี้มีอยู่แล้ว' using errcode = '23505';
  end;

  perform set_config('app.rpc', 'on', true);
  update public.new_stories set promoted_story_id = v_id where id = p_id;
  perform set_config('app.rpc', '', true);
  return v_id;
end;
$$;

-- p_new keys: team_id, code, link, gdrive, days, month_dates. Shares the schedule entry's chain.
create function public.new_story_from_schedule(p_schedule uuid, p_new jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_team uuid;
  v_sched public.schedule_entries;
  v_r public.new_stories;
  v_id uuid;
begin
  begin
    v_team := (p_new ->> 'team_id')::uuid;
  exception when others then
    v_team := null;
  end;
  if v_team is null or public.is_backup() or not (public.is_admin() or public.is_lead_of(v_team)) then
    raise exception 'เฉพาะหัวหน้าทีม' using errcode = 'P0001';
  end if;
  select * into v_sched from public.schedule_entries where id = p_schedule and deleted_at is null for update;
  if not found then
    raise exception 'ไม่พบเรื่องนี้' using errcode = 'P0001';
  end if;
  if v_sched.sent_to_new then
    raise exception 'ส่งเข้าเรื่องเปิดใหม่แล้ว' using errcode = 'P0001';
  end if;

  v_r := jsonb_populate_record(null::public.new_stories, p_new);
  perform set_config('app.chain_ok', 'on', true);
  perform set_config('app.rpc', 'on', true);
  insert into public.new_stories (team_id, code, link, gdrive, days, month_dates, from_schedule_id, chain_id)
  values (v_team, coalesce(v_r.code, ''), coalesce(v_r.link, ''), coalesce(v_r.gdrive, ''),
          coalesce(v_r.days, '{}'), coalesce(v_r.month_dates, '{}'), p_schedule, v_sched.chain_id)
  returning id into v_id;
  perform set_config('app.chain_ok', '', true);
  update public.schedule_entries set sent_to_new = true where id = p_schedule;
  perform set_config('app.rpc', '', true);
  return v_id;
end;
$$;

-- Schedule writer: admin, the entry's team lead, or any lead when the entry has no team.
-- Bangkok "today" is the plain calendar date (no 20:00 shift, Ref §7.4).
create function public.schedule_mark(p_id uuid, p_status public.schedule_status) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_row public.schedule_entries;
  v_today date := (now() at time zone 'Asia/Bangkok')::date;
begin
  select * into v_row from public.schedule_entries where id = p_id and deleted_at is null;
  if not found then
    raise exception 'ไม่พบเรื่องนี้' using errcode = 'P0001';
  end if;
  if public.is_backup() or not (public.is_admin() or public.is_lead_of(v_row.team_id)
      or (v_row.team_id is null and public.is_lead_anywhere())) then
    raise exception 'เฉพาะหัวหน้าทีม' using errcode = 'P0001';
  end if;
  update public.schedule_entries
  set status = p_status,
      first_date = case when p_status = 'firstout' and first_date is null then v_today else first_date end,
      open_date = case when p_status = 'opened' and open_date is null then v_today else open_date end
  where id = p_id;
end;
$$;

-- ── lookups (any signed-in user; they see across teams by design) ───────────

-- Per series: the highest serial in any row (soft-deleted included) and the serials reserved by live,
-- not-yet-opened schedule entries.
create function public.next_serials() returns table (series text, max_serial int, reserved int[])
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if auth.uid() is null then
    raise exception 'ไม่มีสิทธิ์ในทีมนี้' using errcode = 'P0001';
  end if;
  return query
  with k as (
    select split_part(substr(x.key, 3), '-', 1) as s, split_part(substr(x.key, 3), '-', 2) as n, x.live
    from (
      select unnest(code_keys) as key, false as live from public.stories
      union all select unnest(code_keys), false from public.new_stories
      union all select unnest(code_keys), (deleted_at is null and status <> 'opened') from public.schedule_entries
    ) x
    where x.key like 's:%'
  ), p as (
    select k.s, k.n::int as n, k.live from k where length(k.n) <= 9
  )
  select p.s, max(p.n)::int,
         coalesce((select array_agg(distinct r.n order by r.n) from p r where r.s = p.s and r.live), '{}')::int[]
  from p group by p.s order by p.s;
end;
$$;

-- Rows of OTHER chains sharing a key with p_code (live and deleted), at most 6.
create function public.code_conflicts(p_code text, p_chain uuid default null)
returns table (kind text, code text, team_name text)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare v_keys text[] := public.code_keys(p_code);
begin
  if auth.uid() is null then
    raise exception 'ไม่มีสิทธิ์ในทีมนี้' using errcode = 'P0001';
  end if;
  return query
  select u.kind, u.code, u.team_name from (
    select 'story'::text as kind, s.code, t.name as team_name
      from public.stories s left join public.teams t on t.id = s.team_id
      where s.code_keys && v_keys and (p_chain is null or s.chain_id <> p_chain)
    union all
    select 'new', n.code, t.name
      from public.new_stories n left join public.teams t on t.id = n.team_id
      where n.code_keys && v_keys and (p_chain is null or n.chain_id <> p_chain)
    union all
    select 'schedule', e.code, t.name
      from public.schedule_entries e left join public.teams t on t.id = e.team_id
      where e.code_keys && v_keys and (p_chain is null or e.chain_id <> p_chain)
  ) u
  order by u.kind desc, u.code
  limit 6;
end;
$$;

-- Calendar tray (Ref §5.4): live, unpromoted cards whose code looks like <digits>-<digits>[-…] and does
-- not start with 0-. A card whose promoted story was deleted counts as unpromoted. Backup gets nothing.
create function public.new_story_tray()
returns table (id uuid, code text, team_id uuid, team_name text, days text[], month_dates int[])
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if auth.uid() is null then
    raise exception 'ไม่มีสิทธิ์ในทีมนี้' using errcode = 'P0001';
  end if;
  if public.is_backup() then
    return;
  end if;
  return query
  select n.id, n.code, n.team_id, t.name, n.days, n.month_dates
  from public.new_stories n
  left join public.teams t on t.id = n.team_id
  where n.deleted_at is null
    and (n.promoted_story_id is null
         or not exists (select 1 from public.stories s where s.id = n.promoted_story_id and s.deleted_at is null))
    and not exists (select 1 from public.stories s where s.chain_id = n.chain_id and s.deleted_at is null)
    and btrim(n.code) ~ '^[0-9]+-[0-9]+(-.*)?$'
    and btrim(n.code) not like '0-%'
  order by n.code, n.id;
end;
$$;

-- ── grants ──────────────────────────────────────────────────────────────────
revoke all on function public.can_work_on_new(uuid), public.assert_can_work_new(uuid), public.split_rotation(uuid),
  public.guard_new_story_cols(), public.guard_schedule_cols(), public.guard_team_notes()
  from public, anon, authenticated;

revoke all on function public.can_read_new_story(uuid), public.set_new_story_tick(uuid, uuid, boolean),
  public.save_split(uuid, int, int, uuid[]), public.promote_new_story(uuid, jsonb),
  public.new_story_from_schedule(uuid, jsonb), public.schedule_mark(uuid, public.schedule_status),
  public.next_serials(), public.code_conflicts(text, uuid), public.new_story_tray()
  from public, anon;
grant execute on function public.can_read_new_story(uuid), public.set_new_story_tick(uuid, uuid, boolean),
  public.save_split(uuid, int, int, uuid[]), public.promote_new_story(uuid, jsonb),
  public.new_story_from_schedule(uuid, jsonb), public.schedule_mark(uuid, public.schedule_status),
  public.next_serials(), public.code_conflicts(text, uuid), public.new_story_tray()
  to authenticated;
