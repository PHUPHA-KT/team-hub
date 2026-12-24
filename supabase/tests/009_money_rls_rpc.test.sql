begin;
create extension if not exists pgtap with schema extensions;
select plan(93);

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

create function public.act_none() returns void
language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
end;
$$;

-- ── Fixtures (as postgres: guards are skipped without a JWT) ────────────────
insert into auth.users (id, instance_id, aud, role, email)
values ('a0000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000000',
        'authenticated', 'authenticated', 'backup@test.local');
update public.profiles set is_backup = true where user_id = 'a0000000-0000-0000-0000-000000000005';

insert into public.stories (id, team_id, person_id, code, name, link, coins_per_ep, days, month_dates) values
  ('d3000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000003',
   '9-1', 'ทดสอบ ridi', 'https://ridibooks.com/books/1', null, '{จันทร์}', '{}'),
  ('d3000000-0000-0000-0000-000000000002', 'c0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000003',
   '9-2', 'ทดสอบ toptoon', 'https://www.toptoon.com/x', 2, '{จันทร์}', '{}'),
  ('d3000000-0000-0000-0000-000000000003', 'c0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000003',
   '9-3', 'ทดสอบไม่มีลิงก์', '', null, '{จันทร์}', '{}');

-- ── story_platform / link_host fixes ────────────────────────────────────────
select is(public.story_platform('https://m.lezhin.com/x'), 'lezhin', 'sub-domain still matches');
select is(public.story_platform('https://xlezhin.com/x'), null, 'look-alike host does not match');
select is(public.link_host('  https://www.ridibooks.com/a  '), 'ridibooks.com', 'link_host trims');
update public.coin_platforms set host = 'https://www.ridibooks.com/' where key = 'ridi';
select is(public.story_platform('https://select.ridibooks.com/x'), 'ridi', 'admin-entered url host still matches (normalised)');
select is(public.story_platform('https://ridibooks.com/'), 'ridi', 'and the bare domain too');
update public.coin_platforms set host = 'ridibooks.com' where key = 'ridi';

-- ── Grants ──────────────────────────────────────────────────────────────────
select is((select count(*)::int from information_schema.role_table_grants
  where grantee = 'authenticated' and table_schema = 'public'
    and table_name in ('coin_platforms','expenses','coin_usage','income') and privilege_type = 'DELETE'),
  0, 'no delete grants on money tables');
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = any(array['record_coin_use','guard_expenses','set_income_internal'])
    and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute')
         or has_function_privilege('public', p.oid, 'execute'))),
  0, 'internal money functions are not executable by clients');
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = any(array['coin_platform_totals','recalc_story_coins','set_income','import_income'])
    and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('public', p.oid, 'execute'))),
  0, 'money RPCs are not executable by anon/public');

-- ── Coin recording via add_backlog ──────────────────────────────────────────
select act_as('member1@test.local');
select is(public.add_backlog('d3000000-0000-0000-0000-000000000001', '{24,25}'), 2, 'add_backlog adds 2');
select is((select count(*)::int from public.coin_usage), 0, 'member cannot read coin_usage');
select act_none();
select is((select count(*)::int from public.coin_usage where story_id = 'd3000000-0000-0000-0000-000000000001' and deleted_at is null),
  2, '2 live usage rows');
select is((select array_agg(coins order by eps) from public.coin_usage where story_id = 'd3000000-0000-0000-0000-000000000001'),
  array[300, 300]::numeric[], 'ridi 300 coins each');
select is((select array_agg(eps::text order by eps) from public.coin_usage where story_id = 'd3000000-0000-0000-0000-000000000001'),
  array['{24}', '{25}'], 'one episode per row');
select is((select count(*)::int from public.coin_usage where story_id = 'd3000000-0000-0000-0000-000000000001'
  and team_id = 'c0000000-0000-0000-0000-000000000001' and platform = 'ridi' and date = public.bkk_today() and backlog_ep_id is not null),
  2, 'team, platform, date, backlog link');
select act_as('member1@test.local');
select is(public.add_backlog('d3000000-0000-0000-0000-000000000001', '{24}'), 0, 'duplicate ep adds 0');
select act_none();
select is((select count(*)::int from public.coin_usage where story_id = 'd3000000-0000-0000-0000-000000000001'),
  2, 'duplicate leaves usage unchanged');
select act_as('member1@test.local');
select is(public.add_backlog('d3000000-0000-0000-0000-000000000002', '{1}'), 1, 'toptoon add');
select is(public.add_backlog('d3000000-0000-0000-0000-000000000003', '{1}'), 1, 'no-link story add');
select act_none();
select is((select coins from public.coin_usage where story_id = 'd3000000-0000-0000-0000-000000000002'),
  2::numeric, 'toptoon uses coins_per_ep 2');
