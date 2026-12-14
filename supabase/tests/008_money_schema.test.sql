begin;
create extension if not exists pgtap with schema extensions;
select plan(29);

-- link_host / story_platform
select is(public.link_host('https://www.RidiBooks.com/books/1'), 'ridibooks.com', 'link_host strips scheme, www, path, case');
select is(public.link_host('ridibooks.com/x'), 'ridibooks.com', 'link_host without scheme');
select is(public.link_host(''), null, 'link_host empty is null');
select is(public.link_host('   '), null, 'link_host blank is null');
select is(public.link_host('https://lezhin.com:8080/a?b#c'), 'lezhin.com', 'link_host cuts port, query, fragment');
select is(public.story_platform('https://m.lezhin.com/ko/comic/x'), 'lezhin', 'sub-domain matches platform');
select is(public.story_platform('https://notridibooks.com/'), null, 'look-alike host does not match');
select is(public.story_platform('https://page.kakao.com/x'), null, 'unknown host is null');
select is(public.story_platform(''), null, 'empty link has no platform');

-- platforms
select is((select count(*)::int from public.coin_platforms), 4, 'four platforms');
select is((select array_agg(per_ep::int order by sort) from public.coin_platforms), array[300, 3, 3, 300], 'per_ep values');
select is((select array_agg(key order by sort) from public.coin_platforms), array['ridi','lezhin','toptoon','mrblue'], 'platform order');
select is((select jsonb_array_length(packs) from public.coin_platforms where key = 'ridi'), 7, 'ridi has 7 packs');
select is((select packs -> 0 from public.coin_platforms where key = 'ridi'), '{"coins":5000,"baht":175,"note":""}'::jsonb, 'first ridi pack');
select is((select packs -> 0 from public.coin_platforms where key = 'lezhin'), '{"coins":25,"baht":null,"note":"5,000₩"}'::jsonb, 'first lezhin pack');

select is(public.bkk_today(), (now() at time zone 'Asia/Bangkok')::date, 'bkk_today');

-- tables / rls / realtime
select has_table('public', 'coin_platforms', 'coin_platforms exists');
select has_table('public', 'expenses', 'expenses exists');
select has_table('public', 'coin_usage', 'coin_usage exists');
select has_table('public', 'income', 'income exists');
select is((select count(*)::int from pg_class where relnamespace = 'public'::regnamespace
  and relname in ('coin_platforms','expenses','coin_usage','income') and relrowsecurity), 4, 'RLS enabled on all four');
select is((select count(*)::int from information_schema.role_table_grants where grantee = 'anon' and table_schema = 'public'
  and table_name in ('coin_platforms','expenses','coin_usage','income')), 0, 'anon has no privileges');
select is((select count(*)::int from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public'
  and tablename in ('coin_platforms','expenses','coin_usage','income')), 4, 'published to realtime');

-- income uniqueness + month check
insert into public.income (id, team_id, story_id, month, amount)
select 'e1000000-0000-0000-0000-000000000001', s.team_id, s.id, '2026-05', 1000
from (select id, team_id from public.stories order by id limit 1) s;
select throws_ok($$insert into public.income (team_id, story_id, month, amount)
  select team_id, story_id, month, 5 from public.income where id = 'e1000000-0000-0000-0000-000000000001'$$,
  '23505', null, 'second live income for the same story+month is rejected');
update public.income set deleted_at = now() where id = 'e1000000-0000-0000-0000-000000000001';
select lives_ok($$insert into public.income (team_id, story_id, month, amount)
  select team_id, story_id, month, 5 from public.income where id = 'e1000000-0000-0000-0000-000000000001'$$,
  'after soft delete a new row is allowed');
select throws_ok($$insert into public.income (team_id, story_id, month, amount)
  select team_id, id, '2026-13', 5 from public.stories limit 1$$, '23514', null, 'month 2026-13 rejected');

-- checks + audit
select throws_ok($$insert into public.expenses (platform, amount) values ('x', 0)$$, '23514', null, 'expense amount 0 rejected');
select throws_ok($$insert into public.coin_usage (team_id, platform, coins)
  values ('c0000000-0000-0000-0000-000000000001', 'ridi', 0)$$, '23514', null, 'coin usage 0 rejected');
insert into public.expenses (platform, amount) values ('audit-me', 10);
select is((select count(*)::int from public.audit_log where table_name = 'expenses' and action = 'insert' and diff ->> 'platform' = 'audit-me'),
  1, 'expense insert audited');

select * from finish();
rollback;
