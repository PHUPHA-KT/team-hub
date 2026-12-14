-- Role-based RLS policies and guard triggers.
-- Does not touch app_kv / app_kv_history / kv_allowed (owned by the old app).
--
-- Guards run as the invoking user (security invoker) and only act when there is a
-- signed-in user (auth.uid() is not null). Migrations, seed and SQL-editor maintenance
-- run without a JWT and are not guarded, just as they bypass RLS.

-- ── Policy helpers (security definer: read membership without RLS) ──────────

-- Lead may edit a person who is in a live team they lead, or who is in no live team
-- and not linked to an account.
create function public.lead_can_edit_person(p_person uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_lead_anywhere() and (
    exists (
      select 1 from public.team_members tm
      join public.teams t on t.id = tm.team_id and t.deleted_at is null
      where tm.person_id = p_person and public.is_lead_of(tm.team_id)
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

-- Lead may add a live person who has no membership in any other live team and is
-- not linked to an admin or backup account (otherwise a lead could pull such a
-- person into their team and then rename them).
create function public.lead_can_add_member(p_team uuid, p_person uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_lead_of(p_team)
    and exists (select 1 from public.people p where p.id = p_person and p.deleted_at is null)
    and not exists (
      select 1 from public.people p
      join public.profiles pr on pr.user_id = p.user_id
      where p.id = p_person and (pr.is_admin or pr.is_backup)
    )
    and not exists (
      select 1 from public.team_members tm
      join public.teams t on t.id = tm.team_id and t.deleted_at is null
      where tm.person_id = p_person and tm.team_id <> p_team
    )
$$;

revoke all on function public.lead_can_edit_person(uuid), public.lead_can_add_member(uuid, uuid)
  from public, anon;
grant execute on function public.lead_can_edit_person(uuid), public.lead_can_add_member(uuid, uuid)
  to authenticated;

-- ── profiles ────────────────────────────────────────────────────────────────
-- No insert/delete policy: rows come from the auth trigger and cascade away.
create policy profiles_select on public.profiles for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin() or public.is_backup());
create policy profiles_update on public.profiles for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ── user_prefs ──────────────────────────────────────────────────────────────
create policy user_prefs_select on public.user_prefs for select to authenticated
  using (user_id = (select auth.uid()) or public.is_backup());
create policy user_prefs_insert on public.user_prefs for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy user_prefs_update on public.user_prefs for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy user_prefs_delete on public.user_prefs for delete to authenticated
  using (user_id = (select auth.uid()));

-- ── people ──────────────────────────────────────────────────────────────────
-- No delete policy: soft delete via deleted_at, admin only (guard below).
create policy people_select on public.people for select to authenticated
  using (true);
create policy people_insert on public.people for insert to authenticated
  with check (
    public.is_admin()
    or (public.is_lead_anywhere() and user_id is null and deleted_at is null)
  );
create policy people_update on public.people for update to authenticated
  using (public.is_admin() or public.lead_can_edit_person(id))
  with check (
    public.is_admin()
    or (public.lead_can_edit_person(id) and deleted_at is null)
  );

-- ── teams ───────────────────────────────────────────────────────────────────
create policy teams_select on public.teams for select to authenticated
  using (true);
create policy teams_insert on public.teams for insert to authenticated
  with check (public.is_admin());
create policy teams_update on public.teams for update to authenticated
  using (public.is_admin() or public.is_lead_of(id))
  with check (public.is_admin() or public.is_lead_of(id));
create policy teams_delete on public.teams for delete to authenticated
  using (public.is_admin());

-- ── team_members ────────────────────────────────────────────────────────────
-- A lead may remove members, and may remove their own lead row (step down);
-- the last-lead guard still applies.
create policy team_members_select on public.team_members for select to authenticated
  using (true);
create policy team_members_insert on public.team_members for insert to authenticated
  with check (
    public.is_admin()
    or (role = 'member' and public.lead_can_add_member(team_id, person_id))
  );
create policy team_members_update on public.team_members for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy team_members_delete on public.team_members for delete to authenticated
  using (
    public.is_admin()
    or (public.is_lead_of(team_id)
        and (role = 'member' or person_id = public.my_person_id()))
  );

-- ── Guard triggers (security invoker) ───────────────────────────────────────

create function public.guard_profiles() returns trigger
language plpgsql set search_path = public as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if not public.is_admin()
     and (new.is_admin is distinct from old.is_admin or new.is_backup is distinct from old.is_backup) then
    raise exception 'แก้ได้เฉพาะแอดมิน' using errcode = 'P0001';
  end if;
  if old.is_admin and not new.is_admin then
    perform pg_advisory_xact_lock(hashtext('public.profiles.is_admin'));
    if not exists (
      select 1 from public.profiles p where p.is_admin and p.user_id <> old.user_id
    ) then
      raise exception 'ต้องมีแอดมินอย่างน้อย 1 คน' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

create trigger guard_profiles before update on public.profiles
  for each row execute function public.guard_profiles();

create function public.guard_people() returns trigger
language plpgsql set search_path = public as $$
begin
  if auth.uid() is null or public.is_admin() then
    return new;
  end if;
  if new.user_id is distinct from old.user_id then
    raise exception 'เฉพาะแอดมินที่ผูกบัญชีได้' using errcode = 'P0001';
  end if;
  -- Non-admins may change only the name (this also rejects deleted_at, id, etc.).
  if (to_jsonb(new) - 'name') is distinct from (to_jsonb(old) - 'name') then
    raise exception 'แก้ได้เฉพาะแอดมิน' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger guard_people before update on public.people
  for each row execute function public.guard_people();

-- Non-admin inserts cannot forge provenance or carry a legacy name.
create function public.guard_people_insert() returns trigger
language plpgsql set search_path = public as $$
begin
  if auth.uid() is null or public.is_admin() then
    return new;
  end if;
  new.created_by := auth.uid();
  new.created_at := now();
  new.legacy_name := null;
  return new;
end;
$$;

create trigger guard_people_insert before insert on public.people
  for each row execute function public.guard_people_insert();

create function public.guard_teams() returns trigger
language plpgsql set search_path = public as $$
declare
  v_lead_cols constant text[] := array['name', 'split_rotate', 'split_last', 'split_next', 'sort'];
begin
  if auth.uid() is null then
    return coalesce(new, old);
  end if;
  if tg_op = 'UPDATE' and not public.is_admin()
     and (to_jsonb(new) - v_lead_cols) is distinct from (to_jsonb(old) - v_lead_cols) then
    raise exception 'แก้ได้เฉพาะแอดมิน' using errcode = 'P0001';
  end if;
  if (tg_op = 'DELETE' and old.deleted_at is null)
     or (tg_op = 'UPDATE' and new.deleted_at is not null and old.deleted_at is null) then
    if exists (
      select 1 from public.team_members tm
      join public.people p on p.id = tm.person_id and p.deleted_at is null
      where tm.team_id = old.id
    ) then
      raise exception 'ทีมนี้ยังมีสมาชิก ย้ายหรือเอาออกก่อน' using errcode = 'P0001';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;

create trigger guard_teams before update or delete on public.teams
  for each row execute function public.guard_teams();

create function public.guard_team_members() returns trigger
language plpgsql set search_path = public as $$
begin
  if auth.uid() is null then
    return coalesce(new, old);
  end if;
  if old.role = 'lead'
     and (tg_op = 'DELETE' or new.role <> 'lead' or new.team_id <> old.team_id) then
    perform pg_advisory_xact_lock(hashtext('public.team_members:' || old.team_id::text));
    if not exists (
      select 1 from public.team_members tm
      join public.people p on p.id = tm.person_id and p.deleted_at is null
      where tm.team_id = old.team_id and tm.role = 'lead' and tm.person_id <> old.person_id
    ) and exists (
      select 1 from public.team_members tm
      join public.people p on p.id = tm.person_id and p.deleted_at is null
      where tm.team_id = old.team_id and tm.person_id <> old.person_id
    ) then
      raise exception 'ทีมต้องมีหัวหน้าอย่างน้อย 1 คน' using errcode = 'P0001';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;

create trigger guard_team_members before update or delete on public.team_members
  for each row execute function public.guard_team_members();