select is((select count(*)::int from public.coin_usage where story_id = 'd3000000-0000-0000-0000-000000000003'),
  0, 'story with no platform records nothing');

-- remove_backlog refunds only that episode
select act_as('member1@test.local');
select public.remove_backlog((select id from public.backlog_episodes
  where story_id = 'd3000000-0000-0000-0000-000000000001' and ep = '24' and deleted_at is null));
select act_none();
select is((select deleted_at is not null from public.coin_usage
  where story_id = 'd3000000-0000-0000-0000-000000000001' and eps = '{24}'), true, 'removed ep usage is soft-deleted');
select is((select deleted_at is null from public.coin_usage
  where story_id = 'd3000000-0000-0000-0000-000000000001' and eps = '{25}'), true, 'other ep usage untouched');

-- finish / unfinish never refund
select act_as('member1@test.local');
select public.finish_backlog((select id from public.backlog_episodes
  where story_id = 'd3000000-0000-0000-0000-000000000001' and ep = '25' and deleted_at is null and done_at is null));
select public.unfinish_backlog((select id from public.backlog_episodes
  where story_id = 'd3000000-0000-0000-0000-000000000001' and ep = '25' and deleted_at is null));
select act_none();
select is((select deleted_at is null from public.coin_usage
  where story_id = 'd3000000-0000-0000-0000-000000000001' and eps = '{25}'), true, 'finish/unfinish keep usage live');

-- re-adding a removed ep charges again
select act_as('member1@test.local');
select is(public.add_backlog('d3000000-0000-0000-0000-000000000001', '{24}'), 1, 're-add removed ep');
select act_none();
select is((select count(*)::int from public.coin_usage where story_id = 'd3000000-0000-0000-0000-000000000001' and eps = '{24}'),
  2, 'two rows ever for ep 24');
select is((select count(*)::int from public.coin_usage where story_id = 'd3000000-0000-0000-0000-000000000001' and eps = '{24}'
  and deleted_at is null), 1, 'one live row for ep 24');

-- missed_to_backlog records usage
select act_as('member1@test.local');
select public.missed_to_backlog('d3000000-0000-0000-0000-000000000002', 'จันทร์', '{7}');
select act_none();
select is((select count(*)::int from public.coin_usage where story_id = 'd3000000-0000-0000-0000-000000000002'
  and deleted_at is null), 2, 'missed_to_backlog records usage');

-- free episodes are queued without a charge
select act_as('member1@test.local');
select is(public.add_backlog('d3000000-0000-0000-0000-000000000001', '{พิเศษ}', true), 1, 'free ep is added');
select act_none();
select is((select count(*)::int from public.backlog_episodes where story_id = 'd3000000-0000-0000-0000-000000000001'
  and ep = 'พิเศษ' and deleted_at is null and done_at is null), 1, 'free ep is in the backlog');
select is((select count(*)::int from public.coin_usage where story_id = 'd3000000-0000-0000-0000-000000000001'
  and eps = '{พิเศษ}'), 0, 'free ep records no usage');
select is(has_function_privilege('anon', 'public.add_backlog(uuid, text[], boolean)', 'execute'), false,
  'anon cannot call add_backlog');

-- a lead can waive an automatic charge later, and undo that; the episode itself stays queued
select act_as('lead1@test.local');
select is(public.rc($q$update public.coin_usage set deleted_at = now()
  where story_id = 'd3000000-0000-0000-0000-000000000002' and eps = '{7}'$q$), 1, 'lead waives an automatic charge');
select is((select count(*)::int from public.backlog_episodes where story_id = 'd3000000-0000-0000-0000-000000000002'
  and ep = '7' and deleted_at is null), 1, 'waived ep stays in the backlog');
select is(public.rc($q$update public.coin_usage set deleted_at = null
  where story_id = 'd3000000-0000-0000-0000-000000000002' and eps = '{7}'$q$), 1, 'lead restores the charge');
select act_none();

-- totals
select act_as('lead2@test.local');
select is((select used from public.coin_platform_totals() where platform = 'ridi'), 1200::numeric,
  'lead2 sees team 1 usage in totals (600 seeded + 600 here)');
select act_as('member1@test.local');
select throws_ok($$select * from public.coin_platform_totals()$$, 'P0001', 'เฉพาะหัวหน้าทีม', 'member cannot read totals');
select act_as('backup@test.local');
select is((select used from public.coin_platform_totals() where platform = 'toptoon'), 4::numeric, 'backup reads totals');

