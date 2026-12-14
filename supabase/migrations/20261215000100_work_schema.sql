-- Phase 2: work schema — stories, status, backlog, day links.
-- RLS is enabled with no policies yet; policies and RPCs arrive in the next migration.
-- Does not touch app_kv / app_kv_history / kv_allowed (owned by the old app).

-- ── stories ─────────────────────────────────────────────────────────────────
create table public.stories (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id),
  person_id uuid references public.people (id),
  code text not null default '',
  name text not null default '',
  orig_name text not null default '',
  link text not null default '',
  gdrive text not null default '',
  days text[] not null default '{ไม่ระบุวัน}',
  month_dates int[] not null default '{}',
  month_dates_since date,
  last_ep text,
  coins_per_ep numeric check (coins_per_ep > 0),
  dropped text check (dropped in ('ended', 'lc', 'hiatus', 'finished')),
  pause_until date,
  lc_checked_at timestamptz,
  lc_checked_by uuid references public.people (id),
  lc_found boolean not null default false,
  season_checked_at timestamptz,
  season_checked_by uuid references public.people (id),
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  created_by uuid default auth.uid(),
  deleted_at timestamptz,
  legacy_id text unique,
  constraint stories_name_present check (btrim(name) <> '' or btrim(orig_name) <> ''),
  constraint stories_days_valid check (
    cardinality(days) >= 1
    and days <@ array['จันทร์','อังคาร','พุธ','พฤหัสบดี','ศุกร์','เสาร์','อาทิตย์','ตามวันที่','ไม่ระบุวัน','จบแล้ว']::text[]
  ),
  constraint stories_days_exclusive check (
    cardinality(days) = 1 or not (days && array['ตามวันที่','ไม่ระบุวัน','จบแล้ว']::text[])
  ),
  constraint stories_month_dates_range check (1 <= all (month_dates) and 31 >= all (month_dates))
);
create unique index stories_code_live_uniq on public.stories (lower(btrim(code)))
  where deleted_at is null and btrim(code) <> '';
create index stories_team_idx on public.stories (team_id) where deleted_at is null;
create index stories_person_idx on public.stories (person_id) where deleted_at is null;

-- ── story_status ────────────────────────────────────────────────────────────
-- day: weekday name (or ไม่ระบุวัน/จบแล้ว); for by-date stories the occurrence date YYYY-MM-DD.
create table public.story_status (
  story_id uuid not null references public.stories (id) on delete cascade,
  week_start date not null,
  day text not null,
  status text not null check (status in ('done', 'skipped', 'delayed')),
  set_by uuid default auth.uid(),
  set_at timestamptz default now(),
  primary key (story_id, week_start, day)
);
create index story_status_week_idx on public.story_status (week_start);

-- ── backlog_episodes ────────────────────────────────────────────────────────
create table public.backlog_episodes (
  id uuid primary key default gen_random_uuid(),
  story_id uuid not null references public.stories (id) on delete cascade,
  ep text not null check (length(btrim(ep)) between 1 and 30),
  ep_key text not null,
  owner_person_id uuid references public.people (id), -- null = the story's current owner
  added_at timestamptz default now(),
  added_by uuid default auth.uid(),
  done_at timestamptz,
  done_by uuid,
  deleted_at timestamptz
);
create unique index backlog_episodes_live_uniq on public.backlog_episodes (story_id, ep_key)
  where done_at is null and deleted_at is null;
create index backlog_episodes_story_idx on public.backlog_episodes (story_id);

create function public.backlog_set_ep_key() returns trigger
language plpgsql as $$
declare v text := btrim(new.ep);
begin
  if v ~ '^-?\d+(\.\d+)?$' then
    new.ep_key := 'n:' || trim_scale(v::numeric)::text;
  else
    new.ep_key := 's:' || lower(v);
  end if;
  return new;
end;
$$;
create trigger backlog_episodes_ep_key before insert or update of ep on public.backlog_episodes
  for each row execute function public.backlog_set_ep_key();

-- ── day_links ───────────────────────────────────────────────────────────────
create table public.day_links (
  id uuid primary key default gen_random_uuid(),
  day text not null check (day in ('จันทร์','อังคาร','พุธ','พฤหัสบดี','ศุกร์','เสาร์','อาทิตย์')),
  url text not null,
  label text not null default '',
  sort double precision not null,
  created_at timestamptz default now(),
  created_by uuid default auth.uid(),
  updated_at timestamptz default now()
);

create table public.day_links_archive (
  id uuid primary key default gen_random_uuid(),
  saved_at timestamptz default now(),
  saved_by uuid default auth.uid(),
  saved_by_name text not null default '',
  links jsonb not null -- array of {day,url,label}
);

-- ── updated_at ──────────────────────────────────────────────────────────────
create function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
create trigger stories_touch before update on public.stories
  for each row execute function public.touch_updated_at();
create trigger day_links_touch before update on public.day_links
  for each row execute function public.touch_updated_at();

-- ── audit ───────────────────────────────────────────────────────────────────
alter table public.audit_log add column story_id uuid;
create index audit_log_story_idx on public.audit_log (story_id) where story_id is not null;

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
  end if;

  insert into public.audit_log (table_name, row_id, team_id, story_id, action, diff)
  values (tg_table_name, v_row_id, v_team, v_story, lower(tg_op), v_diff);

  return coalesce(new, old);
end;
$$;
revoke all on function public.audit_row() from public, anon, authenticated;

create trigger audit_stories after insert or update or delete on public.stories
  for each row execute function public.audit_row();
create trigger audit_story_status after insert or update or delete on public.story_status
  for each row execute function public.audit_row();
create trigger audit_backlog_episodes after insert or update or delete on public.backlog_episodes
  for each row execute function public.audit_row();
create trigger audit_day_links after insert or update or delete on public.day_links
  for each row execute function public.audit_row();

-- ── RLS + grants (policies come in the next migration) ──────────────────────
alter table public.stories enable row level security;
alter table public.story_status enable row level security;
alter table public.backlog_episodes enable row level security;
alter table public.day_links enable row level security;
alter table public.day_links_archive enable row level security;

revoke all on public.stories, public.story_status, public.backlog_episodes,
  public.day_links, public.day_links_archive from anon;
revoke all on public.stories, public.story_status, public.backlog_episodes,
  public.day_links, public.day_links_archive from authenticated;
grant select, insert, update, delete on public.stories, public.backlog_episodes, public.day_links to authenticated;
grant select, insert, delete on public.story_status, public.day_links_archive to authenticated;

-- ── realtime ────────────────────────────────────────────────────────────────
alter publication supabase_realtime add table
  public.stories, public.story_status, public.backlog_episodes, public.day_links, public.day_links_archive;
