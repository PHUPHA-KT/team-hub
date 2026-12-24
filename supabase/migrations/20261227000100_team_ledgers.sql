-- Team ledger (บัญชีทีม): the numbers live in each team's Google Sheet; the site only shows them.
-- The sheet's script pushes a summary with a per-team key. Nothing on the site writes ledger numbers.

create table public.team_ledgers (
  team_id uuid primary key references public.teams (id) on delete cascade,
  sheet_url text not null default '',
  summary jsonb,
  synced_at timestamptz,
  created_at timestamptz not null default now()
);

-- Only a hash is kept. No policies and no grants: reachable only through the functions below.
create table public.ledger_keys (
  team_id uuid primary key references public.team_ledgers (team_id) on delete cascade,
  key_hash text not null unique,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);

alter table public.team_ledgers enable row level security;
alter table public.ledger_keys enable row level security;
revoke all on public.team_ledgers, public.ledger_keys from anon, authenticated;
grant select on public.team_ledgers to authenticated;

create policy team_ledgers_select on public.team_ledgers for select to authenticated
  using (public.is_admin() or public.is_backup() or public.is_lead_of(team_id));

alter publication supabase_realtime add table public.team_ledgers;

-- ── managing the link (admin or the team's lead) ────────────────────────────
create function public.assert_ledger_manager(p_team uuid) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if public.is_backup() or not (public.is_admin() or public.is_lead_of(p_team)) then
    raise exception 'เฉพาะหัวหน้าทีม' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.teams where id = p_team and deleted_at is null) then
    raise exception 'ไม่พบทีม' using errcode = 'P0001';
  end if;
end;
$$;

-- Returns the key once. A new key replaces the old one, so a sheet still using the old key stops syncing.
create function public.ledger_new_key(p_team uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_key text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  perform public.assert_ledger_manager(p_team);
  insert into public.team_ledgers (team_id) values (p_team) on conflict (team_id) do nothing;
  insert into public.ledger_keys (team_id, key_hash)
  values (p_team, encode(sha256(convert_to(v_key, 'UTF8')), 'hex'))
  on conflict (team_id) do update
    set key_hash = excluded.key_hash, created_at = now(), created_by = excluded.created_by;
  return v_key;
end;
$$;

-- Forgets the sheet and what it sent. The sheet itself is untouched.
create function public.ledger_unlink(p_team uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.assert_ledger_manager(p_team);
  delete from public.team_ledgers where team_id = p_team;
end;
$$;

-- ── called by the sheet with its key (no login) ─────────────────────────────
create function public.ledger_team_of(p_key text) returns uuid
language plpgsql stable security definer set search_path = public as $$
declare
  v_team uuid;
begin
  select k.team_id into v_team
  from public.ledger_keys k
  join public.teams t on t.id = k.team_id and t.deleted_at is null
  where k.key_hash = encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex');
  if v_team is null then
    raise exception 'รหัสเชื่อมไม่ถูกต้องหรือถูกเปลี่ยนแล้ว' using errcode = 'P0001';
  end if;
  return v_team;
end;
$$;

-- Names only: what the sheet needs to fill in its member and story lists.
create function public.ledger_pull(p_key text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_team uuid := public.ledger_team_of(p_key);
begin
  return jsonb_build_object(
    'team', (select name from public.teams where id = v_team),
    'members', coalesce((
      select jsonb_agg(p.name order by (tm.role = 'lead') desc, p.name)
      from public.team_members tm
      join public.people p on p.id = tm.person_id and p.deleted_at is null
      where tm.team_id = v_team and tm.role in ('lead', 'member')), '[]'::jsonb),
    'stories', coalesce((
      select jsonb_agg(jsonb_build_object('code', s.code, 'name', coalesce(nullif(s.name, ''), s.orig_name)) order by s.code)
      from public.stories s
      where s.team_id = v_team and s.deleted_at is null and s.dropped is null), '[]'::jsonb));
end;
$$;

create function public.ledger_push(p_key text, p_url text, p_summary jsonb) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare
  v_team uuid := public.ledger_team_of(p_key);
  v_now timestamptz := now();
begin
  if p_summary is null or jsonb_typeof(p_summary) <> 'object' or length(p_summary::text) > 400000 then
    raise exception 'ข้อมูลไม่ถูกต้อง' using errcode = 'P0001';
  end if;
  if coalesce(p_url, '') !~ '^https://docs\.google\.com/spreadsheets/d/[A-Za-z0-9_-]+(/[A-Za-z0-9_?=#&/-]*)?$' then
    raise exception 'ลิงก์ชีตไม่ถูกต้อง' using errcode = 'P0001';
  end if;
  update public.team_ledgers set sheet_url = p_url, summary = p_summary, synced_at = v_now where team_id = v_team;
  return v_now;
end;
$$;

revoke all on function public.assert_ledger_manager(uuid), public.ledger_team_of(text) from public, anon, authenticated;
revoke all on function public.ledger_new_key(uuid), public.ledger_unlink(uuid) from public, anon;
grant execute on function public.ledger_new_key(uuid), public.ledger_unlink(uuid) to authenticated;
revoke all on function public.ledger_pull(text), public.ledger_push(text, text, jsonb) from public;
grant execute on function public.ledger_pull(text), public.ledger_push(text, text, jsonb) to anon, authenticated;