-- recalc
select act_none();
update public.stories set coins_per_ep = 200 where id = 'd3000000-0000-0000-0000-000000000001';
select act_as('lead1@test.local');
select is(public.recalc_story_coins('d3000000-0000-0000-0000-000000000001', false),
  '{"rows":2,"eps":2,"before":600,"after":400}'::jsonb, 'recalc preview');
select is((select sum(coins) from public.coin_usage where story_id = 'd3000000-0000-0000-0000-000000000001' and deleted_at is null),
  600::numeric, 'preview changes nothing');
select is(public.recalc_story_coins('d3000000-0000-0000-0000-000000000001', true),
  '{"rows":2,"eps":2,"before":600,"after":400}'::jsonb, 'recalc apply result');
select is((select sum(coins) from public.coin_usage where story_id = 'd3000000-0000-0000-0000-000000000001' and deleted_at is null),
  400::numeric, 'apply rewrites rows to 200');
select is(public.recalc_story_coins('d3000000-0000-0000-0000-000000000001', false),
  '{"rows":0,"eps":0,"before":0,"after":0}'::jsonb, 'recalc is idempotent');
select is(public.recalc_story_coins('d3000000-0000-0000-0000-000000000003', true),
  '{"rows":0,"eps":0,"before":0,"after":0}'::jsonb, 'recalc with no platform returns zeros');
select act_none();
update public.stories set link = 'https://lezhin.com/x' where id = 'd3000000-0000-0000-0000-000000000001';
update public.stories set coins_per_ep = 50 where id = 'd3000000-0000-0000-0000-000000000001';
select act_as('lead1@test.local');
select is(public.recalc_story_coins('d3000000-0000-0000-0000-000000000001', false),
  '{"rows":0,"eps":0,"before":0,"after":0}'::jsonb, 'recalc preview ignores rows of another platform');
select is(public.recalc_story_coins('d3000000-0000-0000-0000-000000000001', true),
  '{"rows":0,"eps":0,"before":0,"after":0}'::jsonb, 'recalc apply ignores rows of another platform');
select is((select sum(coins) from public.coin_usage where story_id = 'd3000000-0000-0000-0000-000000000001' and deleted_at is null and platform = 'ridi'),
  400::numeric, 'ridi rows untouched after link change');
select act_none();
update public.stories set link = 'https://ridibooks.com/books/1', coins_per_ep = 200 where id = 'd3000000-0000-0000-0000-000000000001';
select act_as('member1@test.local');
select throws_ok($$select public.recalc_story_coins('d3000000-0000-0000-0000-000000000001', false)$$,
  'P0001', 'เฉพาะหัวหน้าทีม', 'member cannot recalc');
select act_as('lead2@test.local');
select throws_ok($$select public.recalc_story_coins('d3000000-0000-0000-0000-000000000001', true)$$,
  'P0001', 'เฉพาะหัวหน้าทีม', 'other team lead cannot recalc');

-- ── Expenses ────────────────────────────────────────────────────────────────
select act_as('lead1@test.local');
select throws_ok($$insert into public.expenses (platform, amount, created_by)
  values ('Ridi', 1, 'a0000000-0000-0000-0000-000000000004')$$, '42501', null, 'forged created_by insert is denied');
select throws_ok($$insert into public.expenses (platform, amount, legacy_id) values ('Ridi', 1, 'x')$$,
  '42501', null, 'expense legacy_id insert is denied');
insert into public.expenses (platform, amount, coins, note) values ('Ridi', 175, 5000, 'e1');
select act_none();
update public.expenses set id = 'e1000000-0000-0000-0000-000000000001' where note = 'e1';
select is((select created_by from public.expenses where id = 'e1000000-0000-0000-0000-000000000001'),
  'a0000000-0000-0000-0000-000000000002'::uuid, 'created_by is the caller');
select act_as('lead2@test.local');
select is(public.rc($q$update public.expenses set note = 'x' where id = 'e1000000-0000-0000-0000-000000000001'$q$), 0, 'other lead cannot update');
select act_as('admin@test.local');
select is(public.rc($q$update public.expenses set note = 'a' where id = 'e1000000-0000-0000-0000-000000000001'$q$), 1, 'admin can update');
select act_as('lead1@test.local');
select throws_ok($$update public.expenses set created_by = 'a0000000-0000-0000-0000-000000000004'
  where id = 'e1000000-0000-0000-0000-000000000001'$$, '42501', null, 'created_by cannot change (no column grant)');
