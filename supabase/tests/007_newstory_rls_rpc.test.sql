begin;
create extension if not exists pgtap with schema extensions;
select plan(105);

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
insert into auth.users (id, instance_id, aud, role, email)
values ('a0000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000000',
        'authenticated', 'authenticated', 'backup@test.local'),
       ('a0000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000000',
        'authenticated', 'authenticated', 'member1b@test.local');
update public.profiles set is_backup = true where user_id = 'a0000000-0000-0000-0000-000000000005';
insert into public.people (id, name, user_id) values
  ('b0000000-0000-0000-0000-000000000006', 'สมาชิกหนึ่งบี', 'a0000000-0000-0000-0000-000000000006');
insert into public.team_members (team_id, person_id, role) values
  ('c0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000006', 'member');
-- ทีม1 members: lead b..02, member b..03, member b..06. b..05 is nobody's member.
update public.teams set split_rotate = array['b0000000-0000-0000-0000-000000000002'::uuid,
  'b0000000-0000-0000-0000-000000000003', 'b0000000-0000-0000-0000-000000000006'], split_next = 0
  where id = 'c0000000-0000-0000-0000-000000000001';

insert into public.new_stories (id, team_id, code, deleted_at) values
  ('f2000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', '7-18-228', null),
  ('f2000000-0000-0000-0000-000000000002', 'c0000000-0000-0000-0000-000000000001', '7-18-240', now()),
  ('f2000000-0000-0000-0000-000000000003', 'c0000000-0000-0000-0000-000000000001', '5-11-209', now()),
  ('f2000000-0000-0000-0000-000000000004', 'c0000000-0000-0000-0000-000000000001', '7-18-253', null),
  ('f2000000-0000-0000-0000-000000000005', 'c0000000-0000-0000-0000-000000000001', '0-18-209', null),
  ('f2000000-0000-0000-0000-000000000006', 'c0000000-0000-0000-0000-000000000001', 'ชื่อเรื่อง', null),
  ('f2000000-0000-0000-0000-000000000007', 'c0000000-0000-0000-0000-000000000001', '7-18-270', null);
select set_config('app.chain_ok', 'on', true);
insert into public.stories (id, team_id, name, code, chain_id)
  select 'd2000000-0000-0000-0000-000000000001', team_id, 'ผูกสาย', '7-18-270', chain_id
  from public.new_stories where id = 'f2000000-0000-0000-0000-000000000007';
select set_config('app.chain_ok', '', true);
insert into public.schedule_entries (id, team_id, code, status) values
  ('f3000000-0000-0000-0000-000000000001', null, '18-61-ก', 'planned'),
  ('f3000000-0000-0000-0000-000000000002', null, '18-62', 'opened'),
  ('f3000000-0000-0000-0000-000000000003', null, '18-63', 'planned'),
  ('f3000000-0000-0000-0000-000000000004', null, '18-64', 'planned');
insert into public.schedule_entries (id, team_id, code, status, deleted_at) values
  ('f3000000-0000-0000-0000-000000000005', null, '18-65', 'planned', now());
update public.schedule_entries set open_date = '2026-01-01' where id = 'f3000000-0000-0000-0000-000000000004';
update public.team_notes set text = 'โน้ตทีมหนึ่ง' where team_id = 'c0000000-0000-0000-0000-000000000001';

-- ── Hygiene ─────────────────────────────────────────────────────────────────
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = any(array['can_work_on_new','set_new_story_tick','split_rotation',
    'save_split','promote_new_story','new_story_from_schedule','schedule_mark','next_serials','code_conflicts',
    'new_story_tray','guard_new_story_cols','guard_schedule_cols','guard_team_notes'])
    and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('public', p.oid, 'execute'))),
  0, 'new RPCs and helpers are not executable by anon/public');
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = any(array['can_work_on_new','split_rotation'])
    and has_function_privilege('authenticated', p.oid, 'execute')),
  0, 'can_work_on_new and split_rotation are internal only');
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prosecdef
    and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')),
  0, 'every security definer function pins search_path');

-- ── member1: ticks ──────────────────────────────────────────────────────────
select act_as('member1@test.local');

select is(public.set_new_story_tick('f2000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000003', true),
  null::timestamptz, 'one tick of three: not done');
select is(public.set_new_story_tick('f2000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000003', true),
  null::timestamptz, 'ticking again is idempotent');
select lives_ok($$select public.set_new_story_tick('f2000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000002', true)$$,
  'member ticks for a teammate');
