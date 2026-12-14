-- Phase 3 (task 1): schedule entries, new stories, ticks, team notes, and chain-scoped code claims.
-- RLS is enabled with no policies yet; policies and RPCs arrive in later migrations.

-- ── code keys ───────────────────────────────────────────────────────────────
-- Keys: s:<series>-<n> for every CODE_SERIES ('18','11') hit (leading zeros dropped),
-- else c:<normalized code> when non-empty, else none. Sorted and distinct.
create function public.code_keys(p_code text) returns text[]
language plpgsql immutable as $$
declare
  v_code text := lower(btrim(coalesce(p_code, '')));
  v_series text;
  v_m text[];
  v_keys text[] := '{}';
  v_n text;
begin
  if v_code = '' then
    return '{}';
  end if;
  foreach v_series in array array['18', '11'] loop
    for v_m in select regexp_matches(v_code, '(?:^|-)' || v_series || '-([0-9]+)(?![0-9])', 'g') loop
      v_n := ltrim(v_m[1], '0');
      if v_n = '' then v_n := '0'; end if;
      v_keys := v_keys || ('s:' || v_series || '-' || v_n);
    end loop;
  end loop;
  if cardinality(v_keys) = 0 then
    return array['c:' || v_code];
  end if;
  return (select array_agg(k order by k collate "C") from (select distinct unnest(v_keys) as k) t);
end;
$$;

create type public.schedule_status as enum ('planned', 'preparing', 'firstout', 'opened');

-- ── schedule_entries ────────────────────────────────────────────────────────
create table public.schedule_entries (
  id uuid primary key default gen_random_uuid(),
  team_id uuid references public.teams (id),
  code text not null default '',
  open_date date,
  first_date date,
  person_id uuid references public.people (id),
  link text not null default '',
  note text not null default '',
  status public.schedule_status not null default 'planned',
  sent_to_new boolean not null default false,
  chain_id uuid not null default gen_random_uuid(),
  code_keys text[] generated always as (public.code_keys(code)) stored,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  created_by uuid default auth.uid(),
  deleted_at timestamptz,
  legacy_id text unique
);

-- ── new_stories ─────────────────────────────────────────────────────────────
create table public.new_stories (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id),
  code text not null default '',
  link text not null default '',
  gdrive text not null default '',
  days text[] not null default '{ไม่ระบุวัน}',
  month_dates int[] not null default '{}',
  split jsonb,
  promoted_story_id uuid references public.stories (id),
  from_schedule_id uuid references public.schedule_entries (id),
  done_at timestamptz,
  chain_id uuid not null default gen_random_uuid(),
  code_keys text[] generated always as (public.code_keys(code)) stored,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  created_by uuid default auth.uid(),
  deleted_at timestamptz,
  legacy_id text unique,
  -- Same shape rules as stories (phase 2): a bad day would otherwise crash the card.
  constraint new_stories_days_valid check (
    cardinality(days) >= 1
    and days <@ array['จันทร์','อังคาร','พุธ','พฤหัสบดี','ศุกร์','เสาร์','อาทิตย์','ตามวันที่','ไม่ระบุวัน','จบแล้ว']::text[]
  ),
  constraint new_stories_days_exclusive check (
    cardinality(days) = 1 or not (days && array['ตามวันที่','ไม่ระบุวัน','จบแล้ว']::text[])
  ),
  constraint new_stories_month_dates_range check (1 <= all (month_dates) and 31 >= all (month_dates))
);
create index new_stories_team_idx on public.new_stories (team_id) where deleted_at is null;

-- ── new_story_ticks ─────────────────────────────────────────────────────────
create table public.new_story_ticks (
  new_story_id uuid not null references public.new_stories (id) on delete cascade,
  person_id uuid not null references public.people (id),
  ticked_at timestamptz default now(),
  primary key (new_story_id, person_id)
);

-- ── team_notes ──────────────────────────────────────────────────────────────
create table public.team_notes (
  team_id uuid primary key references public.teams (id) on delete cascade,
  text text not null default '',
  updated_at timestamptz default now(),
  updated_by uuid default auth.uid()
);

