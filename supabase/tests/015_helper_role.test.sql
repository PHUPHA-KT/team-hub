begin;
create extension if not exists pgtap with schema extensions;
select plan(42);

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

-- Fixture: ผู้ช่วยหนึ่ง is a member of ทีม2 and a helper of ทีม1.
insert into auth.users (id, instance_id, aud, role, email)
values ('99999999-0000-0000-0000-000000000015', '00000000-0000-0000-0000-000000000000',
        'authenticated', 'authenticated', 'helper@test.local');
insert into public.people (id, name, user_id) values
  ('b0000000-0000-0000-0000-000000000015', 'ผู้ช่วยหนึ่ง', '99999999-0000-0000-0000-000000000015');
insert into public.team_members (team_id, person_id, role) values
  ('c0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000015', 'member');

-- ── constraint ──────────────────────────────────────────────────────────────
select lives_ok($$insert into public.team_members (team_id, person_id, role) values
  ('c0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000015', 'helper')$$,
  'role helper is allowed');
select throws_ok($$insert into public.team_members (team_id, person_id, role) values
  ('c0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000005', 'boss')$$,
  '23514', null, 'other roles are still rejected');

insert into public.new_stories (id, team_id, code) values
  ('f5000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', '15-1'),
  ('f5000000-0000-0000-0000-000000000002', 'c0000000-0000-0000-0000-000000000001', '15-2');

select ok(not ('b0000000-0000-0000-0000-000000000015' = any (public.split_rotation('c0000000-0000-0000-0000-000000000001'))),
  'a helper is not in the split rotation');
select ok('b0000000-0000-0000-0000-000000000015' = any (public.split_rotation('c0000000-0000-0000-0000-000000000002')),
  'the helper is still in the rotation of their own team');

-- ── as the helper ───────────────────────────────────────────────────────────
select act_as('helper@test.local');

select ok(public.is_in_team('c0000000-0000-0000-0000-000000000001'), 'helper row counts as in the team');
select ok(not public.is_worker_of('c0000000-0000-0000-0000-000000000001'), 'helper is not a worker of the team');
select ok(public.is_worker_of('c0000000-0000-0000-0000-000000000002'), 'helper is a worker of their own team');
select ok(not public.is_lead_of('c0000000-0000-0000-0000-000000000001'), 'helper does not lead the team');
select ok(not public.is_lead_anywhere(), 'helper is not a lead anywhere');
select throws_ok($$select * from public.coin_platform_totals()$$, 'P0001', 'เฉพาะหัวหน้าทีม', 'helper sees no money');

select ok((select count(*) from public.stories where team_id = 'c0000000-0000-0000-0000-000000000001') > 0,
  'helper reads the team stories');
select ok((select count(*) from public.backlog_episodes where story_id = 'd0000000-0000-0000-0000-000000000001') > 0,
  'helper reads the team backlog');
select ok((select count(*) from public.new_stories where team_id = 'c0000000-0000-0000-0000-000000000001') >= 2,
  'helper reads the team new stories');

select lives_ok($$select public.set_story_status('d0000000-0000-0000-0000-000000000001', 'จันทร์', 'done')$$,
  'helper sets a story status');
select is((select status from public.story_status where story_id = 'd0000000-0000-0000-0000-000000000001'
  and day = 'จันทร์' order by week_start desc limit 1), 'done', 'the status is stored');
select lives_ok($$select public.add_backlog('d0000000-0000-0000-0000-000000000001', array['50','51','52'])$$,
  'helper adds backlog');
select lives_ok($$select public.finish_backlog((select id from public.backlog_episodes
  where story_id = 'd0000000-0000-0000-0000-000000000001' and ep = '50' and deleted_at is null))$$,
  'helper finishes a backlog episode');
select lives_ok($$select public.unfinish_backlog((select id from public.backlog_episodes
  where story_id = 'd0000000-0000-0000-0000-000000000001' and ep = '50' and deleted_at is null))$$,
  'helper unfinishes their own finished episode');
select is((select count(*)::int from public.backlog_episodes where story_id = 'd0000000-0000-0000-0000-000000000001'
  and ep = '50' and done_at is null and deleted_at is null), 1, 'the episode is live again');
select lives_ok($$select public.remove_backlog((select id from public.backlog_episodes
  where story_id = 'd0000000-0000-0000-0000-000000000001' and ep = '51' and deleted_at is null))$$,
  'helper removes a backlog episode');
select lives_ok($$select public.clear_backlog('d0000000-0000-0000-0000-000000000001')$$, 'helper clears backlog');
select is((select count(*)::int from public.backlog_episodes where story_id = 'd0000000-0000-0000-0000-000000000001'
  and done_at is null and deleted_at is null), 0, 'backlog is cleared');
select lives_ok($$select public.missed_to_backlog('d0000000-0000-0000-0000-000000000002', 'จันทร์', array['41'])$$,
  'helper moves a missed day to backlog');

select throws_ok($$select public.set_new_story_tick('f5000000-0000-0000-0000-000000000001',
  'b0000000-0000-0000-0000-000000000003', true)$$, 'P0001', 'ไม่มีสิทธิ์ในทีมนี้', 'helper cannot tick a team new story');
