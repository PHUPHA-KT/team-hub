-- Phase 4 (task 2): money RLS, column grants, coin recording and RPCs.
-- Earlier migrations are not edited: changed functions use create or replace with the same signatures.

-- ── helper fixes (review carry-overs from the schema migration) ─────────────
create or replace function public.link_host(p_link text) returns text
language plpgsql immutable as $$
declare
  v text := lower(btrim(coalesce(p_link, '')));
begin
  if v = '' then
    return null;
  end if;
  v := regexp_replace(v, '^[a-z][a-z0-9+.-]*://', '');
  v := split_part(split_part(split_part(split_part(v, '/', 1), '?', 1), '#', 1), ':', 1);
  v := btrim(regexp_replace(v, '^www\.', ''));
  if v = '' then
    return null;
  end if;
  return v;
end;
$$;

-- Exact suffix comparison (no LIKE wildcards), empty hosts ignored.
create or replace function public.story_platform(p_link text) returns text
language sql stable as $$
  select p.key
  from public.coin_platforms p,
       lateral (select coalesce(public.link_host(p.host), lower(btrim(p.host))) as h) ph
  where btrim(p.host) <> ''
    and ph.h <> ''
    and public.link_host(p_link) is not null
    and (public.link_host(p_link) = ph.h
         or right(public.link_host(p_link), length(ph.h) + 1) = '.' || ph.h)
  order by p.sort
  limit 1;
$$;

-- ── column-level update grants (no delete on any money table) ───────────────
revoke update on public.coin_usage, public.expenses, public.coin_platforms from authenticated;
grant update (note, deleted_at) on public.coin_usage to authenticated;
grant update (platform, amount, date, note, coins, reimbursed, deleted_at) on public.expenses to authenticated;
grant update (label, host, per_ep, unit, packs, sort) on public.coin_platforms to authenticated;

-- ── policies ────────────────────────────────────────────────────────────────
create policy coin_platforms_select on public.coin_platforms for select to authenticated using (true);
create policy coin_platforms_insert on public.coin_platforms for insert to authenticated
  with check (public.is_admin());
create policy coin_platforms_update on public.coin_platforms for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy expenses_select on public.expenses for select to authenticated
  using (public.is_admin() or public.is_backup() or public.is_lead_anywhere());
create policy expenses_insert on public.expenses for insert to authenticated
  with check (not public.is_backup() and (public.is_admin() or public.is_lead_anywhere()));
create policy expenses_update on public.expenses for update to authenticated
  using (not public.is_backup()
         and (public.is_admin() or (created_by = auth.uid() and public.is_lead_anywhere())))
  with check (not public.is_backup()
         and (public.is_admin() or (created_by = auth.uid() and public.is_lead_anywhere())));

create policy coin_usage_select on public.coin_usage for select to authenticated
  using (public.is_admin() or public.is_backup() or public.is_lead_of(team_id));
create policy coin_usage_insert on public.coin_usage for insert to authenticated
  with check (not public.is_backup() and (public.is_admin() or public.is_lead_of(team_id))
              and story_id is null and backlog_ep_id is null);
create policy coin_usage_update on public.coin_usage for update to authenticated
  using (not public.is_backup() and (public.is_admin() or public.is_lead_of(team_id)))
  with check (not public.is_backup() and (public.is_admin() or public.is_lead_of(team_id)));

create policy income_select on public.income for select to authenticated
  using (public.is_admin() or public.is_backup() or public.is_lead_of(team_id));

-- ── expenses guard: created_by is the caller on insert, immutable on update ─
create function public.guard_expenses() returns trigger
language plpgsql set search_path = public as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
  elsif new.created_by is distinct from old.created_by then
    raise exception 'แก้ผู้บันทึกไม่ได้' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger guard_expenses before insert or update on public.expenses
  for each row execute function public.guard_expenses();

