-- Audit log + admin account RPCs.
-- Does not touch app_kv / app_kv_history / kv_allowed (owned by the old app).

create table public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid default auth.uid(),
  table_name text not null,
  row_id text,
  team_id uuid,
  action text not null check (action in ('insert', 'update', 'delete')),
  diff jsonb
);
create index audit_log_at_idx on public.audit_log (at desc);
create index audit_log_team_idx on public.audit_log (team_id) where team_id is not null;

alter table public.audit_log enable row level security;
revoke all on public.audit_log from anon, authenticated;
grant select on public.audit_log to authenticated;

-- No insert/update/delete policies: rows are written only by audit_row().
create policy audit_log_select on public.audit_log for select to authenticated
  using (
    public.is_admin() or public.is_backup()
    or (team_id is not null and public.is_lead_of(team_id))
  );

-- Generic audit trigger. Later phases attach it to every new table.
create function public.audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_row jsonb;
  v_new jsonb;
  v_old jsonb;
  v_diff jsonb;
  v_row_id text;
  v_team uuid;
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
    when v_row ? 'id' then v_row ->> 'id'
    when v_row ? 'team_id' and v_row ? 'person_id' then (v_row ->> 'team_id') || ':' || (v_row ->> 'person_id')
    when v_row ? 'user_id' then v_row ->> 'user_id'
    else null
  end;
  v_team := case when v_row ? 'team_id' then (v_row ->> 'team_id')::uuid else null end;

  insert into public.audit_log (table_name, row_id, team_id, action, diff)
  values (tg_table_name, v_row_id, v_team, lower(tg_op), v_diff);

  return coalesce(new, old);
end;
$$;
revoke all on function public.audit_row() from public, anon, authenticated;

create trigger audit_people after insert or update or delete on public.people
  for each row execute function public.audit_row();
create trigger audit_teams after insert or update or delete on public.teams
  for each row execute function public.audit_row();
create trigger audit_team_members after insert or update or delete on public.team_members
  for each row execute function public.audit_row();
create trigger audit_profiles after insert or update or delete on public.profiles
  for each row execute function public.audit_row();

-- ── Admin account RPCs ──────────────────────────────────────────────────────

create function public.admin_list_accounts()
returns table (
  user_id uuid, email text, display_name text, is_admin boolean, is_backup boolean,
  person_id uuid, person_name text, last_sign_in_at timestamptz
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'เฉพาะแอดมิน' using errcode = 'P0001';
  end if;
  return query
    select u.id, u.email::text, pr.display_name, coalesce(pr.is_admin, false),
           coalesce(pr.is_backup, false), pe.id, pe.name, u.last_sign_in_at
    from auth.users u
    left join public.profiles pr on pr.user_id = u.id
    left join public.people pe on pe.user_id = u.id and pe.deleted_at is null
    order by u.created_at, u.email;
end;
$$;

create function public.admin_link_account(p_user uuid, p_person uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'เฉพาะแอดมิน' using errcode = 'P0001';
  end if;
  -- Clear any person holding the account first (user_id is unique).
  update public.people set user_id = null where user_id = p_user and id is distinct from p_person;
  if p_person is not null then
    update public.people set user_id = p_user where id = p_person;
    if not found then
      raise exception 'ไม่พบบุคคลนี้' using errcode = 'P0001';
    end if;
  end if;
end;
$$;

revoke all on function public.admin_list_accounts(), public.admin_link_account(uuid, uuid)
  from public, anon;
grant execute on function public.admin_list_accounts(), public.admin_link_account(uuid, uuid)
  to authenticated;

-- Drop the extra default privileges Supabase hands out on new tables/sequences.
revoke truncate, references, trigger on public.audit_log from authenticated, anon;
revoke all on sequence public.audit_log_id_seq from anon;
