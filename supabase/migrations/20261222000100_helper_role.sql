-- Helper role (ผู้ช่วย): a team_members row with role 'helper' lets a person work on that team's
-- stories (statuses, backlog, links, LC/season checks: everything behind can_work_on) without being one
-- of the team's workers. Helpers are never story owners, never in new-story ticks or the episode-split
-- rotation, never leads (is_lead_of / is_lead_anywhere already compare role = 'lead').
-- Read access follows is_in_team, which is true for a helper row.

-- ── constraint ──────────────────────────────────────────────────────────────
alter table public.team_members drop constraint team_members_role_check;
alter table public.team_members add constraint team_members_role_check
  check (role in ('lead', 'member', 'helper'));

-- ── helper: caller is a worker (lead or member) of the team ────────────────
create function public.is_worker_of(p_team uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.team_role(p_team) in ('lead', 'member'), false)
$$;
revoke all on function public.is_worker_of(uuid) from public, anon;
grant execute on function public.is_worker_of(uuid) to authenticated;

-- ── people: a lead may rename people of the teams they lead, but not a helper from another team ──
create or replace function public.lead_can_edit_person(p_person uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_lead_anywhere() and (
    exists (
      select 1 from public.team_members tm
      join public.teams t on t.id = tm.team_id and t.deleted_at is null
      where tm.person_id = p_person and tm.role <> 'helper' and public.is_lead_of(tm.team_id)
    )
    or (
      exists (select 1 from public.people p where p.id = p_person and p.user_id is null)
      and not exists (
        select 1 from public.team_members tm
        join public.teams t on t.id = tm.team_id and t.deleted_at is null
        where tm.person_id = p_person
      )
    )
  )
$$;

-- ── team_members: a lead may add / remove helpers wherever they may add / remove members ──
drop policy team_members_insert on public.team_members;
create policy team_members_insert on public.team_members for insert to authenticated
  with check (
    public.is_admin()
    or (role in ('member', 'helper') and public.lead_can_add_member(team_id, person_id))
  );
drop policy team_members_delete on public.team_members;
create policy team_members_delete on public.team_members for delete to authenticated
  using (
    public.is_admin()
    or (public.is_lead_of(team_id)
        and (role in ('member', 'helper') or person_id = public.my_person_id()))
  );

-- ── stories: the owner must be a lead or member of the story's team ─────────
create or replace function public.guard_stories() returns trigger
language plpgsql set search_path = public as $$
begin
  -- Owner must be a live member of the story's team (only checked when the owner or team changes,
  -- so a story whose owner later left the team can still be edited). The importer may load
  -- owners who are in no team (legacy data keeps such names). A helper is never an owner.
  if new.person_id is not null and auth.uid() is not null
     and coalesce(current_setting('app.importing', true), '') <> 'on'
     and (tg_op = 'INSERT' or new.person_id is distinct from old.person_id or new.team_id <> old.team_id) then
    if not exists (
      select 1 from public.team_members tm
      join public.people p on p.id = tm.person_id and p.deleted_at is null
      where tm.team_id = new.team_id and tm.person_id = new.person_id and tm.role in ('lead', 'member')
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

-- ── move_person_team: a helper row is not moved; moving a worker onto a team they help upgrades it ──
create or replace function public.move_person_team(p_person uuid, p_from uuid, p_to uuid) returns void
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
  if not found or v_role = 'helper' then
    raise exception 'คนนี้ไม่ได้อยู่ในทีมนี้' using errcode = 'P0001';
  end if;
  -- Phase-1 rule: a non-admin lead may only move a member, or themselves.
  if not public.is_admin() and v_role <> 'member' and p_person is distinct from public.my_person_id() then
    raise exception 'เฉพาะหัวหน้าทีม' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.team_members where team_id = p_to and person_id = p_person) then
    update public.team_members
    set role = case when public.is_admin() and v_role = 'lead' then 'lead' else 'member' end
    where team_id = p_to and person_id = p_person and role = 'helper';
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

-- ── new stories: only the team's workers tick or split ──────────────────────
create or replace function public.can_work_on_new(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.new_stories n
    where n.id = p_id and n.deleted_at is null
      and not public.is_backup()
      and (public.is_admin() or public.is_worker_of(n.team_id))
  )