-- ── stories: chain + keys ───────────────────────────────────────────────────
alter table public.stories
  add column chain_id uuid not null default gen_random_uuid(),
  add column code_keys text[] generated always as (public.code_keys(code)) stored;
-- stories_code_live_uniq stays as-is.

create index stories_chain_idx on public.stories (chain_id) where deleted_at is null;
create index stories_code_keys_idx on public.stories using gin (code_keys);
create index new_stories_code_keys_idx on public.new_stories using gin (code_keys);
create index schedule_entries_code_keys_idx on public.schedule_entries using gin (code_keys);

-- ── chain_id: set by the DB, immutable ──────────────────────────────────────
create function public.set_chain_id() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if coalesce(current_setting('app.chain_ok', true), '') <> 'on' then
      new.chain_id := gen_random_uuid();
    end if;
  elsif new.chain_id is distinct from old.chain_id then
    raise exception 'แก้สายรหัสไม่ได้';
  end if;
  return new;
end;
$$;

-- ── claims: a key may be held only within one chain (soft-deleted rows count) ─
-- Uses code_keys(NEW.code): the generated column is not computed yet in BEFORE triggers.
-- security definer: RLS must not hide other teams' rows from the checks.
-- On UPDATE only keys that are new relative to OLD.code are checked (and locked), so rows that
-- already clash can still be edited.
create function public.claim_code_keys() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  k text;
  v_old text[] := '{}';
begin
  if tg_op = 'UPDATE' then
    v_old := public.code_keys(old.code);
  end if;
  foreach k in array public.code_keys(new.code) loop
    continue when k = any (v_old);
    perform pg_advisory_xact_lock(hashtext('code:' || k));
    if exists (select 1 from public.stories x where x.code_keys @> array[k] and x.chain_id <> new.chain_id and x.id <> new.id)
      or exists (select 1 from public.new_stories x where x.code_keys @> array[k] and x.chain_id <> new.chain_id and x.id <> new.id)
      or exists (select 1 from public.schedule_entries x where x.code_keys @> array[k] and x.chain_id <> new.chain_id and x.id <> new.id)
    then
      raise exception 'รหัสนี้มีอยู่แล้ว' using errcode = '23505';
    end if;
  end loop;
  return new;
end;
$$;
revoke all on function public.claim_code_keys() from public, anon, authenticated;

-- Trigger names order alphabetically: a_ (chain) runs before b_ (claim).
create trigger a_set_chain_id_ins before insert on public.stories
  for each row execute function public.set_chain_id();
create trigger a_set_chain_id_upd before update on public.stories
  for each row execute function public.set_chain_id();
create trigger b_claim_code_keys before insert or update of code, chain_id on public.stories
  for each row execute function public.claim_code_keys();

create trigger a_set_chain_id_ins before insert on public.new_stories
  for each row execute function public.set_chain_id();
create trigger a_set_chain_id_upd before update on public.new_stories
  for each row execute function public.set_chain_id();
create trigger b_claim_code_keys before insert or update of code, chain_id on public.new_stories
  for each row execute function public.claim_code_keys();

create trigger a_set_chain_id_ins before insert on public.schedule_entries
  for each row execute function public.set_chain_id();
create trigger a_set_chain_id_upd before update on public.schedule_entries
  for each row execute function public.set_chain_id();
create trigger b_claim_code_keys before insert or update of code, chain_id on public.schedule_entries
  for each row execute function public.claim_code_keys();

-- ── updated_at ──────────────────────────────────────────────────────────────
-- Same as phase 2 but ignores code_keys: a stored generated column is not yet computed in
-- BEFORE triggers, so new.code_keys would always look different from old.code_keys.
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  if (to_jsonb(new) - 'updated_at' - 'code_keys') is distinct from (to_jsonb(old) - 'updated_at' - 'code_keys') then
    new.updated_at := now();
  else
    new.updated_at := old.updated_at;
  end if;
  return new;
end;
$$;
create trigger schedule_entries_touch before update on public.schedule_entries
  for each row execute function public.touch_updated_at();
