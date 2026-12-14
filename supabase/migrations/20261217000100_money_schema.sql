-- Phase 4 (task 1): money schema — platforms, expenses, coin usage, income.
-- RLS is enabled with no policies yet; policies and RPCs arrive in later migrations.

-- ── helpers ─────────────────────────────────────────────────────────────────
create function public.bkk_today() returns date
language sql stable as $$
  select (now() at time zone 'Asia/Bangkok')::date;
$$;

-- Host of a link: lowercase, scheme stripped, cut at the first of / ? # :, leading www. dropped.
create function public.link_host(p_link text) returns text
language plpgsql immutable as $$
declare
  v text := lower(btrim(coalesce(p_link, '')));
begin
  if v = '' then
    return null;
  end if;
  v := regexp_replace(v, '^[a-z][a-z0-9+.-]*://', '');
  v := split_part(split_part(split_part(split_part(v, '/', 1), '?', 1), '#', 1), ':', 1);
  v := regexp_replace(v, '^www\.', '');
  if v = '' then
    return null;
  end if;
  return v;
end;
$$;

-- ── coin_platforms (configuration: no deleted_at, no delete) ────────────────
create table public.coin_platforms (
  key text primary key check (key ~ '^[a-z]+$'),
  label text not null,
  host text not null default '',
  per_ep numeric not null check (per_ep > 0),
  unit text not null default '',
  packs jsonb not null default '[]',
  sort int not null default 0,
  updated_at timestamptz default now()
);

insert into public.coin_platforms (key, label, host, per_ep, unit, packs, sort) values
  ('ridi', 'Ridi', 'ridibooks.com', 300, '캐시', '[
    {"coins":5000,"baht":175,"note":""},
    {"coins":10000,"baht":350,"note":""},
    {"coins":20000,"baht":700,"note":""},
    {"coins":30000,"baht":1050,"note":""},
    {"coins":50000,"baht":1750,"note":""},
    {"coins":100000,"baht":3525,"note":""},
    {"coins":200000,"baht":7075,"note":""}]'::jsonb, 1),
  ('lezhin', 'Lezhin', 'lezhin.com', 3, '코인', '[
    {"coins":25,"baht":null,"note":"5,000₩"},
    {"coins":60,"baht":null,"note":"10,000₩"},
    {"coins":140,"baht":null,"note":"20,000₩"},
    {"coins":350,"baht":null,"note":"50,000₩"},
    {"coins":650,"baht":null,"note":"90,000₩"}]'::jsonb, 2),
  ('toptoon', 'Toptoon', 'toptoon.com', 3, '코인', '[
    {"coins":50,"baht":null,"note":"11,000₩"},
    {"coins":122,"baht":null,"note":"22,000₩"},
    {"coins":203,"baht":null,"note":"33,000₩"},
    {"coins":383,"baht":null,"note":"55,000₩"},
    {"coins":795,"baht":null,"note":"99,000₩"},
    {"coins":1590,"baht":null,"note":"198,000₩"}]'::jsonb, 3),
  ('mrblue', 'Mr.Blue', 'mrblue.com', 300, '캐시', '[
    {"coins":3000,"baht":null,"note":"3,000₩"},
    {"coins":5000,"baht":null,"note":"5,000₩"},
    {"coins":10000,"baht":null,"note":"10,000₩"},
    {"coins":30000,"baht":null,"note":"30,000₩"},
    {"coins":50000,"baht":null,"note":"50,000₩"},
    {"coins":100000,"baht":null,"note":"100,000₩"},
    {"coins":150000,"baht":null,"note":"150,000₩"},
    {"coins":200000,"baht":null,"note":"200,000₩"},
    {"coins":300000,"baht":null,"note":"300,000₩"}]'::jsonb, 4);

