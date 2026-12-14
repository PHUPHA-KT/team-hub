begin;
create extension if not exists pgtap with schema extensions;
select plan(39);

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

create function public.act_none() returns void
language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
end;
$$;

-- fabricated payload: 1 team (2 members + 1 outside owner), 3 stories, 1 schedule entry + 1 new story in one chain
create function public.tp(p_members jsonb default '["คนเอ","คนบี"]') returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'version', 1,
    'teams', jsonb_build_array(jsonb_build_object('legacyId', '1', 'name', 'ทีมนำเข้า', 'sort', 9,
      'members', p_members, 'splitRotate', '["คนบี","คนเอ"]'::jsonb, 'splitLast', null, 'splitNext', 1)),
    'people', '[{"name":"คนเอ"},{"name":"คนบี"},{"name":"คนซี"}]'::jsonb,
    'stories', '[
      {"legacyId":"r_a1","teamLegacyId":"1","person":"คนเอ","code":"18-101-ก","name":"เรื่องหนึ่ง","origName":"","link":"https://example.com/1","gdrive":"","days":["จันทร์"],"monthDates":[],"monthDatesSince":null,"lastEp":"12","coinsPerEp":null,"dropped":null,"pauseUntil":null,"lcCheckedAt":null,"lcCheckedBy":null,"lcFound":false,"seasonCheckedAt":null,"seasonCheckedBy":null,"chainId":"90000000-0000-0000-0000-000000000001"},
      {"legacyId":"r_a2","teamLegacyId":"1","person":"คนซี","code":"18-102","name":"เรื่องสอง","origName":"","link":"","gdrive":"","days":["จันทร์","พุธ"],"monthDates":[],"monthDatesSince":null,"lastEp":"9.5","coinsPerEp":null,"dropped":"lc","pauseUntil":"2026-12-01","lcCheckedAt":"2026-12-02T03:00:00Z","lcCheckedBy":"คนเอ","lcFound":true,"seasonCheckedAt":null,"seasonCheckedBy":null,"chainId":"90000000-0000-0000-0000-000000000002"},
      {"legacyId":"r_a3","teamLegacyId":"1","person":null,"code":"11-7","name":"เรื่องตามวันที่","origName":"","link":"","gdrive":"","days":["ตามวันที่"],"monthDates":[5,15],"monthDatesSince":"2026-12-01","lastEp":null,"coinsPerEp":3,"dropped":null,"pauseUntil":null,"lcCheckedAt":null,"lcCheckedBy":null,"lcFound":false,"seasonCheckedAt":null,"seasonCheckedBy":null,"chainId":"90000000-0000-0000-0000-000000000003"}
    ]'::jsonb,
    'storyStatus', '[
      {"storyLegacyId":"r_a1","weekStart":"2026-12-14","day":"จันทร์","status":"done"},
      {"storyLegacyId":"r_a3","weekStart":"2026-11-30","day":"2026-12-05","status":"skipped"}
    ]'::jsonb,
    'backlog', '[
      {"storyLegacyId":"r_a1","ep":"10","owner":null},
      {"storyLegacyId":"r_a1","ep":"11","owner":"คนบี"}
    ]'::jsonb,
    'schedule', '[
      {"legacyId":"sc1","code":"18-103-ข","openDate":"2027-01-10","firstDate":null,"person":"คนบี","status":"opened","link":"","note":"","sentToNew":true,"chainId":"90000000-0000-0000-0000-000000000004"}
    ]'::jsonb,
    'newStories', '[
      {"legacyId":"n1","teamLegacyId":"1","code":"18-103-ข","link":"","gdrive":"","days":["พุธ"],"monthDates":[],"createdAt":"2026-12-01T03:00:00Z","split":{"from":0,"to":9,"order":["คนบี","คนเอ"],"at":"2026-12-03T03:00:00Z","by":"คนเอ"},"promotedStoryLegacyId":null,"fromScheduleLegacyId":"sc1","doneAt":null,"chainId":"90000000-0000-0000-0000-000000000004"}
    ]'::jsonb,
    'ticks', '[{"newStoryLegacyId":"n1","person":"คนเอ","tickedAt":"2026-12-10T03:00:00Z"}]'::jsonb,
    'teamNotes', '[{"teamLegacyId":"1","text":"โน้ตนำเข้า"}]'::jsonb,
    'dayLinks', '[{"day":"จันทร์","url":"https://example.com/d","label":"ลิงก์","sort":1}]'::jsonb,
    'dayLinksArchive', '[{"savedAt":"2026-12-01T03:00:00Z","savedByName":"ไม่ระบุ","links":[{"day":"พุธ","url":"https://example.com/a"}]}]'::jsonb,
    'expenses', '[{"legacyId":"e1","platform":"Ridi","amount":700,"date":null,"note":"","coins":null,"reimbursed":true}]'::jsonb,
    'coinUsage', '[{"legacyId":"cu1","teamLegacyId":"1","platform":"ridi","coins":300,"eps":["10"],"storyLegacyId":"r_a1","date":"2026-12-02","note":"","byPerson":"คนเอ","createdAt":null}]'::jsonb,
    'income', '[
      {"legacyId":"in1","teamLegacyId":"1","storyLegacyId":"r_a1","month":"2026-11","amount":1000,"createdAt":null},
      {"legacyId":"in2","teamLegacyId":"1","storyLegacyId":"r_a1","month":"2026-11","amount":1200,"createdAt":null}
    ]'::jsonb
  )
