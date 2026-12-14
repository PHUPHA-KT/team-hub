-- Core schema: people, teams, membership, profiles, prefs + role helpers.
-- Does not touch app_kv / app_kv_history / kv_allowed (owned by the old app).

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  is_admin boolean not null default false,
  is_backup boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.people (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  user_id uuid unique references auth.users (id) on delete set null,
  legacy_name text,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  deleted_at timestamptz,
  constraint people_name_check check (name = btrim(name) and name <> '')
);
create unique index people_name_live_uniq on public.people (name) where deleted_at is null;

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  sort int not null default 0,
  split_rotate uuid[] not null default '{}',
  split_last uuid,
  split_next int not null default 0,
  legacy_id text unique,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create unique index teams_name_live_uniq on public.teams (name) where deleted_at is null;

create table public.team_members (
  team_id uuid not null references public.teams (id) on delete cascade,
  person_id uuid not null references public.people (id) on delete cascade,
  role text not null check (role in ('lead', 'member')),
  created_at timestamptz not null default now(),
  primary key (team_id, person_id)
);
create index team_members_person_idx on public.team_members (person_id);

create table public.user_prefs (
  user_id uuid primary key references auth.users (id) on delete cascade,
  theme text not null default 'dark' check (theme in ('dark', 'light')),
  view_team_id uuid,
  auto_today boolean not null default true
);

-- Role helpers
create function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select p.is_admin from public.profiles p where p.user_id = auth.uid()), false)
$$;

create function public.is_backup() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select p.is_backup from public.profiles p where p.user_id = auth.uid()), false)
$$;

create function public.my_person_id() returns uuid
language sql stable security definer set search_path = public as $$
  select p.id from public.people p where p.user_id = auth.uid() and p.deleted_at is null
$$;

create function public.team_role(p_team uuid) returns text
language sql stable security definer set search_path = public as $$
  select tm.role from public.team_members tm
  join public.teams t on t.id = tm.team_id and t.deleted_at is null
  where tm.team_id = p_team and tm.person_id = public.my_person_id()
$$;

create function public.is_lead_of(p_team uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.team_role(p_team) = 'lead', false)
$$;

create function public.is_in_team(p_team uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.team_role(p_team) is not null
$$;

create function public.is_lead_anywhere() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.team_members tm
    join public.teams t on t.id = tm.team_id and t.deleted_at is null
    where tm.person_id = public.my_person_id() and tm.role = 'lead'
  )
$$;

revoke all on function public.is_admin(), public.is_backup(), public.my_person_id(),
  public.team_role(uuid), public.is_lead_of(uuid), public.is_in_team(uuid),
  public.is_lead_anywhere() from public, anon;
grant execute on function public.is_admin(), public.is_backup(), public.my_person_id(),
  public.team_role(uuid), public.is_lead_of(uuid), public.is_in_team(uuid),
  public.is_lead_anywhere() to authenticated;

-- New auth user -> profile + prefs
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (user_id, display_name)
  values (
    new.id,
    coalesce(
      nullif(new.raw_user_meta_data ->> 'name', ''),
      nullif(new.raw_user_meta_data ->> 'full_name', ''),
      split_part(new.email, '@', 1)
    )
  )
  on conflict do nothing;
  insert into public.user_prefs (user_id) values (new.id) on conflict do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill existing users
insert into public.profiles (user_id, display_name)
select u.id, coalesce(nullif(u.raw_user_meta_data ->> 'name', ''),
                      nullif(u.raw_user_meta_data ->> 'full_name', ''),
                      split_part(u.email, '@', 1))
from auth.users u
on conflict do nothing;

insert into public.user_prefs (user_id)
select u.id from auth.users u
on conflict do nothing;

-- RLS on, no policies yet (Task 3). Grants only for authenticated.
alter table public.profiles enable row level security;
alter table public.people enable row level security;
alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.user_prefs enable row level security;

revoke all on public.profiles, public.people, public.teams, public.team_members, public.user_prefs from anon;
grant select, insert, update, delete on public.profiles, public.people, public.teams,
  public.team_members, public.user_prefs to authenticated;

-- Drop the extra default privileges Supabase hands out on new tables.
revoke truncate, references, trigger on public.profiles, public.people, public.teams,
  public.team_members, public.user_prefs from authenticated, anon;