-- Platform key of a story link: host equals the platform host or is a sub-domain of it.
create function public.story_platform(p_link text) returns text
language sql stable as $$
  select p.key
  from public.coin_platforms p
  where p.host <> ''
    and public.link_host(p_link) is not null
    and (public.link_host(p_link) = p.host or public.link_host(p_link) like '%.' || p.host)
  order by p.sort
  limit 1;
$$;

-- ── expenses ────────────────────────────────────────────────────────────────
create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  platform text not null check (length(btrim(platform)) between 1 and 60),
  amount numeric not null check (amount > 0),
  date date,
  note text not null default '',
  coins numeric check (coins > 0),
  reimbursed boolean not null default false,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  created_by uuid default auth.uid(),
  deleted_at timestamptz,
  legacy_id text unique
);

-- ── coin_usage ──────────────────────────────────────────────────────────────
create table public.coin_usage (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id),
  platform text not null references public.coin_platforms (key) on update cascade,
  coins numeric not null check (coins <> 0),
  eps text[] not null default '{}',
  story_id uuid references public.stories (id),
  backlog_ep_id uuid unique references public.backlog_episodes (id),
  date date not null default public.bkk_today(),
  note text not null default '',
  by_person uuid references public.people (id) default public.my_person_id(),
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  created_by uuid default auth.uid(),
  deleted_at timestamptz,
  legacy_id text unique
);
create index coin_usage_date_idx on public.coin_usage (date);
create index coin_usage_team_date_idx on public.coin_usage (team_id, date);
create index coin_usage_story_idx on public.coin_usage (story_id);

-- ── income ──────────────────────────────────────────────────────────────────
create table public.income (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id),
  story_id uuid not null references public.stories (id),
  month text not null check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  amount numeric not null check (amount <> 0),
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  created_by uuid default auth.uid(),
  deleted_at timestamptz,
  legacy_id text unique
);
create unique index income_live_uniq on public.income (story_id, month) where deleted_at is null;

-- ── updated_at ──────────────────────────────────────────────────────────────
create trigger coin_platforms_touch before update on public.coin_platforms
  for each row execute function public.touch_updated_at();
create trigger expenses_touch before update on public.expenses
  for each row execute function public.touch_updated_at();
create trigger coin_usage_touch before update on public.coin_usage
  for each row execute function public.touch_updated_at();
create trigger income_touch before update on public.income
  for each row execute function public.touch_updated_at();

-- ── audit ───────────────────────────────────────────────────────────────────
-- audit_row already takes team_id from the row when the column exists, and the row id from `id`;
-- coin_platforms (pk `key`) gets a null row_id, which is acceptable for configuration.
create trigger audit_coin_platforms after insert or update or delete on public.coin_platforms
  for each row execute function public.audit_row();
create trigger audit_expenses after insert or update or delete on public.expenses
  for each row execute function public.audit_row();
create trigger audit_coin_usage after insert or update or delete on public.coin_usage
  for each row execute function public.audit_row();
create trigger audit_income after insert or update or delete on public.income
  for each row execute function public.audit_row();

-- ── RLS + grants (policies come later) ──────────────────────────────────────
alter table public.coin_platforms enable row level security;
alter table public.expenses enable row level security;
alter table public.coin_usage enable row level security;
alter table public.income enable row level security;

revoke all on public.coin_platforms, public.expenses, public.coin_usage, public.income from anon;
revoke all on public.coin_platforms, public.expenses, public.coin_usage, public.income from authenticated;
grant select, insert, update on public.coin_platforms to authenticated;
grant select, update on public.expenses to authenticated;
grant insert (platform, amount, date, note, coins, reimbursed) on public.expenses to authenticated;
grant select, update on public.coin_usage to authenticated;
grant insert (team_id, platform, coins, note) on public.coin_usage to authenticated;
grant select on public.income to authenticated;

-- ── realtime ────────────────────────────────────────────────────────────────
alter publication supabase_realtime add table
  public.coin_platforms, public.expenses, public.coin_usage, public.income;
