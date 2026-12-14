-- Phase 5 (task 1): ops schema — app state, backup status, FK actions, nightly trash purge.

-- ── app_state (written only by RPCs) ────────────────────────────────────────
create table public.app_state (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz default now()
);
alter table public.app_state enable row level security;
revoke all on public.app_state from anon, authenticated;
grant select on public.app_state to authenticated;
create policy app_state_select on public.app_state for select to authenticated
  using (public.is_admin() or public.is_backup());

-- ── backup_status (single row) ──────────────────────────────────────────────
create table public.backup_status (
  id boolean primary key default true check (id),
  at timestamptz not null,
  counts jsonb not null
);
alter table public.backup_status enable row level security;
revoke all on public.backup_status from anon, authenticated;
grant select on public.backup_status to authenticated;
create policy backup_status_select on public.backup_status for select to authenticated
  using (true);

create function public.record_backup(p_counts jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_backup() then
    raise exception 'เฉพาะบัญชี backup' using errcode = 'P0001';
  end if;
  insert into public.backup_status (id, at, counts) values (true, now(), coalesce(p_counts, '{}'::jsonb))
  on conflict (id) do update set at = excluded.at, counts = excluded.counts;
end;
$$;

create function public.admin_set_backup(p_user uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'เฉพาะแอดมิน' using errcode = 'P0001';
  end if;
  if p_on and exists (select 1 from public.profiles where user_id = p_user and is_admin) then
    raise exception 'บัญชีแอดมินเป็น backup ไม่ได้' using errcode = 'P0001';
  end if;
  update public.profiles set is_backup = p_on where user_id = p_user;
  if not found then
    raise exception 'ไม่พบบัญชีนี้' using errcode = 'P0001';
  end if;
end;
$$;

-- ── profiles guard: an account can never be both admin and backup ──────────
-- Same body as the guard in 20261214000200_rls.sql plus the first check (it also holds for
-- updates that run without a JWT).
create or replace function public.guard_profiles() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.is_admin and new.is_backup then
    raise exception 'บัญชีแอดมินเป็น backup ไม่ได้' using errcode = 'P0001';
  end if;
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

-- ── FK actions (so a purge never trips a foreign key) ───────────────────────
alter table public.coin_usage drop constraint coin_usage_story_id_fkey;
alter table public.coin_usage add constraint coin_usage_story_id_fkey
  foreign key (story_id) references public.stories (id) on delete set null;
alter table public.coin_usage drop constraint coin_usage_backlog_ep_id_fkey;
alter table public.coin_usage add constraint coin_usage_backlog_ep_id_fkey
  foreign key (backlog_ep_id) references public.backlog_episodes (id) on delete set null;
alter table public.income drop constraint income_story_id_fkey;
alter table public.income add constraint income_story_id_fkey
  foreign key (story_id) references public.stories (id) on delete cascade;
alter table public.new_stories drop constraint new_stories_promoted_story_id_fkey;
alter table public.new_stories add constraint new_stories_promoted_story_id_fkey
  foreign key (promoted_story_id) references public.stories (id) on delete set null;
alter table public.new_stories drop constraint new_stories_from_schedule_id_fkey;
alter table public.new_stories add constraint new_stories_from_schedule_id_fkey
  foreign key (from_schedule_id) references public.schedule_entries (id) on delete set null;

-- ── purge_trash: hard-delete rows soft-deleted more than 30 days ago ────────
-- people and teams are never purged. Children first.
create function public.purge_trash() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_cut timestamptz := now() - interval '30 days';
  v_res jsonb := '{}'::jsonb;
  n int;
begin
  delete from public.coin_usage where deleted_at < v_cut;
  get diagnostics n = row_count; v_res := v_res || jsonb_build_object('coin_usage', n);
  delete from public.income where deleted_at < v_cut;
  get diagnostics n = row_count; v_res := v_res || jsonb_build_object('income', n);
  delete from public.new_stories where deleted_at < v_cut;
  get diagnostics n = row_count; v_res := v_res || jsonb_build_object('new_stories', n);
  delete from public.expenses where deleted_at < v_cut;
  get diagnostics n = row_count; v_res := v_res || jsonb_build_object('expenses', n);
  delete from public.schedule_entries where deleted_at < v_cut;
  get diagnostics n = row_count; v_res := v_res || jsonb_build_object('schedule_entries', n);
  delete from public.backlog_episodes where deleted_at < v_cut;
  get diagnostics n = row_count; v_res := v_res || jsonb_build_object('backlog_episodes', n);
  delete from public.stories where deleted_at < v_cut;
  get diagnostics n = row_count; v_res := v_res || jsonb_build_object('stories', n);
  return v_res;
end;
$$;

revoke all on function public.record_backup(jsonb), public.admin_set_backup(uuid, boolean) from public, anon;
grant execute on function public.record_backup(jsonb), public.admin_set_backup(uuid, boolean) to authenticated;
revoke all on function public.purge_trash() from public, anon, authenticated;

-- ── nightly schedule: 20:00 UTC = 03:00 Bangkok ─────────────────────────────
create extension if not exists pg_cron;
select cron.schedule('purge-trash', '0 20 * * *', 'select public.purge_trash()');