$$;

create or replace function public.split_rotation(p_team uuid) returns uuid[]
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
          where tm.team_id = p_team and tm.role in ('lead', 'member')) x;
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

create or replace function public.set_new_story_tick(p_id uuid, p_person uuid, p_on boolean) returns timestamptz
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
    where tm.team_id = v_team and tm.person_id = p_person and tm.role in ('lead', 'member')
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
    where tm.team_id = v_team and tm.role in ('lead', 'member');
  select count(*), max(t.ticked_at) into v_ticked, v_done
    from public.new_story_ticks t
    join public.team_members tm on tm.team_id = v_team and tm.person_id = t.person_id and tm.role in ('lead', 'member')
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

-- Only workers may be added to a split order (someone already in the saved order stays allowed).
-- Ref §4.4: validate, store the split, and advance teams.split_next only for a first-time split.
create or replace function public.save_split(p_id uuid, p_from int, p_to int, p_order uuid[], p_mode text default 'zigzag') returns void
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
  if p_mode is null or p_mode not in ('zigzag', 'block') then
    raise exception 'รูปแบบแบ่งตอนไม่ถูกต้อง' using errcode = 'P0001';
  end if;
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
         where tm.team_id = v_team and tm.person_id = v_p and tm.role in ('lead', 'member'))
       and not (coalesce(v_old -> 'order', '[]'::jsonb) ? v_p::text) then
      raise exception 'ไม่มีสมาชิกในทีมนี้' using errcode = 'P0001';
    end if;
  end loop;

  perform set_config('app.rpc', 'on', true);
  update public.new_stories
  set split = jsonb_build_object('from', p_from, 'to', p_to, 'order', to_jsonb(p_order),
                                 'mode', p_mode, 'at', now(), 'by', public.my_person_id())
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

