begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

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

-- ── Fixtures (as postgres: guards are skipped without a JWT) ────────────────
-- ทีม1 c…01 lead1 / member1; ทีม2 c…02 lead2.
insert into public.new_stories (id, team_id, code) values
  ('f5000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', '9-9-901');
insert into public.schedule_entries (id, team_id, code, sent_to_new) values
  ('f6000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', '18-901', false);
insert into public.income (team_id, story_id, month, amount) values
  ('c0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', '2025-01', 100);
insert into public.day_links_archive (saved_at, saved_by_name, links) values
  (now(), 'ทดสอบ', '[{"day":"จันทร์","url":"https://example.com/a","label":""}]');

-- ── 1. a lead cannot take another team's card or schedule entry ─────────────
select act_as('lead2@test.local');
select throws_ok($$select public.promote_new_story('f5000000-0000-0000-0000-000000000001',
  '{"team_id":"c0000000-0000-0000-0000-000000000002","person_id":"b0000000-0000-0000-0000-000000000004",
    "code":"9-901","name":"x","days":["จันทร์"]}'::jsonb)$$,
  'P0001', 'เฉพาะหัวหน้าทีม', 'lead2 cannot promote a ทีม1 card into ทีม2');
select throws_ok($$select public.new_story_from_schedule('f6000000-0000-0000-0000-000000000001',
  '{"team_id":"c0000000-0000-0000-0000-000000000002","code":"18-901"}'::jsonb)$$,
  'P0001', 'เฉพาะหัวหน้าทีม', 'lead2 cannot send a ทีม1 schedule entry');
reset role;
select is((select promoted_story_id from public.new_stories where id = 'f5000000-0000-0000-0000-000000000001'), null,
  'card is untouched');
select is((select sent_to_new from public.schedule_entries where id = 'f6000000-0000-0000-0000-000000000001'), false,
  'schedule entry is untouched');

select act_as('lead1@test.local');
select lives_ok($$select public.promote_new_story('f5000000-0000-0000-0000-000000000001',
  '{"team_id":"c0000000-0000-0000-0000-000000000001","person_id":"b0000000-0000-0000-0000-000000000003",
    "code":"9-901","name":"x","days":["จันทร์"]}'::jsonb)$$,
  'lead1 still promotes an own-team card');
select lives_ok($$select public.new_story_from_schedule('f6000000-0000-0000-0000-000000000001',
  '{"team_id":"c0000000-0000-0000-0000-000000000001","code":"18-901"}'::jsonb)$$,
  'lead1 still sends an own-team schedule entry');

-- ── 2. income after the story moves team ────────────────────────────────────
reset role;
update public.stories set team_id = 'c0000000-0000-0000-0000-000000000002', person_id = 'b0000000-0000-0000-0000-000000000004'
  where id = 'd0000000-0000-0000-0000-000000000001';
select act_as('lead2@test.local');
select lives_ok($$select public.set_income('d0000000-0000-0000-0000-000000000001', '2025-01', 250)$$,
  'new team lead edits income left on the old team');
reset role;
select is((select amount::int || '|' || team_id::text from public.income
           where story_id = 'd0000000-0000-0000-0000-000000000001' and month = '2025-01' and deleted_at is null),
  '250|c0000000-0000-0000-0000-000000000001', 'income edited, row keeps its original team');
select act_as('member1@test.local');
select throws_ok($$select public.set_income('d0000000-0000-0000-0000-000000000001', '2025-01', 1)$$,
  'P0001', 'ไม่มีสิทธิ์ในทีมนี้', 'a member still cannot edit income');

-- ── 3. archive deletes ──────────────────────────────────────────────────────
select act_as('member1@test.local');
delete from public.day_links_archive where saved_by_name = 'ทดสอบ';
reset role;
select is((select count(*)::int from public.day_links_archive where saved_by_name = 'ทดสอบ'), 1,
  'a member cannot delete archive sets');
select act_as('lead1@test.local');
delete from public.day_links_archive where saved_by_name = 'ทดสอบ';
reset role;
select is((select count(*)::int from public.day_links_archive where saved_by_name = 'ทดสอบ'), 0,
  'a lead deletes an archive set');
select is((select count(*)::int from public.audit_log
           where table_name = 'day_links_archive' and action = 'delete' and diff ->> 'saved_by_name' = 'ทดสอบ'), 1,
  'archive deletion is audited');
select is((select count(*)::int from public.audit_log where table_name = 'day_links_archive' and action = 'insert'), 0,
  'archive inserts are not audited');

select * from finish();
rollback;