create trigger new_stories_touch before update on public.new_stories
  for each row execute function public.touch_updated_at();
create function public.team_notes_touch() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;
create trigger team_notes_touch before update on public.team_notes
  for each row execute function public.team_notes_touch();

-- ── audit ───────────────────────────────────────────────────────────────────
create or replace function public.audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_row jsonb;
  v_new jsonb;
  v_old jsonb;
  v_diff jsonb;
  v_row_id text;
  v_team uuid;
  v_story uuid;
begin
  if tg_op = 'INSERT' then
    v_row := to_jsonb(new);
    v_diff := v_row;
  elsif tg_op = 'DELETE' then
    v_row := to_jsonb(old);
    v_diff := v_row;
  else
    v_new := to_jsonb(new);
    v_old := to_jsonb(old);
    v_row := v_new;
    select coalesce(jsonb_object_agg(n.key, jsonb_build_array(v_old -> n.key, n.value)), '{}'::jsonb)
      into v_diff
      from jsonb_each(v_new) n
      where v_old -> n.key is distinct from n.value;
    if v_diff = '{}'::jsonb then
      return new; -- no-op update, nothing to record
    end if;
  end if;

  v_row_id := case
    when tg_table_name = 'story_status'
      then (v_row ->> 'story_id') || ':' || (v_row ->> 'week_start') || ':' || (v_row ->> 'day')
    when tg_table_name = 'new_story_ticks'
      then (v_row ->> 'new_story_id') || ':' || (v_row ->> 'person_id')
    when tg_table_name = 'team_notes' then v_row ->> 'team_id'
    when v_row ? 'id' then v_row ->> 'id'
    when v_row ? 'team_id' and v_row ? 'person_id' then (v_row ->> 'team_id') || ':' || (v_row ->> 'person_id')
    when v_row ? 'user_id' then v_row ->> 'user_id'
    else null
  end;
  v_team := case when v_row ? 'team_id' then (v_row ->> 'team_id')::uuid else null end;

  if tg_table_name = 'stories' then
    v_story := (v_row ->> 'id')::uuid;
  elsif tg_table_name in ('story_status', 'backlog_episodes') then
    v_story := (v_row ->> 'story_id')::uuid;
    select s.team_id into v_team from public.stories s where s.id = v_story;
  elsif tg_table_name = 'new_story_ticks' then
    select n.team_id into v_team from public.new_stories n where n.id = (v_row ->> 'new_story_id')::uuid;
  end if;

  insert into public.audit_log (table_name, row_id, team_id, story_id, action, diff)
  values (tg_table_name, v_row_id, v_team, v_story, lower(tg_op), v_diff);

  return coalesce(new, old);
end;
$$;
revoke all on function public.audit_row() from public, anon, authenticated;

create trigger audit_schedule_entries after insert or update or delete on public.schedule_entries
  for each row execute function public.audit_row();
create trigger audit_new_stories after insert or update or delete on public.new_stories
  for each row execute function public.audit_row();
create trigger audit_new_story_ticks after insert or update or delete on public.new_story_ticks
  for each row execute function public.audit_row();
create trigger audit_team_notes after insert or update or delete on public.team_notes
  for each row execute function public.audit_row();

-- ── RLS + grants (policies come later) ──────────────────────────────────────
alter table public.schedule_entries enable row level security;
alter table public.new_stories enable row level security;
alter table public.new_story_ticks enable row level security;
alter table public.team_notes enable row level security;

revoke all on public.schedule_entries, public.new_stories, public.new_story_ticks, public.team_notes from anon;
revoke all on public.schedule_entries, public.new_stories, public.new_story_ticks, public.team_notes from authenticated;
grant select, insert, update, delete on public.schedule_entries, public.new_stories to authenticated;
grant select, insert, delete on public.new_story_ticks to authenticated;
grant select, insert, update on public.team_notes to authenticated;

-- ── realtime ────────────────────────────────────────────────────────────────
alter publication supabase_realtime add table
  public.schedule_entries, public.new_stories, public.new_story_ticks, public.team_notes;
