-- Fixes from the whole-site review.
--  1. promote_new_story / new_story_from_schedule checked only the team the caller sends, so a
--     lead of team A could promote team B's card or send team B's schedule entry. Now the caller
--     must also be allowed on the source row's team (same rule as schedule_mark).
--  2. After a story moves team, its existing income rows keep the old team_id and the new lead
--     could not edit them. A lead of the story's current team may now edit them too; the row
--     keeps its original team (by design, see 009_money_rls_rpc).
--  3. Any member could delete day-link archive sets and nothing was recorded. Deleting is now
--     admin or team lead only, and deletions are audited.

-- ── 1. source-team checks ───────────────────────────────────────────────────
create or replace function public.promote_new_story(p_id uuid, p_story jsonb) returns uuid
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
  if not (public.is_admin() or public.is_lead_of(v_card.team_id)) then
    raise exception 'เฉพาะหัวหน้าทีม' using errcode = 'P0001';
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

create or replace function public.new_story_from_schedule(p_schedule uuid, p_new jsonb) returns uuid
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
  if not (public.is_admin() or public.is_lead_of(v_sched.team_id)
          or (v_sched.team_id is null and public.is_lead_anywhere())) then
    raise exception 'เฉพาะหัวหน้าทีม' using errcode = 'P0001';
  end if;
  if v_sched.sent_to_new then
    raise exception 'ส่งเข้าเรื่องเปิดใหม่แล้ว' using errcode = 'P0001';
  end if;

  v_r := jsonb_populate_record(null::public.new_stories, p_new);
  perform set_config('app.chain_ok', 'on', true);
  perform set_config('app.rpc', 'on', true);
  insert into public.new_stories (team_id, code, link, gdrive, dl_link, days, month_dates, from_schedule_id, chain_id)
  values (v_team, coalesce(v_r.code, ''), coalesce(v_r.link, ''), coalesce(v_r.gdrive, ''), coalesce(v_r.dl_link, ''),
          coalesce(nullif(v_r.days, '{}'), '{ไม่ระบุวัน}'), coalesce(v_r.month_dates, '{}'), p_schedule, v_sched.chain_id)
  returning id into v_id;
  perform set_config('app.chain_ok', '', true);
  update public.schedule_entries set sent_to_new = true where id = p_schedule;
  perform set_config('app.rpc', '', true);
  return v_id;
end;
$$;

-- ── 2. income follows the story's current team ──────────────────────────────
create or replace function public.set_income_internal(p_story uuid, p_month text, p_amount numeric) returns boolean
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
    if not (public.is_admin() or public.is_lead_of(v_row.team_id) or public.is_lead_of(v_team)) then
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

-- ── 3. archive deletes: leads/admin only, audited ───────────────────────────
drop policy day_links_archive_delete on public.day_links_archive;
create policy day_links_archive_delete on public.day_links_archive for delete to authenticated
  using ((public.is_admin() or public.is_lead_anywhere()) and not public.is_backup());

create trigger audit_day_links_archive after delete on public.day_links_archive
  for each row execute function public.audit_row();