$$;
grant execute on function public.tp(jsonb) to authenticated;

-- same payload plus a story that holds the schedule chain's code key from another chain
create function public.tp_bad() returns jsonb
language sql stable as $$
  select jsonb_set(public.tp(), '{stories}', (public.tp() -> 'stories') || jsonb_build_array(jsonb_build_object(
    'legacyId', 'r_bad', 'teamLegacyId', '1', 'person', null, 'code', 'ซ้ำ-18-103', 'name', 'ชนสาย', 'origName', '',
    'link', '', 'gdrive', '', 'days', jsonb_build_array('ศุกร์'), 'monthDates', '[]'::jsonb, 'monthDatesSince', null,
    'lastEp', null, 'coinsPerEp', null, 'dropped', null, 'pauseUntil', null, 'lcCheckedAt', null, 'lcCheckedBy', null,
    'lcFound', false, 'seasonCheckedAt', null, 'seasonCheckedBy', null, 'chainId', '90000000-0000-0000-0000-0000000000ff')))
$$;
grant execute on function public.tp_bad() to authenticated;

create table public.t_ids (k text primary key, v text);
grant all on public.t_ids to authenticated;

-- an account whose display name equals a payload member
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
values ('a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000000',
        'authenticated', 'authenticated', 'khon-a@test.local', '{"name":"คนเอ"}');

-- an account named like a payload person but already linked to someone else: must not be suggested
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
values ('a0000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-000000000000',
        'authenticated', 'authenticated', 'khon-c@test.local', '{"name":"คนซี"}');
update public.people set user_id = 'a0000000-0000-0000-0000-0000000000a2' where name = 'คนว่าง';

-- ── access ──────────────────────────────────────────────────────────────────
select act_as('lead1@test.local');
select throws_ok($$select public.import_legacy(public.tp())$$, 'P0001', 'เฉพาะแอดมิน', 'lead cannot import');
select act_as('member1@test.local');
select throws_ok($$select public.import_legacy(public.tp())$$, 'P0001', 'เฉพาะแอดมิน', 'member cannot import');
select act_none();
set local role anon;
select throws_ok($$select public.import_legacy(public.tp())$$, '42501', null, 'anon cannot import');
reset role;

-- ── first run ───────────────────────────────────────────────────────────────
select act_as('admin@test.local');
select is(public.import_legacy(public.tp()),
  '{"counts":{"teams":1,"people":3,"team_members":2,"stories":3,"schedule_entries":1,"new_stories":1,"story_status":2,
    "backlog_episodes":2,"new_story_ticks":1,"team_notes":1,"day_links":1,"day_links_archive":1,"expenses":1,
    "coin_usage":1,"income":1},"linkSuggestions":[{"personName":"คนเอ","email":"khon-a@test.local"}]}'::jsonb,
  'first run: counts per table and one link suggestion (linked account excluded)');