select throws_ok($$update public.expenses set created_at = now() where id = 'e1000000-0000-0000-0000-000000000001'$$,
  '42501', null, 'non-granted expense column is denied');
select is(public.rc($q$update public.expenses set deleted_at = now() where id = 'e1000000-0000-0000-0000-000000000001'$q$), 1, 'creator soft-deletes');
select throws_ok($$delete from public.expenses$$, '42501', null, 'expense delete is not permitted');
select act_as('member1@test.local');
select is((select count(*)::int from public.expenses), 0, 'member cannot read expenses');
select act_as('backup@test.local');
select ok((select count(*) from public.expenses where id = 'e1000000-0000-0000-0000-000000000001') = 1, 'backup reads expenses');
select throws_ok($$insert into public.expenses (platform, amount) values ('Ridi', 1)$$, '42501', null, 'backup cannot insert expenses');

-- ── Manual coin usage ───────────────────────────────────────────────────────
select act_as('lead1@test.local');
insert into public.coin_usage (team_id, platform, coins, note)
values ('c0000000-0000-0000-0000-000000000001', 'ridi', 10, 'manual');
select act_none();
update public.coin_usage set id = 'e2000000-0000-0000-0000-000000000001' where note = 'manual';
select act_as('lead1@test.local');
select throws_ok($$insert into public.coin_usage (team_id, platform, coins, legacy_id)
  values ('c0000000-0000-0000-0000-000000000001', 'ridi', 10, 'x')$$, '42501', null, 'usage legacy_id insert is denied');
select throws_ok($$insert into public.coin_usage (team_id, platform, coins, by_person)
  values ('c0000000-0000-0000-0000-000000000001', 'ridi', 10, 'b0000000-0000-0000-0000-000000000003')$$,
  '42501', null, 'usage by_person insert is denied');
select is((select count(*)::int from public.coin_usage where id = 'e2000000-0000-0000-0000-000000000001'), 1, 'lead inserts manual usage for own team');
select throws_ok($$insert into public.coin_usage (team_id, platform, coins)
  values ('c0000000-0000-0000-0000-000000000002', 'ridi', 10)$$, '42501', null, 'cannot insert for another team');
select throws_ok($$insert into public.coin_usage (team_id, platform, coins, story_id)
  values ('c0000000-0000-0000-0000-000000000001', 'ridi', 10, 'd3000000-0000-0000-0000-000000000001')$$,
  '42501', null, 'manual usage cannot carry a story');
select throws_ok(format($f$insert into public.coin_usage (team_id, platform, coins, backlog_ep_id)
  values ('c0000000-0000-0000-0000-000000000001', 'ridi', 10, %L)$f$,
  (select id from public.backlog_episodes where story_id = 'd3000000-0000-0000-0000-000000000003' limit 1)),
  '42501', null, 'manual usage cannot carry a backlog episode');
select throws_ok($$update public.coin_usage set coins = 11 where id = 'e2000000-0000-0000-0000-000000000001'$$,
  '42501', null, 'coins column is not updatable');
select is(public.rc($q$update public.coin_usage set note = 'n2', deleted_at = now()
  where id = 'e2000000-0000-0000-0000-000000000001'$q$), 1, 'lead soft-deletes usage');
select act_as('backup@test.local');
select throws_ok($$insert into public.coin_usage (team_id, platform, coins)
  values ('c0000000-0000-0000-0000-000000000001', 'ridi', 10)$$, '42501', null, 'backup cannot insert usage');
select throws_ok($$delete from public.coin_usage$$, '42501', null, 'usage delete is not permitted');

-- ── coin_platforms ──────────────────────────────────────────────────────────
select act_as('lead1@test.local');
select is((select count(*)::int from public.coin_platforms), 4, 'signed-in user reads platforms');
select is(public.rc($q$update public.coin_platforms set per_ep = 1 where key = 'ridi'$q$),
  0, 'lead cannot update platforms');
select act_as('admin@test.local');
select is(public.rc($q$update public.coin_platforms set per_ep = 300 where key = 'ridi'$q$),
  1, 'admin updates platforms');
select throws_ok($$update public.coin_platforms set key = 'zzz' where key = 'ridi'$$, '42501', null, 'platform key is not updatable');

-- ── Income ──────────────────────────────────────────────────────────────────
select act_as('lead1@test.local');
select public.set_income('d3000000-0000-0000-0000-000000000003', '2026-03', 500);
select is((select amount from public.income where story_id = 'd3000000-0000-0000-0000-000000000003' and month = '2026-03' and deleted_at is null),
  500::numeric, 'set_income creates a row');
