begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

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

-- ── admin ─────────────────────────────────────────────────
select act_as('admin@test.local');

update public.teams set name = 'ทีมหนึ่ง' where id = 'c0000000-0000-0000-0000-000000000001';

select is(
  (select diff -> 'name' from public.audit_log
    where table_name = 'teams' and action = 'update'
      and row_id = 'c0000000-0000-0000-0000-000000000001'),
  '["ทีม1","ทีมหนึ่ง"]'::jsonb,
  'team rename is audited with [old,new]');

select is(
  (select team_id from public.audit_log
    where table_name = 'teams' and action = 'update'
      and row_id = 'c0000000-0000-0000-0000-000000000001'),
  null::uuid,
  'teams table has no team_id column -> null');

select is(
  (select user_id from public.audit_log where table_name = 'teams' and action = 'update'),
  'a0000000-0000-0000-0000-000000000001'::uuid,
  'audit row records the acting user');

select throws_ok(
  $$insert into public.audit_log (table_name, row_id, action, diff) values ('x', 'y', 'insert', '{}')$$,
  '42501', null, 'admin cannot write audit rows directly');

select is((select count(*)::int from public.admin_list_accounts()), 4,
  'admin lists 4 accounts');
select ok(exists (select 1 from public.admin_list_accounts() where email = 'member1@test.local'),
  'member1 is among listed accounts');

-- ── lead1 ─────────────────────────────────────────────────
select act_as('lead1@test.local');

select ok(
  exists (select 1 from public.audit_log
    where table_name = 'team_members' and team_id = 'c0000000-0000-0000-0000-000000000001'),
  'lead sees audit rows of own team');
select is(
  (select count(*)::int from public.audit_log
    where table_name = 'team_members' and team_id = 'c0000000-0000-0000-0000-000000000002'),
  0, 'lead does not see audit rows of another team');

-- ── member1 ───────────────────────────────────────────────
select act_as('member1@test.local');

select throws_ok($$select * from public.admin_list_accounts()$$,
  'P0001', 'เฉพาะแอดมิน', 'member cannot list accounts');
select throws_ok(
  $$select public.admin_link_account('a0000000-0000-0000-0000-000000000003', null)$$,
  'P0001', 'เฉพาะแอดมิน', 'member cannot link accounts');
select is((select count(*)::int from public.audit_log), 0, 'member sees no audit rows');

-- ── admin: link ───────────────────────────────────────────
select act_as('admin@test.local');
select public.admin_link_account('a0000000-0000-0000-0000-000000000003',
                                 'b0000000-0000-0000-0000-000000000005');
select is(
  (select array_agg(id::text order by id) from public.people
    where user_id = 'a0000000-0000-0000-0000-000000000003'),
  array['b0000000-0000-0000-0000-000000000005'],
  'link moves the account to the new person (old person unlinked)');

select * from finish();
rollback;