select act_none();
select is((select count(*)::int from public.stories where legacy_id like 'r\_a%'), 3, 'stories loaded');
select is((select count(distinct chain_id)::int from public.stories s where legacy_id like 'r\_a%'), 3, 'story chains kept');
select is((select s.chain_id from public.schedule_entries s where s.legacy_id = 'sc1'),
  (select n.chain_id from public.new_stories n where n.legacy_id = 'n1'), 'schedule entry and new story share a chain');
select is((select n.chain_id::text from public.new_stories n where n.legacy_id = 'n1'),
  '90000000-0000-0000-0000-000000000004', 'payload chain id used');
select is((select string_agg(coalesce(p.name, '-'), ',' order by b.ep)
           from public.backlog_episodes b left join public.people p on p.id = b.owner_person_id), '-,คนบี'::text,
  'owner set only for the foreign episode') ;
select is((select split_next from public.teams where legacy_id = '1'), 1, 'split_next from payload');
select is((select array_agg(p.name order by r.ord) from public.teams t,
           unnest(t.split_rotate) with ordinality r(id, ord) join public.people p on p.id = r.id
           where t.legacy_id = '1'), array['คนบี', 'คนเอ'], 'split_rotate resolved in order');
select is((select i.amount from public.income i), 1200::numeric, 'income duplicate: last wins');
select is((select (split ->> 'by') is not null and (split -> 'order' ->> 0)::uuid = (select id from public.people where name = 'คนบี')
           from public.new_stories where legacy_id = 'n1'), true, 'split names resolved to people ids');
select is((select user_id from public.people where name = 'คนเอ'), null,
  'import never links an account by name');
select is((select sent_to_new from public.schedule_entries where legacy_id = 'sc1'), true, 'schedule sent_to_new kept (guard bypass)');
select is((select created_by from public.expenses where legacy_id = 'e1'), null, 'expense created_by stays null (guard bypass)');
select is((select updated_by from public.team_notes where team_id = (select id from public.teams where legacy_id = '1')), null,
  'team note updated_by stays null (guard bypass)');
select is((select from_schedule_id = (select id from public.schedule_entries where legacy_id = 'sc1') and created_by is null
           from public.new_stories where legacy_id = 'n1'), true, 'new story keeps from_schedule_id and null created_by (guard bypass)');
select is((select count(*)::int from public.people where name = 'คนซี' and user_id is null), 1, 'unmatched person left unlinked');
select is(current_setting('app.importing', true), 'off', 'importing flag reset after the call');
select is((select value ->> 'final' from public.app_state where key = 'last_import'), 'false', 'last_import recorded');

-- ── second run is identical ─────────────────────────────────────────────────
insert into public.t_ids select 'team', id::text from public.teams where legacy_id = '1';
insert into public.t_ids select 'p:' || name, id::text from public.people where legacy_name is not null;
update public.team_members set role = 'lead'
  where person_id = (select id from public.people where name = 'คนเอ');
select act_as('admin@test.local');
select is(public.import_legacy(public.tp()),
  '{"counts":{"teams":1,"people":3,"team_members":2,"stories":3,"schedule_entries":1,"new_stories":1,"story_status":2,
    "backlog_episodes":2,"new_story_ticks":1,"team_notes":1,"day_links":1,"day_links_archive":1,"expenses":1,
    "coin_usage":1,"income":1},"linkSuggestions":[{"personName":"คนเอ","email":"khon-a@test.local"}]}'::jsonb,
  'second run: same counts and suggestions');
select act_none();
select is((select id::text from public.teams where legacy_id = '1'), (select v from public.t_ids where k = 'team'), 'team id kept');
select is((select count(*)::int from public.people p join public.t_ids t on t.k = 'p:' || p.name and t.v = p.id::text
           where p.legacy_name is not null), 3, 'people ids kept');