select throws_ok($$select public.save_split('f5000000-0000-0000-0000-000000000001', 1, 4,
  array['b0000000-0000-0000-0000-000000000003']::uuid[])$$, 'P0001', 'ไม่มีสิทธิ์ในทีมนี้', 'helper cannot split a team new story');
select throws_ok($$select public.move_person_team('b0000000-0000-0000-0000-000000000015',
  'c0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000002')$$,
  'P0001', 'เฉพาะหัวหน้าทีม', 'helper cannot move people');

-- ── as a member of the helped team ──────────────────────────────────────────
select act_as('member1@test.local');

select throws_ok($$select public.set_new_story_tick('f5000000-0000-0000-0000-000000000001',
  'b0000000-0000-0000-0000-000000000015', true)$$, 'P0001', 'ไม่มีสมาชิกในทีมนี้', 'a helper cannot be ticked');
select lives_ok($$select public.set_new_story_tick('f5000000-0000-0000-0000-000000000001',
  'b0000000-0000-0000-0000-000000000002', true)$$, 'lead ticked');
select isnt(public.set_new_story_tick('f5000000-0000-0000-0000-000000000001',
  'b0000000-0000-0000-0000-000000000003', true), null, 'lead + member ticked = done, the helper is not waited for');
select throws_ok($$select public.save_split('f5000000-0000-0000-0000-000000000002', 1, 4,
  array['b0000000-0000-0000-0000-000000000003','b0000000-0000-0000-0000-000000000015']::uuid[])$$,
  'P0001', 'ไม่มีสมาชิกในทีมนี้', 'a helper cannot be in a split order');

-- ── as the helped team's lead ───────────────────────────────────────────────
select act_as('lead1@test.local');

select throws_ok($$update public.stories set person_id = 'b0000000-0000-0000-0000-000000000015'
  where id = 'd0000000-0000-0000-0000-000000000001'$$, 'P0001', 'คนนี้ไม่ได้อยู่ในทีมนี้', 'a helper cannot own a story');
select throws_ok($$insert into public.stories (team_id, person_id, code, name, days)
  values ('c0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000015', '15-9', 'x', '{จันทร์}')$$,
  'P0001', 'คนนี้ไม่ได้อยู่ในทีมนี้', 'a new story cannot be owned by a helper');
select throws_ok($$select public.move_person_team('b0000000-0000-0000-0000-000000000015',
  'c0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000002')$$,
  'P0001', 'เฉพาะหัวหน้าทีม', 'lead1 does not lead the target team');
update public.people set name = 'ผู้ช่วยเปลี่ยนชื่อ' where id = 'b0000000-0000-0000-0000-000000000015';
select is((select name from public.people where id = 'b0000000-0000-0000-0000-000000000015'), 'ผู้ช่วยหนึ่ง',
  'a lead cannot rename a person who only helps their team');

select lives_ok($$insert into public.team_members (team_id, person_id, role) values
  ('c0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000005', 'helper')$$,
  'a lead adds a helper (same rule as adding a member)');
select throws_ok($$insert into public.team_members (team_id, person_id, role) values
  ('c0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000004', 'helper')$$,
  '42501', null, 'a lead still cannot add someone from another team');
delete from public.team_members
  where team_id = 'c0000000-0000-0000-0000-000000000001' and person_id = 'b0000000-0000-0000-0000-000000000015';
select is((select count(*)::int from public.team_members
  where team_id = 'c0000000-0000-0000-0000-000000000001' and person_id = 'b0000000-0000-0000-0000-000000000015'), 0,
  'a lead removes a helper from their team');

-- ── admin ───────────────────────────────────────────────────────────────────
select act_as('admin@test.local');
select lives_ok($$insert into public.team_members (team_id, person_id, role) values
  ('c0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000015', 'helper')$$,
  'admin adds a helper from another team');
select lives_ok($$update public.team_members set role = 'member'
  where team_id = 'c0000000-0000-0000-0000-000000000001' and person_id = 'b0000000-0000-0000-0000-000000000005'$$,
  'admin changes a helper into a member');
select lives_ok($$update public.team_members set role = 'helper'
  where team_id = 'c0000000-0000-0000-0000-000000000001' and person_id = 'b0000000-0000-0000-0000-000000000005'$$,
  'admin changes a member into a helper');

-- import_legacy membership sync leaves helper rows of a legacy team alone
reset role;
update public.teams set legacy_id = 'L15' where id = 'c0000000-0000-0000-0000-000000000001';
select act_as('admin@test.local');
select lives_ok($$select public.import_legacy(jsonb_build_object('version', 1,
  'teams', jsonb_build_array(jsonb_build_object('legacyId', 'L15', 'name', 'ทีม1', 'sort', 1,
    'members', '["หัวหน้าหนึ่ง"]'::jsonb, 'splitRotate', '[]'::jsonb, 'splitLast', null, 'splitNext', 0)),
  'people', '[{"name":"หัวหน้าหนึ่ง"}]'::jsonb))$$, 'import runs');
select is((select array_agg(role || ':' || person_id::text order by person_id) from public.team_members
  where team_id = 'c0000000-0000-0000-0000-000000000001'),
  array['lead:b0000000-0000-0000-0000-000000000002', 'helper:b0000000-0000-0000-0000-000000000005',
        'helper:b0000000-0000-0000-0000-000000000015'],
  'helpers stay; workers missing from the payload are dropped');

select * from finish();
rollback;