-- ── import_legacy: body from 20261219000100_import_team_alias.sql; only change: helper rows of legacy
-- teams are left alone by the membership sync.
create or replace function public.import_legacy(p jsonb, p_final boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_counts jsonb := '{}'::jsonb;
  v_now timestamptz := now();
  v_name text;
  v_id uuid;
  v_n int;
  v_suggest jsonb := '[]'::jsonb;
  v_alias text;
  v_legacy text;
begin
  if not public.is_admin() then
    raise exception 'เฉพาะแอดมิน' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.app_state where key = 'cutover_done') then
    raise exception 'ย้ายข้อมูลครั้งสุดท้ายไปแล้ว รันซ้ำไม่ได้' using errcode = 'P0001';
  end if;
  if p is null or jsonb_typeof(p) <> 'object' or p ->> 'version' is distinct from '1' then
    raise exception 'รูปแบบข้อมูลย้ายไม่ถูกต้อง' using errcode = 'P0001';
  end if;

  perform set_config('app.importing', 'on', true);

  -- 2. wipe work data (children first; FK actions handle the rest)
  delete from public.story_status where true;
  delete from public.coin_usage where true;
  delete from public.income where true;
  delete from public.backlog_episodes where true;
  delete from public.new_story_ticks where true;
  delete from public.new_stories where true;
  delete from public.schedule_entries where true;
  delete from public.stories where true;
  delete from public.day_links where true;
  delete from public.day_links_archive where true;
  delete from public.team_notes where true;
  delete from public.expenses where true;

  -- 3. teams (by legacy_id), people (by legacy_name), memberships
  -- adopt a live admin-made team with the same name (no legacy_id yet), like people below
  update public.teams tm set legacy_id = t."legacyId"
  from jsonb_to_recordset(coalesce(p -> 'teams', '[]')) as t("legacyId" text, "name" text)
  where tm.legacy_id is null and tm.deleted_at is null and tm.name = btrim(t."name")
    and not exists (select 1 from public.teams o where o.legacy_id = t."legacyId");

  insert into public.teams (name, sort, legacy_id)
  select btrim(t."name"), coalesce(t.sort, 0), t."legacyId"
  from jsonb_to_recordset(coalesce(p -> 'teams', '[]')) as t("legacyId" text, "name" text, sort int)
  on conflict (legacy_id) do update set name = excluded.name, sort = excluded.sort, deleted_at = null;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('teams', v_n);

  -- 3b. TEAM_MAP aliases: a team made in the new site (no legacy_id) stands in for removed legacy teams.
  -- It is stamped with the alias id and is NOT in p -> 'teams', so the membership sync below never touches it.
  for v_name, v_alias in
    select btrim(a."name"), a."legacyId"
    from jsonb_to_recordset(coalesce(p -> 'teamAliases', '[]')) as a("legacyId" text, "name" text)
  loop
    select t.id, t.legacy_id into v_id, v_legacy from public.teams t
      where t.deleted_at is null and t.name = v_name
      order by t.created_at limit 1;
    if not found then
      raise exception 'ไม่พบทีม % ในเว็บใหม่ (TEAM_MAP)', v_name using errcode = 'P0001';
    elsif v_legacy is null then
      update public.teams set legacy_id = v_alias where id = v_id;
    elsif v_legacy is distinct from v_alias then
      raise exception 'ทีม % เป็นทีมจากเว็บเก่าอยู่แล้ว ใช้ใน TEAM_MAP ไม่ได้', v_name using errcode = 'P0001';
    end if;
  end loop;

  drop table if exists pg_temp._imp_people;
  create temp table _imp_people (name text primary key, id uuid not null) on commit drop;

  for v_name in
    select distinct btrim(x.n) from (
      select pe."name" as n from jsonb_to_recordset(coalesce(p -> 'people', '[]')) as pe("name" text)
      union
      select m.value from jsonb_to_recordset(coalesce(p -> 'teams', '[]')) as t(members jsonb),
        lateral jsonb_array_elements_text(coalesce(t.members, '[]')) as m
    ) x where btrim(x.n) <> ''
  loop
    select pe.id into v_id from public.people pe where pe.legacy_name = v_name
      order by (pe.deleted_at is null) desc, pe.created_at limit 1;
    if found then
      if exists (select 1 from public.people o where o.name = v_name and o.deleted_at is null and o.id <> v_id) then
        raise exception 'ชื่อคน % ซ้ำกับคนที่มีอยู่ แก้ชื่อในหลังบ้านก่อน', v_name using errcode = 'P0001';
      end if;
      update public.people set name = v_name, deleted_at = null where id = v_id;
    else
      -- adopt an admin-made person with the same live name, else create one
      select pe.id into v_id from public.people pe
        where pe.legacy_name is null and pe.name = v_name and pe.deleted_at is null limit 1;
      if found then
        update public.people set legacy_name = v_name where id = v_id;
      else
        insert into public.people (name, legacy_name, created_by) values (v_name, v_name, null)
          returning id into v_id;
      end if;
    end if;
    insert into _imp_people (name, id) values (v_name, v_id);
  end loop;
  select count(*) into v_n from _imp_people;
  v_counts := v_counts || jsonb_build_object('people', v_n);

  -- new memberships (role member; strictly increasing created_at in payload order); existing keep their role
  insert into public.team_members (team_id, person_id, role, created_at)
  select tm.id, ip.id, 'member', v_now + (m.ord * interval '1 millisecond')
  from jsonb_to_recordset(coalesce(p -> 'teams', '[]')) as t("legacyId" text, members jsonb)
  join public.teams tm on tm.legacy_id = t."legacyId"
  cross join lateral jsonb_array_elements_text(coalesce(t.members, '[]')) with ordinality as m(value, ord)
  join _imp_people ip on ip.name = btrim(m.value)
  on conflict (team_id, person_id) do nothing;

  delete from public.team_members tm
  using public.teams t
  where tm.team_id = t.id and tm.role <> 'helper' -- helpers are managed in the new site only
    and t.legacy_id in (select x."legacyId" from jsonb_to_recordset(coalesce(p -> 'teams', '[]')) as x("legacyId" text))
    and not exists (
      select 1
      from jsonb_to_recordset(coalesce(p -> 'teams', '[]')) as pt("legacyId" text, members jsonb),
        lateral jsonb_array_elements_text(coalesce(pt.members, '[]')) as m
      join _imp_people ip on ip.name = btrim(m.value)
      where pt."legacyId" = t.legacy_id and ip.id = tm.person_id
    );
  select count(*) into v_n from public.team_members tm join public.teams t on t.id = tm.team_id
    where t.legacy_id in (select x."legacyId" from jsonb_to_recordset(coalesce(p -> 'teams', '[]')) as x("legacyId" text));
  v_counts := v_counts || jsonb_build_object('team_members', v_n);

  -- 4. work data (trusted chain ids)
  perform set_config('app.chain_ok', 'on', true);

  insert into public.stories (team_id, person_id, code, name, orig_name, link, gdrive, days, month_dates,
    month_dates_since, last_ep, coins_per_ep, dropped, pause_until, lc_checked_at, lc_checked_by, lc_found,
    season_checked_at, season_checked_by, chain_id, legacy_id, created_by)
  select t.id, ip.id, s.code, s.name, s."origName", s.link, s.gdrive,
    array(select jsonb_array_elements_text(s.days)),
    coalesce(array(select (jsonb_array_elements_text(s."monthDates"))::int), '{}'),
    s."monthDatesSince", s."lastEp", s."coinsPerEp", s.dropped, s."pauseUntil", s."lcCheckedAt", lc.id,
    coalesce(s."lcFound", false), s."seasonCheckedAt", sc.id, s."chainId"::uuid, s."legacyId", null
  from jsonb_to_recordset(coalesce(p -> 'stories', '[]')) as s("legacyId" text, "teamLegacyId" text, person text,
    code text, name text, "origName" text, link text, gdrive text, days jsonb, "monthDates" jsonb,
    "monthDatesSince" date, "lastEp" text, "coinsPerEp" numeric, dropped text, "pauseUntil" date,
    "lcCheckedAt" timestamptz, "lcCheckedBy" text, "lcFound" boolean, "seasonCheckedAt" timestamptz,
    "seasonCheckedBy" text, "chainId" text)
  join public.teams t on t.legacy_id = s."teamLegacyId"
  left join _imp_people ip on ip.name = nullif(btrim(s.person), '')
  left join _imp_people lc on lc.name = nullif(btrim(s."lcCheckedBy"), '')
  left join _imp_people sc on sc.name = nullif(btrim(s."seasonCheckedBy"), '');
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('stories', v_n);

  insert into public.schedule_entries (code, open_date, first_date, person_id, link, note, status, sent_to_new,
    chain_id, legacy_id, created_by)
  select e.code, e."openDate", e."firstDate", ip.id, coalesce(e.link, ''), coalesce(e.note, ''),
    (case when e.status in ('planned', 'preparing', 'firstout', 'opened') then e.status else 'planned' end)::public.schedule_status,
    coalesce(e."sentToNew", false), e."chainId"::uuid, e."legacyId", null
  from jsonb_to_recordset(coalesce(p -> 'schedule', '[]')) as e("legacyId" text, code text, "openDate" date,
    "firstDate" date, person text, status text, link text, note text, "sentToNew" boolean, "chainId" text)
  left join _imp_people ip on ip.name = nullif(btrim(e.person), '');
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('schedule_entries', v_n);

  insert into public.new_stories (team_id, code, link, gdrive, days, month_dates, split, promoted_story_id,
    from_schedule_id, done_at, created_at, chain_id, legacy_id, created_by)
  select t.id, n.code, coalesce(n.link, ''), coalesce(n.gdrive, ''),
    coalesce(nullif(array(select jsonb_array_elements_text(n.days)), '{}'), '{ไม่ระบุวัน}'),
    coalesce(array(select (jsonb_array_elements_text(n."monthDates"))::int), '{}'),
    case when n.split is null or jsonb_typeof(n.split) <> 'object' then null else
      jsonb_build_object(
        'from', (n.split ->> 'from')::int,
        'to', (n.split ->> 'to')::int,
        'order', coalesce((select jsonb_agg(to_jsonb(ipo.id) order by o.ord)
                           from jsonb_array_elements_text(coalesce(n.split -> 'order', '[]')) with ordinality as o(name, ord)
                           join _imp_people ipo on ipo.name = btrim(o.name)), '[]'::jsonb),
        'at', coalesce(to_jsonb(nullif(n.split ->> 'at', '')), to_jsonb(v_now)),
        'by', (select to_jsonb(ipb.id) from _imp_people ipb where ipb.name = nullif(btrim(n.split ->> 'by'), ''))
      )
    end,
    ps.id, fs.id, n."doneAt", coalesce(n."createdAt", v_now), n."chainId"::uuid, n."legacyId", null
  from jsonb_to_recordset(coalesce(p -> 'newStories', '[]')) as n("legacyId" text, "teamLegacyId" text, code text,
    link text, gdrive text, days jsonb, "monthDates" jsonb, "createdAt" timestamptz, split jsonb,
    "promotedStoryLegacyId" text, "fromScheduleLegacyId" text, "doneAt" timestamptz, "chainId" text)
  join public.teams t on t.legacy_id = n."teamLegacyId"
  left join public.stories ps on ps.legacy_id = n."promotedStoryLegacyId"
  left join public.schedule_entries fs on fs.legacy_id = n."fromScheduleLegacyId";
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('new_stories', v_n);

  perform set_config('app.chain_ok', 'off', true);

  insert into public.story_status (story_id, week_start, day, status, set_by, set_at)
  select s.id, x."weekStart", x.day, x.status, null, v_now
  from jsonb_to_recordset(coalesce(p -> 'storyStatus', '[]')) as x("storyLegacyId" text, "weekStart" date, day text, status text)
  join public.stories s on s.legacy_id = x."storyLegacyId";
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('story_status', v_n);

  insert into public.backlog_episodes (story_id, ep, owner_person_id, added_by)
  select s.id, x.ep, ip.id, null
  from jsonb_to_recordset(coalesce(p -> 'backlog', '[]')) as x("storyLegacyId" text, ep text, owner text)
  join public.stories s on s.legacy_id = x."storyLegacyId"
  left join _imp_people ip on ip.name = nullif(btrim(x.owner), '');
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('backlog_episodes', v_n);

  insert into public.new_story_ticks (new_story_id, person_id, ticked_at)
  select distinct on (ns.id, ip.id) ns.id, ip.id, coalesce(x."tickedAt", v_now)
  from jsonb_to_recordset(coalesce(p -> 'ticks', '[]')) as x("newStoryLegacyId" text, person text, "tickedAt" timestamptz)
  join public.new_stories ns on ns.legacy_id = x."newStoryLegacyId"
  join _imp_people ip on ip.name = nullif(btrim(x.person), '')
  order by ns.id, ip.id, x."tickedAt" nulls last;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('new_story_ticks', v_n);

  insert into public.team_notes (team_id, text, updated_by)
  select distinct on (t.id) t.id, x."text", null
  from jsonb_to_recordset(coalesce(p -> 'teamNotes', '[]')) as x("teamLegacyId" text, "text" text)
  join public.teams t on t.legacy_id = x."teamLegacyId"
  order by t.id;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('team_notes', v_n);

  insert into public.day_links (day, url, label, sort, created_by)
  select x.day, x.url, coalesce(x.label, ''), x.sort, null
  from jsonb_to_recordset(coalesce(p -> 'dayLinks', '[]')) as x(day text, url text, label text, sort double precision);
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('day_links', v_n);

  insert into public.day_links_archive (saved_at, saved_by, saved_by_name, links)
  select coalesce(x."savedAt", v_now), null, coalesce(x."savedByName", ''),
    coalesce((select jsonb_agg(jsonb_build_object('day', l.day, 'url', l.url, 'label', coalesce(l.label, '')) order by le.ord)
              from jsonb_array_elements(coalesce(x.links, '[]')) with ordinality as le(v, ord)
              cross join lateral jsonb_to_record(le.v) as l(day text, url text, label text)), '[]'::jsonb)
  from jsonb_to_recordset(coalesce(p -> 'dayLinksArchive', '[]')) as x("savedAt" timestamptz, "savedByName" text, links jsonb);
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('day_links_archive', v_n);

  insert into public.expenses (platform, amount, date, note, coins, reimbursed, legacy_id, created_by)
  select x.platform, x.amount, x.date, coalesce(x.note, ''), x.coins, coalesce(x.reimbursed, false), x."legacyId", null
  from jsonb_to_recordset(coalesce(p -> 'expenses', '[]')) as x("legacyId" text, platform text, amount numeric,
    date date, note text, coins numeric, reimbursed boolean);
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('expenses', v_n);

  insert into public.coin_usage (team_id, platform, coins, eps, story_id, date, note, by_person, created_at,
    legacy_id, created_by)
  select t.id, x.platform, x.coins,
    coalesce(array(select jsonb_array_elements_text(x.eps)), '{}'),
    s.id, x.date, coalesce(x.note, ''), ip.id, coalesce(x."createdAt", v_now), x."legacyId", null
  from jsonb_to_recordset(coalesce(p -> 'coinUsage', '[]')) as x("legacyId" text, "teamLegacyId" text, platform text,
    coins numeric, eps jsonb, "storyLegacyId" text, date date, note text, "byPerson" text, "createdAt" timestamptz)
  join public.teams t on t.legacy_id = x."teamLegacyId"
  left join public.stories s on s.legacy_id = x."storyLegacyId"
  left join _imp_people ip on ip.name = nullif(btrim(x."byPerson"), '');
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('coin_usage', v_n);

  -- income: last row per (story, month) wins
  insert into public.income (team_id, story_id, month, amount, created_at, legacy_id, created_by)
  select distinct on (s.id, x.month) t.id, s.id, x.month, x.amount, coalesce(x."createdAt", v_now), x."legacyId", null
  from jsonb_array_elements(coalesce(p -> 'income', '[]')) with ordinality as e(v, ord)
  cross join lateral jsonb_to_record(e.v) as x("legacyId" text, "teamLegacyId" text,
    "storyLegacyId" text, month text, amount numeric, "createdAt" timestamptz)
  join public.teams t on t.legacy_id = x."teamLegacyId"
  join public.stories s on s.legacy_id = x."storyLegacyId"
  order by s.id, x.month, e.ord desc;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('income', v_n);

  -- 5. split rotation per team
  update public.teams t
  set split_rotate = coalesce((
        select array_agg(ip.id order by r.ord)
        from jsonb_array_elements_text(coalesce(x."splitRotate", '[]')) with ordinality as r(name, ord)
        join _imp_people ip on ip.name = btrim(r.name)), '{}'),
      split_last = (select ip.id from _imp_people ip where ip.name = nullif(btrim(x."splitLast"), '')),
      split_next = coalesce(x."splitNext", 0)
  from jsonb_to_recordset(coalesce(p -> 'teams', '[]')) as x("legacyId" text, "splitRotate" jsonb, "splitLast" text, "splitNext" int)
  where t.legacy_id = x."legacyId";

  -- 6. link suggestions only (display names are user-editable, so never auto-link):
  -- unlinked payload people with exactly one same-named account that is not linked to anyone
  select coalesce(jsonb_agg(jsonb_build_object('personName', c.name, 'email', c.email) order by c.name), '[]'::jsonb)
  into v_suggest
  from (
    select pe.name, (array_agg(u.email))[1] as email
    from _imp_people ip
    join public.people pe on pe.id = ip.id and pe.user_id is null and pe.deleted_at is null
    join auth.users u on u.raw_user_meta_data ->> 'name' = pe.name
      and not exists (select 1 from public.people o where o.user_id = u.id)
    group by pe.id, pe.name
    having count(*) = 1
  ) c;

  perform set_config('app.importing', 'off', true);

  insert into public.app_state (key, value, updated_at)
  values ('last_import', jsonb_build_object('at', v_now, 'final', p_final, 'counts', v_counts), v_now)
  on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at;
  if p_final then
    insert into public.app_state (key, value, updated_at)
    values ('cutover_done', jsonb_build_object('at', v_now), v_now)
    on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at;
  end if;

  return jsonb_build_object('counts', v_counts, 'linkSuggestions', v_suggest);
end;
$$;