select isnt(public.set_new_story_tick('f2000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000006', true),
  null::timestamptz, 'everyone ticked: done_at is set');
select isnt((select done_at from public.new_stories where id = 'f2000000-0000-0000-0000-000000000001'),
  null::timestamptz, 'done_at stored on the card');
select is(public.set_new_story_tick('f2000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000006', false),
  null::timestamptz, 'unticking clears done_at');
select is((select count(*)::int from public.new_story_ticks where new_story_id = 'f2000000-0000-0000-0000-000000000001'),
  2, 'two ticks remain');
select throws_ok($$select public.set_new_story_tick('f2000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000003', null)$$,
  'P0001', 'ข้อมูลไม่ครบ', 'a null p_on is rejected');
select throws_ok($$select public.set_new_story_tick('f2000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000005', true)$$,
  'P0001', 'ไม่มีสมาชิกในทีมนี้', 'ticking a non-member is rejected');
select throws_ok($$select public.set_new_story_tick('f2000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000003', true)$$,
  'P0001', 'ไม่พบเรื่องนี้', 'ticking a deleted card is rejected');
select throws_ok($$insert into public.new_story_ticks (new_story_id, person_id)
  values ('f2000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000006')$$,
  '42501', null, 'direct tick insert is blocked');

-- reads include soft-deleted rows
select is((select count(*)::int from public.new_stories where id::text like 'f2000000%'), 7,
  'member reads own team cards including soft-deleted');
select is((select count(*)::int from public.schedule_entries where id::text like 'f3000000%'), 5, 'member reads all schedule entries');
select is((select count(*)::int from public.new_story_ticks where new_story_id = 'f2000000-0000-0000-0000-000000000001'), 2,
  'member reads ticks');

-- ── member1: split ──────────────────────────────────────────────────────────
select throws_ok($$select public.save_split('f2000000-0000-0000-0000-000000000001', -1, 5,
  array['b0000000-0000-0000-0000-000000000003']::uuid[])$$,
  'P0001', 'ใส่ตอนแรกและถึงตอนให้ถูก (ถึงตอน ≥ ตอนแรก)', 'negative from is rejected');
select throws_ok($$select public.save_split('f2000000-0000-0000-0000-000000000001', 5, 4,
  array['b0000000-0000-0000-0000-000000000003']::uuid[])$$,
  'P0001', 'ใส่ตอนแรกและถึงตอนให้ถูก (ถึงตอน ≥ ตอนแรก)', 'to < from is rejected');
select throws_ok($$select public.save_split('f2000000-0000-0000-0000-000000000001', 0, 2000,
  array['b0000000-0000-0000-0000-000000000003']::uuid[])$$,
  'P0001', 'ใส่ตอนแรกและถึงตอนให้ถูก (ถึงตอน ≥ ตอนแรก)', 'range of 2000 or more is rejected');
select throws_ok($$select public.save_split('f2000000-0000-0000-0000-000000000001', 1, 4, '{}'::uuid[])$$,
  'P0001', 'ใส่ลำดับคนให้ถูก', 'empty order is rejected');
select throws_ok($$select public.save_split('f2000000-0000-0000-0000-000000000001', 1, 4,
  array['b0000000-0000-0000-0000-000000000003','b0000000-0000-0000-0000-000000000003']::uuid[])$$,
  'P0001', 'ใส่ลำดับคนให้ถูก', 'duplicate order is rejected');
select throws_ok($$select public.save_split('f2000000-0000-0000-0000-000000000001', 1, 4,
  array[['b0000000-0000-0000-0000-000000000003'],['b0000000-0000-0000-0000-000000000006']]::uuid[])$$,
  'P0001', 'ใส่ลำดับคนให้ถูก', 'a 2-D order is rejected');
select throws_ok($$select public.save_split('f2000000-0000-0000-0000-000000000001', 1, 4,
  array['b0000000-0000-0000-0000-000000000005']::uuid[])$$,
  'P0001', 'ไม่มีสมาชิกในทีมนี้', 'a non-member in the order is rejected');
select lives_ok($$select public.save_split('f2000000-0000-0000-0000-000000000001', 1, 10,
  array['b0000000-0000-0000-0000-000000000003','b0000000-0000-0000-0000-000000000006','b0000000-0000-0000-0000-000000000002']::uuid[])$$,
  'first split saved');
select is((select split_next from public.teams where id = 'c0000000-0000-0000-0000-000000000001'), 2,
  'first split advances split_next to the index after order[0]');
