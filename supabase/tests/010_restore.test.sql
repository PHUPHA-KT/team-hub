begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

create function public.act_as(p_email text) returns void
language plpgsql as $$
declare v_id uuid;
begin
  reset role;
  select id into strict v_id from auth.users where email = p_email;
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_id, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', v_id::text, true);
  set local role authenticated;
end;
$$;
grant execute on function public.act_as(text) to authenticated, anon;

create function public.rc(p_sql text) returns int
language plpgsql as $$
declare n int;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return n;
end;
$$;
grant execute on function public.rc(text) to authenticated;

-- ── Fixtures (as postgres: guards are skipped without a JWT) ────────────────
insert into public.new_stories (id, team_id, code, deleted_at) values
  ('f6000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', '7-18-310', now());
insert into public.schedule_entries (id, team_id, code, status, deleted_at) values
  ('f6000000-0000-0000-0000-000000000002', 'c0000000-0000-0000-0000-000000000001', '18-60', 'planned', now());

select act_as('lead1@test.local');

-- a deleted new story keeps its claim and a lead restores it with a plain update
select is(public.rc($$update public.new_stories set deleted_at = null where id = 'f6000000-0000-0000-0000-000000000001'$$),
  1, 'lead restores a soft-deleted new story (1 row)');
select is((select deleted_at is null from public.new_stories where id = 'f6000000-0000-0000-0000-000000000001'), true,
  'the restored new story is live again');

-- a soft-deleted schedule entry still holds its code
select throws_ok($$insert into public.new_stories (team_id, code) values ('c0000000-0000-0000-0000-000000000001', '7-18-60')$$,
  '23505', null, 'a deleted schedule entry still blocks a new-chain 18-60');

select is(public.rc($$update public.schedule_entries set deleted_at = null where id = 'f6000000-0000-0000-0000-000000000002'$$),
  1, 'lead restores the schedule entry (1 row)');
select is((select count(*)::int from public.schedule_entries where id = 'f6000000-0000-0000-0000-000000000002' and deleted_at is null),
  1, 'the restored schedule entry is live again');

-- a member cannot restore
select act_as('member1@test.local');
select is(public.rc($$update public.new_stories set deleted_at = now() where id = 'f6000000-0000-0000-0000-000000000001'$$),
  0, 'a member cannot touch the card (0 rows)');

select * from finish();
rollback;