-- ── coin usage recording ────────────────────────────────────────────────────
-- One row per newly added backlog episode. Silent no-op without a platform or with per <= 0.
create function public.record_coin_use(p_story uuid, p_ep_id uuid, p_ep text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_story public.stories;
  v_platform text;
  v_per numeric;
begin
  select * into v_story from public.stories where id = p_story;
  if not found then
    return;
  end if;
  v_platform := public.story_platform(v_story.link);
  if v_platform is null then
    return;
  end if;
  v_per := case when coalesce(v_story.coins_per_ep, 0) > 0 then v_story.coins_per_ep
                else (select per_ep from public.coin_platforms where key = v_platform) end;
  if v_per is null or v_per <= 0 then
    return;
  end if;
  insert into public.coin_usage (team_id, platform, coins, eps, story_id, backlog_ep_id)
  values (v_story.team_id, v_platform, v_per, array[p_ep], p_story, p_ep_id);
end;
$$;

-- Returns how many episodes were actually added; keys already live are skipped (idempotent).
create or replace function public.add_backlog(p_story uuid, p_eps text[]) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_ep text;
  v_added int := 0;
  v_n int;
  v_id uuid;
begin
  perform public.assert_can_work(p_story);
  foreach v_ep in array coalesce(p_eps, '{}') loop
    v_ep := btrim(v_ep);
    continue when v_ep is null or v_ep = '';
    v_id := null;
    insert into public.backlog_episodes (story_id, ep, added_by)
    values (p_story, v_ep, auth.uid())
    on conflict (story_id, ep_key) where done_at is null and deleted_at is null do nothing
    returning id into v_id;
    get diagnostics v_n = row_count;
    v_added := v_added + v_n;
    if v_id is not null then
      perform public.record_coin_use(p_story, v_id, v_ep);
    end if;
  end loop;
  return v_added;
end;
$$;

-- "เพิ่มผิด": also refunds the episode's usage row.
create or replace function public.remove_backlog(p_ep uuid) returns void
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
  if found then
    update public.coin_usage set deleted_at = now() where backlog_ep_id = p_ep and deleted_at is null;
  end if;
end;
$$;

-- ── coin RPCs ───────────────────────────────────────────────────────────────
create function public.coin_platform_totals() returns table (platform text, used numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.is_admin() or public.is_backup() or public.is_lead_anywhere()) then
    raise exception 'เฉพาะหัวหน้าทีม' using errcode = 'P0001';
  end if;
  return query
    select cu.platform, sum(cu.coins)
    from public.coin_usage cu
    where cu.deleted_at is null
    group by cu.platform;
end;
$$;

create function public.recalc_story_coins(p_story uuid, p_apply boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_story public.stories;
  v_platform text;
  v_per numeric;
  v_rows int;
  v_eps int;
  v_before numeric;
  v_after numeric;
  v_zero constant jsonb := '{"rows":0,"eps":0,"before":0,"after":0}';
begin
  if not (public.can_lead_story(p_story) or public.is_admin()) then
    raise exception 'เฉพาะหัวหน้าทีม' using errcode = 'P0001';
  end if;
  select * into v_story from public.stories where id = p_story;
  if not found then
    return v_zero;
  end if;
  v_platform := public.story_platform(v_story.link);
  if v_platform is null then
    return v_zero;
  end if;
  v_per := case when coalesce(v_story.coins_per_ep, 0) > 0 then v_story.coins_per_ep
                else (select per_ep from public.coin_platforms where key = v_platform) end;
  if v_per is null or v_per <= 0 then
    return v_zero;
  end if;
  select count(*), coalesce(sum(cardinality(eps)), 0), coalesce(sum(coins), 0),
         coalesce(sum(v_per * cardinality(eps)), 0)
    into v_rows, v_eps, v_before, v_after
  from public.coin_usage
  where story_id = p_story and backlog_ep_id is not null and deleted_at is null
    and platform = v_platform and coins <> v_per * cardinality(eps);
  if p_apply and v_rows > 0 then
    update public.coin_usage set coins = v_per * cardinality(eps)
    where story_id = p_story and backlog_ep_id is not null and deleted_at is null
      and platform = v_platform and coins <> v_per * cardinality(eps);
  end if;
  return jsonb_build_object('rows', v_rows, 'eps', v_eps, 'before', v_before, 'after', v_after);
end;
$$;

-- ── income ──────────────────────────────────────────────────────────────────
-- Internal: returns true when the stored amount changed.
create function public.set_income_internal(p_story uuid, p_month text, p_amount numeric) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_team uuid;
  v_row public.income;
  v_amount numeric := case when p_amount = 0 then null else p_amount end;
begin
  if public.is_backup() then
    raise exception 'ไม่มีสิทธิ์ในทีมนี้' using errcode = 'P0001';
  end if;
  if p_month is null or p_month !~ '^\d{4}-(0[1-9]|1[0-2])$' then
    raise exception 'ใส่ยอดเดือนให้ถูก' using errcode = 'P0001';
  end if;
  select team_id into v_team from public.stories where id = p_story and deleted_at is null;
  if v_team is null then
    raise exception 'ไม่พบเรื่องนี้' using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtext('income:' || p_story::text || p_month));
  select * into v_row from public.income
  where story_id = p_story and month = p_month and deleted_at is null for update;
  if found then
    if not (public.is_admin() or public.is_lead_of(v_row.team_id)) then
      raise exception 'ไม่มีสิทธิ์ในทีมนี้' using errcode = 'P0001';
    end if;
    if v_amount is null then
      update public.income set deleted_at = now() where id = v_row.id;
      return true;
    elsif v_amount <> v_row.amount then
      update public.income set amount = v_amount where id = v_row.id;
      return true;
    end if;
    return false;
  end if;
  if not (public.is_admin() or public.is_lead_of(v_team)) then
    raise exception 'ไม่มีสิทธิ์ในทีมนี้' using errcode = 'P0001';
  end if;
  if v_amount is null then
    return false;
  end if;
  insert into public.income (team_id, story_id, month, amount) values (v_team, p_story, p_month, v_amount);
  return true;
end;
$$;

create function public.set_income(p_story uuid, p_month text, p_amount numeric) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.set_income_internal(p_story, p_month, p_amount);
end;
$$;

create function public.import_income(p_rows jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare
  r jsonb;
  v_changed int := 0;
begin
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'ข้อมูลไม่ถูกต้อง' using errcode = 'P0001';
  end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    if public.set_income_internal((r ->> 'story_id')::uuid, r ->> 'month', (r ->> 'amount')::numeric) then
      v_changed := v_changed + 1;
    end if;
  end loop;
  return v_changed;
end;
$$;

-- ── grants ──────────────────────────────────────────────────────────────────
revoke all on function public.record_coin_use(uuid, uuid, text), public.guard_expenses(),
  public.set_income_internal(uuid, text, numeric) from public, anon, authenticated;
revoke all on function public.coin_platform_totals(), public.recalc_story_coins(uuid, boolean),
  public.set_income(uuid, text, numeric), public.import_income(jsonb) from public, anon;
grant execute on function public.coin_platform_totals(), public.recalc_story_coins(uuid, boolean),
  public.set_income(uuid, text, numeric), public.import_income(jsonb) to authenticated;