select is((select split ->> 'by' from public.new_stories where id = 'f2000000-0000-0000-0000-000000000001'),
  'b0000000-0000-0000-0000-000000000003', 'split records who saved it');
select lives_ok($$select public.save_split('f2000000-0000-0000-0000-000000000001', 1, 12,
  array['b0000000-0000-0000-0000-000000000002','b0000000-0000-0000-0000-000000000003','b0000000-0000-0000-0000-000000000006']::uuid[])$$,
  're-split saved');
select is((select split_next from public.teams where id = 'c0000000-0000-0000-0000-000000000001'), 2,
  'a re-split does not advance split_next');
select is((select (split ->> 'to')::int from public.new_stories where id = 'f2000000-0000-0000-0000-000000000001'), 12,
  're-split replaced the range');

-- ── member1: guarded direct writes ──────────────────────────────────────────
with u as (update public.new_stories set done_at = now() where id = 'f2000000-0000-0000-0000-000000000001' returning 1)
select is(count(*)::int, 0, 'member direct card update affects 0 rows') from u;
select throws_ok($$insert into public.new_stories (team_id, code) values ('c0000000-0000-0000-0000-000000000001', '7-18-90')$$,
  '42501', null, 'member cannot insert a card');
select throws_ok($$select public.promote_new_story('f2000000-0000-0000-0000-000000000001',
  '{"team_id":"c0000000-0000-0000-0000-000000000001","code":"7-18-228","name":"x","days":["จันทร์"]}'::jsonb)$$,
  'P0001', 'เฉพาะหัวหน้าทีม', 'member cannot promote');
select throws_ok($$select public.new_story_from_schedule('f3000000-0000-0000-0000-000000000003',
  '{"team_id":"c0000000-0000-0000-0000-000000000001","code":"18-63"}'::jsonb)$$,
  'P0001', 'เฉพาะหัวหน้าทีม', 'member cannot send a schedule entry to new stories');
select throws_ok($$insert into public.schedule_entries (code) values ('18-80')$$,
  '42501', null, 'member cannot insert schedule entries');
select throws_ok($$select public.schedule_mark('f3000000-0000-0000-0000-000000000003', 'firstout')$$,
  'P0001', 'เฉพาะหัวหน้าทีม', 'member cannot mark a schedule entry');

-- team_notes
select is((select count(*)::int from public.team_notes), 1, 'member reads own team note');
select throws_ok($$insert into public.team_notes (team_id, text) values ('c0000000-0000-0000-0000-000000000002', 'x')$$,
  '42501', null, 'member cannot insert a note');
with u as (update public.team_notes set text = 'แก้' where team_id = 'c0000000-0000-0000-0000-000000000001' returning 1)
select is(count(*)::int, 0, 'member cannot update the note') from u;

-- tray / lookups are open to members
select is((select count(*)::int from public.new_story_tray() where id = 'f2000000-0000-0000-0000-000000000007'), 0,
  'tray hides a card whose chain already has a live story');
select is((select count(*)::int from public.new_story_tray() where id = 'f2000000-0000-0000-0000-000000000004'), 1,
  'tray shows an unpromoted card with a code');
select is((select count(*)::int from public.new_story_tray()
  where id = any(array['f2000000-0000-0000-0000-000000000002','f2000000-0000-0000-0000-000000000005',
    'f2000000-0000-0000-0000-000000000006']::uuid[])), 0, 'tray hides deleted, 0- and code-less cards');

-- ── other team member / backup ──────────────────────────────────────────────
select act_as('lead2@test.local');
select throws_ok($$select public.set_new_story_tick('f2000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000003', true)$$,
  'P0001', 'ไม่มีสิทธิ์ในทีมนี้', 'a member of another team cannot tick');
select throws_ok($$select public.save_split('f2000000-0000-0000-0000-000000000001', 1, 4,
  array['b0000000-0000-0000-0000-000000000003']::uuid[])$$,
  'P0001', 'ไม่มีสิทธิ์ในทีมนี้', 'a member of another team cannot split');
select is((select count(*)::int from public.new_stories where id::text like 'f2000000%'), 7,
  'a lead anywhere reads other teams'' cards');

select act_as('backup@test.local');
select throws_ok($$select public.set_new_story_tick('f2000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000003', true)$$,
  'P0001', 'ไม่มีสิทธิ์ในทีมนี้', 'backup cannot tick');
