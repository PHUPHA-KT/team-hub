begin;
create extension if not exists pgtap with schema extensions;
select plan(28);

-- code_keys
select is(public.code_keys('7-18-44'), array['s:18-44'], 'code_keys 7-18-44');
select is(public.code_keys(' 3-18-030-ชื่อ '), array['s:18-30'], 'code_keys strips zeros and spaces');
select is(public.code_keys('11-3-18-5'), array['s:11-3','s:18-5'], 'code_keys two series sorted');
select is(public.code_keys('ชื่อเรื่อง'), array['c:ชื่อเรื่อง'], 'code_keys plain code');
select is(public.code_keys(''), array[]::text[], 'code_keys empty');
select is(public.code_keys('18-27x'), array['s:18-27'], 'code_keys 18-27x');
select is(public.code_keys('118-2'), array['c:118-2'], 'code_keys 118-2 is not series 18');

-- tables
select has_table('public', 'schedule_entries', 'schedule_entries exists');
select has_table('public', 'new_stories', 'new_stories exists');
select has_table('public', 'new_story_ticks', 'new_story_ticks exists');
select has_table('public', 'team_notes', 'team_notes exists');
select is((select count(*)::int from pg_class where relnamespace = 'public'::regnamespace
  and relname in ('schedule_entries','new_stories','new_story_ticks','team_notes') and relrowsecurity), 4, 'RLS enabled on all four');
select is((select count(*)::int from information_schema.role_table_grants where grantee = 'anon' and table_schema = 'public'
  and table_name in ('schedule_entries','new_stories','new_story_ticks','team_notes')), 0, 'anon has no privileges');

-- claims
insert into public.schedule_entries (id, code) values ('f1000000-0000-0000-0000-000000000001', '18-58-ก');
select throws_ok($$insert into public.new_stories (team_id, code)
  values ('c0000000-0000-0000-0000-000000000001', '18-58')$$,
  '23505', 'รหัสนี้มีอยู่แล้ว', 'same key in a fresh chain is rejected');

select set_config('app.chain_ok', 'on', true);
select lives_ok($$insert into public.new_stories (team_id, code, from_schedule_id, chain_id)
  values ('c0000000-0000-0000-0000-000000000001', '18-58', 'f1000000-0000-0000-0000-000000000001',
    (select chain_id from public.schedule_entries where id = 'f1000000-0000-0000-0000-000000000001'))$$,
  'same chain may share the key');
select set_config('app.chain_ok', 'off', true);
select is((select count(*)::int from public.new_stories ns join public.schedule_entries se on se.chain_id = ns.chain_id
  where ns.code = '18-58'), 1, 'chain shared with the schedule entry');

select throws_ok($$insert into public.stories (team_id, name, code, chain_id)
  values ('c0000000-0000-0000-0000-000000000001', 'x', '7-18-58', 'ffffffff-0000-0000-0000-000000000001')$$,
  '23505', 'รหัสนี้มีอยู่แล้ว', 'forged chain_id does not bypass claim');
insert into public.stories (id, team_id, name, code, chain_id)
values ('d1000000-0000-0000-0000-0000000000a1', 'c0000000-0000-0000-0000-000000000001', 'forge', '7-18-99',
  'ffffffff-0000-0000-0000-000000000002');
select isnt((select chain_id from public.stories where id = 'd1000000-0000-0000-0000-0000000000a1'),
  'ffffffff-0000-0000-0000-000000000002'::uuid, 'forged chain_id is overwritten');
select throws_ok($$update public.stories set chain_id = gen_random_uuid()
  where id = 'd1000000-0000-0000-0000-0000000000a1'$$,
  'P0001', 'แก้ได้เฉพาะแอดมิน', 'chain_id cannot be updated');

-- two inserts of the same key in different chains
insert into public.schedule_entries (code) values ('18-59-');
select throws_ok($$insert into public.schedule_entries (code) values ('18-59-ข')$$,
  '23505', 'รหัสนี้มีอยู่แล้ว', 'second schedule entry with same key rejected');
select is((select count(*)::int from public.schedule_entries where code = '18-59-'), 1, 'first entry stays intact');

-- soft-deleted still holds
insert into public.new_stories (team_id, code, deleted_at)
values ('c0000000-0000-0000-0000-000000000001', '18-60', now());
select throws_ok($$insert into public.schedule_entries (code) values ('18-60')$$,
  '23505', 'รหัสนี้มีอยู่แล้ว', 'soft-deleted new story still blocks');
-- soft delete of a live row does not re-check claims
insert into public.new_stories (id, team_id, code) values ('f2000000-0000-0000-0000-000000000001',
  'c0000000-0000-0000-0000-000000000001', '18-61');
select lives_ok($$update public.new_stories set deleted_at = now() where id = 'f2000000-0000-0000-0000-000000000001'$$,
  'soft delete allowed');

-- code_keys column is generated
select is((select code_keys from public.new_stories where id = 'f2000000-0000-0000-0000-000000000001'),
  array['s:18-61'], 'code_keys generated on new_stories');
select is((select code_keys from public.stories where id = 'd1000000-0000-0000-0000-0000000000a1'),
  array['s:18-99'], 'code_keys generated on stories');

-- audit
select is((select count(*)::int from public.audit_log where table_name = 'new_stories' and action = 'insert'
  and team_id = 'c0000000-0000-0000-0000-000000000001'), 4, 'new_stories inserts audited (incl. seed)');
insert into public.new_story_ticks (new_story_id, person_id)
values ('f2000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000003');
select is((select team_id from public.audit_log where table_name = 'new_story_ticks' and action = 'insert'
  order by id desc limit 1), 'c0000000-0000-0000-0000-000000000001'::uuid, 'tick audit derives team_id');

-- realtime
select is((select count(*)::int from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public'
  and tablename in ('schedule_entries','new_stories','new_story_ticks','team_notes')), 4, 'new tables published to realtime');

select * from finish();
rollback;