select public.set_income('d3000000-0000-0000-0000-000000000003', '2026-03', 700);
select is((select count(*)::int from public.income where story_id = 'd3000000-0000-0000-0000-000000000003' and month = '2026-03' and deleted_at is null),
  1, 'second set keeps one live row');
select is((select amount from public.income where story_id = 'd3000000-0000-0000-0000-000000000003' and month = '2026-03' and deleted_at is null),
  700::numeric, 'second set updates the amount');
select public.set_income('d3000000-0000-0000-0000-000000000003', '2026-03', 0);
select is((select count(*)::int from public.income where story_id = 'd3000000-0000-0000-0000-000000000003' and month = '2026-03' and deleted_at is null),
  0, 'zero soft-deletes');
select public.set_income('d3000000-0000-0000-0000-000000000003', '2026-03', 500);
select is((select count(*)::int from public.income where story_id = 'd3000000-0000-0000-0000-000000000003' and month = '2026-03'),
  2, 'a new live row after soft delete');
select act_as('lead2@test.local');
select throws_ok($$select public.set_income('d3000000-0000-0000-0000-000000000003', '2026-03', 1)$$,
  'P0001', 'ไม่มีสิทธิ์ในทีมนี้', 'other team lead cannot set income');
select act_as('lead1@test.local');
select throws_ok($$select public.set_income('d3000000-0000-0000-0000-000000000003', '2026-3', 1)$$,
  'P0001', 'ใส่ยอดเดือนให้ถูก', 'bad month');
select throws_ok($$select public.set_income('d3000000-0000-0000-0000-0000000000ff', '2026-03', 1)$$,
  'P0001', 'ไม่พบเรื่องนี้', 'unknown story');
select throws_ok($$insert into public.income (team_id, story_id, month, amount)
  values ('c0000000-0000-0000-0000-000000000001', 'd3000000-0000-0000-0000-000000000003', '2026-06', 1)$$,
  '42501', null, 'direct income insert is denied');
select is((select count(*)::int from public.income where team_id = 'c0000000-0000-0000-0000-000000000001' and story_id = 'd3000000-0000-0000-0000-000000000003'), 2, 'lead reads income of own team');
select act_as('member1@test.local');
select is((select count(*)::int from public.income), 0, 'member cannot read income');
select act_as('backup@test.local');
select throws_ok($$select public.set_income('d3000000-0000-0000-0000-000000000003', '2026-03', 1)$$,
  'P0001', 'ไม่มีสิทธิ์ในทีมนี้', 'backup cannot set income');

select act_none();
update public.stories set team_id = 'c0000000-0000-0000-0000-000000000002' where id = 'd3000000-0000-0000-0000-000000000003';
select act_as('admin@test.local');
select public.set_income('d3000000-0000-0000-0000-000000000003', '2026-03', 900);
select act_none();
select is((select team_id from public.income where story_id = 'd3000000-0000-0000-0000-000000000003' and month = '2026-03' and deleted_at is null),
  'c0000000-0000-0000-0000-000000000001'::uuid, 'existing row keeps its original team');
select is((select amount from public.income where story_id = 'd3000000-0000-0000-0000-000000000003' and month = '2026-03' and deleted_at is null),
  900::numeric, 'and the amount updated');

select act_as('admin@test.local');
select is(public.import_income(jsonb_build_array(
  jsonb_build_object('story_id', 'd3000000-0000-0000-0000-000000000003', 'month', '2026-04', 'amount', 100),
  jsonb_build_object('story_id', 'd3000000-0000-0000-0000-000000000003', 'month', '2026-04', 'amount', 250))),
  2, 'import counts changed rows');
select is((select amount from public.income where story_id = 'd3000000-0000-0000-0000-000000000003' and month = '2026-04' and deleted_at is null),
  250::numeric, 'duplicate element ends with the last amount');
select is(public.import_income(jsonb_build_array(
  jsonb_build_object('story_id', 'd3000000-0000-0000-0000-000000000003', 'month', '2026-04', 'amount', 250))),
  0, 'unchanged amount is not counted');
select act_as('lead1@test.local');
select throws_ok($$select public.import_income(jsonb_build_array(
  jsonb_build_object('story_id', 'd3000000-0000-0000-0000-000000000001', 'month', '2026-05', 'amount', 10),
  jsonb_build_object('story_id', 'd3000000-0000-0000-0000-000000000003', 'month', '2026-05', 'amount', 20)))$$,
  'P0001', 'ไม่มีสิทธิ์ในทีมนี้', 'batch with a foreign-team story raises');
select act_none();
select is((select count(*)::int from public.income where month = '2026-05'), 0, 'failed batch saved nothing');

select * from finish();
rollback;