select is((select count(*)::int from public.new_stories where id::text like 'f2000000%'), 7, 'backup reads every card');
select is((select count(*)::int from public.new_story_tray()), 0, 'backup gets an empty tray');
select lives_ok($$select * from public.next_serials()$$, 'backup may read next_serials');
select lives_ok($$select * from public.code_conflicts('18-61')$$, 'backup may read code_conflicts');
select throws_ok($$select public.schedule_mark('f3000000-0000-0000-0000-000000000003', 'firstout')$$,
  'P0001', 'เฉพาะหัวหน้าทีม', 'backup cannot mark a schedule entry');

-- ── lead1 ───────────────────────────────────────────────────────────────────
select act_as('lead1@test.local');

select throws_ok($$update public.new_stories set done_at = now() where id = 'f2000000-0000-0000-0000-000000000001'$$,
  'P0001', 'แก้ได้เฉพาะแอดมิน', 'lead cannot set done_at directly');
select throws_ok($$update public.new_stories set promoted_story_id = 'd0000000-0000-0000-0000-000000000001'
  where id = 'f2000000-0000-0000-0000-000000000001'$$,
  'P0001', 'แก้ได้เฉพาะแอดมิน', 'lead cannot set promoted_story_id directly');
select throws_ok($$update public.new_stories set split = '{"from":1}'::jsonb where id = 'f2000000-0000-0000-0000-000000000001'$$,
  'P0001', 'แก้ได้เฉพาะแอดมิน', 'lead cannot set split directly');
select throws_ok($$update public.new_stories set from_schedule_id = 'f3000000-0000-0000-0000-000000000001'
  where id = 'f2000000-0000-0000-0000-000000000001'$$,
  'P0001', 'แก้ได้เฉพาะแอดมิน', 'lead cannot set from_schedule_id directly');
select throws_ok($$update public.schedule_entries set sent_to_new = true where id = 'f3000000-0000-0000-0000-000000000003'$$,
  'P0001', 'แก้ได้เฉพาะแอดมิน', 'lead cannot set sent_to_new directly');
select lives_ok($$update public.new_stories set link = 'https://example.com/n' where id = 'f2000000-0000-0000-0000-000000000001'$$,
  'lead edits plain card fields');
insert into public.new_stories (id, team_id, code, done_at, split, promoted_story_id, from_schedule_id, created_by)
values ('f2000000-0000-0000-0000-000000000008', 'c0000000-0000-0000-0000-000000000001', '7-18-91', now(), '{"x":1}'::jsonb,
  'd0000000-0000-0000-0000-000000000001', 'f3000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001');
select is((select created_by from public.new_stories where id = 'f2000000-0000-0000-0000-000000000008'),
  'a0000000-0000-0000-0000-000000000002'::uuid, 'new_stories.created_by is forced to the caller');
select is((select row(done_at, split, promoted_story_id, from_schedule_id)::text from public.new_stories
  where id = 'f2000000-0000-0000-0000-000000000008'), row(null, null, null, null)::text,
  'direct insert forces the guarded columns to defaults');
insert into public.schedule_entries (id, team_id, code, sent_to_new, created_by)
values ('f3000000-0000-0000-0000-000000000009', null, '18-92', true, 'a0000000-0000-0000-0000-000000000001');
select is((select created_by from public.schedule_entries where id = 'f3000000-0000-0000-0000-000000000009'),
  'a0000000-0000-0000-0000-000000000002'::uuid, 'schedule_entries.created_by is forced to the caller');
select is((select sent_to_new from public.schedule_entries where id = 'f3000000-0000-0000-0000-000000000009'), false,
  'direct schedule insert forces sent_to_new false');
select throws_ok($$insert into public.schedule_entries (team_id, code) values ('c0000000-0000-0000-0000-000000000002', '18-93')$$,
  '42501', null, 'lead cannot write schedule entries of a team they do not lead');
select lives_ok($$insert into public.schedule_entries (team_id, code) values ('c0000000-0000-0000-0000-000000000001', '18-94')$$,
  'lead writes schedule entries of own team');

-- promote
create temp table pr (id uuid);
grant all on pr to authenticated;
select lives_ok($$insert into pr select public.promote_new_story('f2000000-0000-0000-0000-000000000001',
  '{"team_id":"c0000000-0000-0000-0000-000000000001","person_id":"b0000000-0000-0000-0000-000000000003",
    "code":"7-18-228","name":"เรื่องใหม่","days":["จันทร์"],"dropped":"ended","chain_id":"ffffffff-0000-0000-0000-000000000009","lc_found":true}'::jsonb)$$,
  'lead promotes a card');