select is((select user_id from public.people where name = 'คนเอ'), null, 'still unlinked after rerun');
select is((select role from public.team_members where person_id = (select id from public.people where name = 'คนเอ')),
  'lead', 'changed role survives');
select is((select count(*)::int from public.stories where legacy_id like 'r\_a%')
  + (select count(*)::int from public.income where legacy_id like 'in%'), 4, 'no duplicate rows after rerun');

-- ── removing a member (even the lead) from the payload drops the membership ─
select act_as('admin@test.local');
select lives_ok($$select public.import_legacy(public.tp('["คนบี"]'::jsonb))$$, 'member left out of the payload is removed');
select act_none();
select is((select count(*)::int from public.team_members tm join public.teams t on t.id = tm.team_id where t.legacy_id = '1'), 1,
  'only the listed member remains');

-- ── a clashing code key rolls everything back ───────────────────────────────
select act_as('admin@test.local');
select throws_ok($$select public.import_legacy(public.tp_bad())$$, '23505', 'รหัสนี้มีอยู่แล้ว', 'code key claimed by another chain fails');
select act_none();
select is((select count(*)::int from public.stories where legacy_id like 'r\_%'), 3, 'nothing changed after the failed call');

-- ── wipe order: no set-null updates on children (no extra audit rows) ──────
select act_none();
create temp table t_audit as select coalesce(max(id), 0) as m from public.audit_log;
grant select on t_audit to authenticated;
select act_as('admin@test.local');
select lives_ok($$select public.import_legacy(public.tp())$$, 're-import before the audit check');
select act_none();
select is((select count(*)::int from public.audit_log
           where id > (select m from t_audit) and action = 'update'
             and table_name in ('coin_usage', 'income', 'backlog_episodes')), 0,
  'wipe leaves no update audit rows on children');

-- ── a live team with the same name and no legacy id is adopted ──────────────
insert into public.teams (id, name, sort) values ('c0000000-0000-0000-0000-0000000000aa', 'ทีมเดิมแอดมิน', 5);
select act_as('admin@test.local');
select lives_ok($$select public.import_legacy('{"version":1,"teams":[{"legacyId":"adopt1","name":"ทีมเดิมแอดมิน","sort":0,"members":[],"splitRotate":[],"splitLast":null,"splitNext":0}]}'::jsonb)$$,
  'import with an admin-made team of the same name');
select act_none();
select is((select count(*)::int from public.teams where name = 'ทีมเดิมแอดมิน' and deleted_at is null
           and id = 'c0000000-0000-0000-0000-0000000000aa' and legacy_id = 'adopt1'), 1, 'team adopted (same id, legacy id set)');

-- ── a soft-deleted legacy person colliding with a live one -> clear error ───
insert into public.people (name, legacy_name, deleted_at) values ('คนเก่าซ้ำ', 'คนเก่าซ้ำ', now());
insert into public.people (name) values ('คนเก่าซ้ำ');
select act_as('admin@test.local');
select throws_ok($$select public.import_legacy('{"version":1,"people":[{"name":"คนเก่าซ้ำ"}]}'::jsonb)$$,
  'P0001', 'ชื่อคน คนเก่าซ้ำ ซ้ำกับคนที่มีอยู่ แก้ชื่อในหลังบ้านก่อน', 'deleted legacy person vs live person');
select act_none();

-- ── final run is one-way ────────────────────────────────────────────────────
select act_as('admin@test.local');
select lives_ok($$select public.import_legacy(public.tp(), true)$$, 'final run succeeds');
select act_none();
select is((select (value ->> 'at') is not null from public.app_state where key = 'cutover_done'), true, 'cutover_done recorded');
select act_as('admin@test.local');
select throws_ok($$select public.import_legacy(public.tp())$$, 'P0001', 'ย้ายข้อมูลครั้งสุดท้ายไปแล้ว รันซ้ำไม่ได้', 'later calls refused');

select * from finish();
rollback;