select is((select chain_id from public.stories where id = (select id from pr)),
  (select chain_id from public.new_stories where id = 'f2000000-0000-0000-0000-000000000001'),
  'promoted story shares the card chain');
select is((select dropped from public.stories where id = (select id from pr)), null,
  'promote ignores columns outside the StoryInput set');
select is((select promoted_story_id from public.new_stories where id = 'f2000000-0000-0000-0000-000000000001'),
  (select id from pr), 'card points at the story');
select throws_ok($$select public.promote_new_story('f2000000-0000-0000-0000-000000000001',
  '{"team_id":"c0000000-0000-0000-0000-000000000001","code":"7-18-228","name":"อีก","days":["จันทร์"]}'::jsonb)$$,
  'P0001', 'เรื่องนี้อยู่ในงานประจำแล้ว', 'promoting twice is rejected');
select isnt(public.set_new_story_tick('f2000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000006', true),
  null::timestamptz, 'last missing tick after a partial promote sets done_at');
select is((select promoted_story_id from public.new_stories where id = 'f2000000-0000-0000-0000-000000000001'),
  (select id from pr), 'card keeps promoted_story_id after the last tick');
update public.stories set deleted_at = now() where id = (select id from pr);
create temp table pr2 (id uuid);
grant all on pr2 to authenticated;
select lives_ok($$insert into pr2 select public.promote_new_story('f2000000-0000-0000-0000-000000000001',
  '{"team_id":"c0000000-0000-0000-0000-000000000001","code":"7-18-228","name":"เรื่องใหม่สอง","days":["จันทร์"]}'::jsonb)$$,
  'promote again after the promoted story was soft-deleted');
select is((select chain_id from public.stories where id = (select id from pr2)),
  (select chain_id from public.new_stories where id = 'f2000000-0000-0000-0000-000000000001'),
  'second promote stays in the same chain');
select throws_ok($$select public.promote_new_story('f2000000-0000-0000-0000-000000000004',
  '{"team_id":"c0000000-0000-0000-0000-000000000002","code":"7-18-253","name":"x","days":["จันทร์"]}'::jsonb)$$,
  'P0001', 'เฉพาะหัวหน้าทีม', 'a lead cannot promote into a team they do not lead');
select is((select count(*)::int from public.new_story_tray() where id = 'f2000000-0000-0000-0000-000000000001'), 0,
  'tray hides promoted cards');

-- new story from schedule
create temp table nf (id uuid);
grant all on nf to authenticated;
select lives_ok($$insert into nf select public.new_story_from_schedule('f3000000-0000-0000-0000-000000000003',
  '{"team_id":"c0000000-0000-0000-0000-000000000001","code":"18-63","link":"https://example.com/x"}'::jsonb)$$,
  'lead sends a schedule entry to new stories');
select throws_ok($$select public.new_story_from_schedule('f3000000-0000-0000-0000-000000000003',
  '{"team_id":"c0000000-0000-0000-0000-000000000001","code":"18-63"}'::jsonb)$$,
  'P0001', 'ส่งเข้าเรื่องเปิดใหม่แล้ว', 'sending the same entry twice is rejected');
select is((select sent_to_new from public.schedule_entries where id = 'f3000000-0000-0000-0000-000000000003'), true,
  'schedule entry is marked sent_to_new');
select is((select chain_id from public.new_stories where id = (select id from nf)),
  (select chain_id from public.schedule_entries where id = 'f3000000-0000-0000-0000-000000000003'),
  'new story shares the schedule chain');
select is((select from_schedule_id from public.new_stories where id = (select id from nf)),
  'f3000000-0000-0000-0000-000000000003'::uuid, 'new story links back to the schedule entry');

-- schedule_mark
select lives_ok($$select public.schedule_mark('f3000000-0000-0000-0000-000000000001', 'firstout')$$, 'lead marks firstout');
select is((select first_date from public.schedule_entries where id = 'f3000000-0000-0000-0000-000000000001'),
  (now() at time zone 'Asia/Bangkok')::date, 'firstout sets first_date to the Bangkok date');
select lives_ok($$select public.schedule_mark('f3000000-0000-0000-0000-000000000001', 'opened')$$, 'lead marks opened');
select is((select open_date from public.schedule_entries where id = 'f3000000-0000-0000-0000-000000000001'),
  (now() at time zone 'Asia/Bangkok')::date, 'opened sets open_date to the Bangkok date');
select lives_ok($$select public.schedule_mark('f3000000-0000-0000-0000-000000000004', 'opened')$$, 'mark opened on a dated entry');
select is((select open_date from public.schedule_entries where id = 'f3000000-0000-0000-0000-000000000004'),
  '2026-01-01'::date, 'opened keeps an existing open_date');
select throws_ok($$select public.schedule_mark('f3000000-0000-0000-0000-000000000005', 'opened')$$,
  'P0001', 'ไม่พบเรื่องนี้', 'marking a deleted entry is rejected');

-- next_serials
select is((select max_serial from public.next_serials() where series = '18'), 270,
  'series 18 max serial counts every row');
select is((select max_serial from public.next_serials() where series = '11'), 209,
  'a soft-deleted new story still counts toward the serial');
select is((select reserved from public.next_serials() where series = '18'), array[28, 29, 63, 92, 94],
  'reserved lists live non-opened schedule serials (not opened 62/64, not deleted 65), sorted');

-- code_conflicts
select is((select count(*)::int from public.code_conflicts('7-18-228',
  (select chain_id from public.new_stories where id = 'f2000000-0000-0000-0000-000000000001'))), 0,
  'code_conflicts excludes the given chain');
select is((select count(*)::int from public.code_conflicts('7-18-228')), 3, 'code_conflicts finds the card and both stories (deleted included)');
select is((select team_name from public.code_conflicts('18-92')), null, 'schedule row without a team has a null team_name');
select is((select kind from public.code_conflicts('18-92')), 'schedule', 'kind schedule');
select is((select team_name from public.code_conflicts('7-18-240')), 'ทีม1', 'team_name comes from teams');
select is((select kind from public.code_conflicts('7-18-240')), 'new', 'kind new (soft-deleted rows included)');
select is((select kind from public.code_conflicts('7-18-228') order by kind desc limit 1), 'story', 'kind story');

-- team_notes as lead
select lives_ok($$update public.team_notes set text = 'หัวหน้าแก้' where team_id = 'c0000000-0000-0000-0000-000000000001'$$,
  'lead updates own team note');
select throws_ok($$insert into public.team_notes (team_id, text) values ('c0000000-0000-0000-0000-000000000002', 'x')$$,
  '42501', null, 'lead cannot write another team''s note');

select act_as('lead2@test.local');
insert into public.team_notes (team_id, text, updated_by)
values ('c0000000-0000-0000-0000-000000000002', 'โน้ตสอง', 'a0000000-0000-0000-0000-000000000002');
select is((select updated_by from public.team_notes where team_id = 'c0000000-0000-0000-0000-000000000002'),
  'a0000000-0000-0000-0000-000000000004'::uuid, 'team_notes.updated_by is forced to the caller on insert');

-- ── admin ───────────────────────────────────────────────────────────────────
select act_as('admin@test.local');
select lives_ok($$update public.new_stories set done_at = now() where id = 'f2000000-0000-0000-0000-000000000007'$$,
  'admin may update guarded columns directly');
select throws_ok($$update public.new_stories set chain_id = gen_random_uuid() where id = 'f2000000-0000-0000-0000-000000000007'$$,
  'P0001', 'แก้สายรหัสไม่ได้', 'even admin cannot change chain_id');

-- split_rotation (internal; called as the owner). Rotation order, departed members dropped, newcomers appended.
reset role;
select is(public.split_rotation('c0000000-0000-0000-0000-000000000001'),
  array['b0000000-0000-0000-0000-000000000002','b0000000-0000-0000-0000-000000000003','b0000000-0000-0000-0000-000000000006']::uuid[],
  'split_rotation follows split_rotate');
update public.teams set split_rotate = array['b0000000-0000-0000-0000-000000000006'::uuid,
  'b0000000-0000-0000-0000-000000000005'], split_last = 'b0000000-0000-0000-0000-000000000002'
  where id = 'c0000000-0000-0000-0000-000000000001';
select is(public.split_rotation('c0000000-0000-0000-0000-000000000001'),
  array['b0000000-0000-0000-0000-000000000006','b0000000-0000-0000-0000-000000000003']::uuid[],
  'split_rotation drops non-members and the fixed last, appends other members');

-- no hard delete for anyone on the client path (soft delete only)
select act_as('lead1@test.local');
select throws_ok($$delete from public.new_stories where id = 'f2000000-0000-0000-0000-000000000001'$$,
  '42501', null, 'a lead cannot hard-delete a new story');
select throws_ok($$delete from public.schedule_entries where id = 'f3000000-0000-0000-0000-000000000003'$$,
  '42501', null, 'a lead cannot hard-delete a schedule entry');

select * from finish();
rollback;
