begin;
create extension if not exists pgtap with schema extensions;
select plan(149);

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

-- ── Fixtures made as postgres (guards are skipped without a JWT) ────────────
-- Backup account (no team), second ทีม1 member, fixed-id backlog rows.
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
insert into public.backlog_episodes (id, story_id, ep) values
  ('e0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000011', 'T2ep'),
  ('e0000000-0000-0000-0000-000000000002', 'd0000000-0000-0000-0000-000000000002', '5');

-- ── Time helper ─────────────────────────────────────────────────────────────
select ok((select weekday = any(array['จันทร์','อังคาร','พุธ','พฤหัสบดี','ศุกร์','เสาร์','อาทิตย์'])
  from public.work_day_now()), 'work_day_now returns a Thai weekday');
select is((select row(ymd, week_start, weekday)::text from public.work_day_at('2026-12-14 11:59:59+00')),
  row('2026-12-13'::date, '2026-12-07'::date, 'อาทิตย์')::text, 'Mon 18:59 Bangkok is still Sunday of the old week');
select is((select row(ymd, week_start, weekday)::text from public.work_day_at('2026-12-14 12:00:00+00')),
  row('2026-12-14'::date, '2026-12-14'::date, 'จันทร์')::text, 'Mon 19:00 Bangkok flips to Monday of the new week');

-- ── updated_at touch ignores no-op updates ──────────────────────────────────
create temp table t0 as
  select (select count(*) from public.audit_log where story_id = 'd0000000-0000-0000-0000-000000000001') as audits,
         (select updated_at from public.stories where id = 'd0000000-0000-0000-0000-000000000001') as upd;
update public.stories set name = name where id = 'd0000000-0000-0000-0000-000000000001';
select is((select count(*) from public.audit_log where story_id = 'd0000000-0000-0000-0000-000000000001'),
  (select audits from t0), 'no-op update writes no audit row');
select is((select updated_at from public.stories where id = 'd0000000-0000-0000-0000-000000000001'),
  (select upd from t0), 'no-op update does not bump updated_at');
update public.stories set orig_name = 'Test Story One!' where id = 'd0000000-0000-0000-0000-000000000001';
select ok((select updated_at > (select upd from t0) from public.stories where id = 'd0000000-0000-0000-0000-000000000001'),
  'real update bumps updated_at');
select is((select count(*) from public.audit_log where story_id = 'd0000000-0000-0000-0000-000000000001'),
  (select audits + 1 from t0), 'real update writes one audit row');

-- ── Security definer hygiene for the new functions ──────────────────────────
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prosecdef
    and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')),
  0, 'every security definer function pins search_path');
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = any(array['set_story_status','add_backlog','finish_backlog',
    'unfinish_backlog','remove_backlog','clear_backlog','missed_to_backlog','set_story_links','set_last_ep',
    'lc_check','lc_undo','season_check','archive_day_links','move_person_team','can_work_on','assert_can_work',
    'guard_stories'])
    and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('public', p.oid, 'execute'))),
  0, 'new RPCs and helpers are not executable by anon/public');

-- ── member1 (ทีม1 member) : reads ───────────────────────────────────────────
select act_as('member1@test.local');

select is((select count(*)::int from public.stories where team_id = 'c0000000-0000-0000-0000-000000000001'),
  8, 'member1 sees ทีม1 stories');
select is((select count(*)::int from public.stories where team_id = 'c0000000-0000-0000-0000-000000000002'),
  0, 'member1 sees no ทีม2 stories');
select is((select count(*)::int from public.backlog_episodes where id = 'e0000000-0000-0000-0000-000000000001'),
  0, 'member1 cannot read ทีม2 backlog');

-- member1 : direct writes are blocked
with u as (update public.stories set name = 'x' where id = 'd0000000-0000-0000-0000-000000000001' returning 1)
select is(count(*)::int, 0, 'member1 direct story update affects 0 rows') from u;
with d as (delete from public.stories where id = 'd0000000-0000-0000-0000-000000000001' returning 1)
select is(count(*)::int, 0, 'member1 direct story delete affects 0 rows') from d;
select throws_ok($$insert into public.stories (team_id, name) values ('c0000000-0000-0000-0000-000000000001', 'x')$$,
  '42501', null, 'member1 cannot insert a story');
select throws_ok($$insert into public.story_status (story_id, week_start, day, status)
  values ('d0000000-0000-0000-0000-000000000001', '2026-12-14', 'จันทร์', 'done')$$,
  '42501', null, 'member1 cannot write story_status directly');
select throws_ok($$insert into public.backlog_episodes (story_id, ep)
  values ('d0000000-0000-0000-0000-000000000001', '99')$$,
  '42501', null, 'member1 cannot write backlog directly');
select throws_ok($$insert into public.day_links_archive (links) values ('[]')$$,
  '42501', null, 'member1 cannot insert into the archive directly');

-- member1 : status RPC
select lives_ok($$select public.set_story_status('d0000000-0000-0000-0000-000000000001', 'จันทร์', 'done')$$,
  'member1 sets a status');
select is((select count(*)::int from public.story_status
  where story_id = 'd0000000-0000-0000-0000-000000000001' and day = 'จันทร์' and status = 'done'
    and week_start = (select week_start from public.work_day_now())),
  1, 'status row uses the current week_start');
select lives_ok($$select public.set_story_status('d0000000-0000-0000-0000-000000000001', 'จันทร์', 'delayed')$$,
  'member1 changes the status (upsert)');
select is((select status from public.story_status where story_id = 'd0000000-0000-0000-0000-000000000001'),
  'delayed', 'upsert replaced the status');
select lives_ok($$select public.set_story_status('d0000000-0000-0000-0000-000000000001', 'จันทร์', 'pending')$$,
  'member1 resets to pending');
select is((select count(*)::int from public.story_status where story_id = 'd0000000-0000-0000-0000-000000000001'),
  0, 'pending deletes the row');
select throws_ok($$select public.set_story_status('d0000000-0000-0000-0000-000000000011', 'อังคาร', 'done')$$,
  'P0001', 'ไม่มีสิทธิ์ในทีมนี้', 'member1 cannot set status on a ทีม2 story');
select throws_ok($$select public.set_story_status('d0000000-0000-0000-0000-000000000001', 'อังคาร', 'done')$$,
  'P0001', 'วันนี้ไม่ได้อยู่ในรอบของเรื่องนี้', 'weekday not in days is rejected');
select lives_ok($$select public.set_story_status('d0000000-0000-0000-0000-000000000001', 'อังคาร', 'pending')$$,
  'pending skips the key-in-days check (R1)');
select throws_ok($$select public.set_story_status('d0000000-0000-0000-0000-000000000001', 'จันทร์', 'bogus')$$,
  'P0001', null, 'unknown status is rejected');
select throws_ok($$select public.set_story_status(gen_random_uuid(), 'จันทร์', 'done')$$,
  'P0001', 'ไม่พบเรื่องนี้', 'unknown story');

-- by-date key (d..03 has month_dates {8,18,28})
select lives_ok($$select public.set_story_status('d0000000-0000-0000-0000-000000000003',
  (select max(d)::date::text from generate_series((select ymd - 40 from public.work_day_now()),
     (select ymd from public.work_day_now()), interval '1 day') d
   where extract(day from d) in (8, 18, 28)), 'done')$$, 'by-date occurrence status');
select is((select count(*)::int from public.story_status s
  where s.story_id = 'd0000000-0000-0000-0000-000000000003'
    and s.week_start = s.day::date - (extract(isodow from s.day::date)::int - 1)), 1,
  'by-date row keyed by date with week_start computed from that date');
select throws_ok($$select public.set_story_status('d0000000-0000-0000-0000-000000000003',
  (select d::date::text from generate_series((select ymd - 40 from public.work_day_now()),
     (select ymd from public.work_day_now()), interval '1 day') d
   where extract(day from d) = 9 limit 1), 'done')$$,
  'P0001', 'วันนี้ไม่ได้อยู่ในรอบของเรื่องนี้', 'date whose day-of-month is not in month_dates');
select throws_ok($$select public.set_story_status('d0000000-0000-0000-0000-000000000003',
  (select d::date::text from generate_series((select ymd + 1 from public.work_day_now()),
     (select ymd + 40 from public.work_day_now()), interval '1 day') d
   where extract(day from d) in (8, 18, 28) limit 1), 'done')$$,
  'P0001', 'วันนี้ไม่ได้อยู่ในรอบของเรื่องนี้', 'future occurrence rejected');
select throws_ok($$select public.set_story_status('d0000000-0000-0000-0000-000000000003',
  (select d::date::text from generate_series((select ymd - 140 from public.work_day_now()),
     (select ymd - 101 from public.work_day_now()), interval '1 day') d
   where extract(day from d) in (8, 18, 28) limit 1), 'done')$$,
  'P0001', 'วันนี้ไม่ได้อยู่ในรอบของเรื่องนี้', 'occurrence older than 100 days rejected');
select throws_ok($$select public.set_story_status('d0000000-0000-0000-0000-000000000001', '2026-12-08', 'done')$$,
  'P0001', 'วันนี้ไม่ได้อยู่ในรอบของเรื่องนี้', 'date key on a non by-date story rejected');

-- member1 : backlog RPCs on d..01 (live eps 10 and 11, last_ep 12)
select lives_ok($$select public.set_last_ep('d0000000-0000-0000-0000-000000000001', '11')$$, 'set_last_ep');
select is((select last_ep from public.stories where id = 'd0000000-0000-0000-0000-000000000001'), '11', 'last_ep set');
select is(public.add_backlog('d0000000-0000-0000-0000-000000000001', '{12,12.0,พิเศษ}'), 2,
  'add_backlog returns the count actually added');
select is(public.add_backlog('d0000000-0000-0000-0000-000000000001', '{12,12.0,พิเศษ,11}'), 0,
  'add_backlog again adds nothing');
select throws_ok($$select public.add_backlog('d0000000-0000-0000-0000-000000000001', array[repeat('x', 31)])$$,
  '23514', null, 'ep longer than 30 chars rejected by the check');
select lives_ok($$select public.finish_backlog((select id from public.backlog_episodes
  where story_id = 'd0000000-0000-0000-0000-000000000001' and ep = '12'))$$, 'finish_backlog');
select lives_ok($$select public.finish_backlog((select id from public.backlog_episodes
  where story_id = 'd0000000-0000-0000-0000-000000000001' and ep = '12'))$$, 'finish_backlog twice is a no-op');
select is((select last_ep from public.stories where id = 'd0000000-0000-0000-0000-000000000001'), '12',
  'finishing 12 bumps last_ep from 11');
select lives_ok($$select public.finish_backlog((select id from public.backlog_episodes
  where story_id = 'd0000000-0000-0000-0000-000000000001' and ep = 'พิเศษ'))$$, 'finish a text ep');
select is((select last_ep from public.stories where id = 'd0000000-0000-0000-0000-000000000001'), '12',
  'finishing a text ep leaves last_ep');
select lives_ok($$select public.finish_backlog((select id from public.backlog_episodes
  where story_id = 'd0000000-0000-0000-0000-000000000001' and ep = '10'))$$, 'finish an older ep');
select is((select last_ep from public.stories where id = 'd0000000-0000-0000-0000-000000000001'), '12',
  'finishing an older ep does not lower last_ep');
select lives_ok($$select public.remove_backlog((select id from public.backlog_episodes
  where story_id = 'd0000000-0000-0000-0000-000000000001' and ep = '11'))$$, 'remove_backlog');
select isnt((select deleted_at from public.backlog_episodes
  where story_id = 'd0000000-0000-0000-0000-000000000001' and ep = '11'), null, 'remove_backlog sets deleted_at');
select lives_ok($$select public.unfinish_backlog((select id from public.backlog_episodes
  where story_id = 'd0000000-0000-0000-0000-000000000001' and ep = '10'))$$, 'finisher can unfinish');
select is((select done_at from public.backlog_episodes
  where story_id = 'd0000000-0000-0000-0000-000000000001' and ep = '10'), null, 'unfinish clears done_at');
select is(public.add_backlog('d0000000-0000-0000-0000-000000000001', '{10}'), 0, 'live duplicate key still guarded');

select act_as('member1b@test.local');
select throws_ok($$select public.unfinish_backlog((select id from public.backlog_episodes
  where story_id = 'd0000000-0000-0000-0000-000000000001' and ep = '12'))$$,
  'P0001', 'ไม่มีสิทธิ์ในทีมนี้', 'another member cannot unfinish');
select throws_ok($$select public.finish_backlog('e0000000-0000-0000-0000-000000000001')$$,
  'P0001', 'ไม่มีสิทธิ์ในทีมนี้', 'member of ทีม1 cannot finish a ทีม2 ep');

select act_as('lead1@test.local');
select lives_ok($$select public.unfinish_backlog((select id from public.backlog_episodes
  where story_id = 'd0000000-0000-0000-0000-000000000001' and ep = '12'))$$, 'lead can unfinish');
select is((select done_at from public.backlog_episodes
  where story_id = 'd0000000-0000-0000-0000-000000000001' and ep = '12'), null, 'lead unfinish clears done_at');

select act_as('member1@test.local');
select is(public.add_backlog('d0000000-0000-0000-0000-000000000001', '{20}'), 1, 'add ep 20');
select lives_ok($$select public.clear_backlog('d0000000-0000-0000-0000-000000000001')$$, 'clear_backlog');
select is((select count(*)::int from public.backlog_episodes
  where story_id = 'd0000000-0000-0000-0000-000000000001' and done_at is null and deleted_at is null),
  0, 'clear_backlog finished every live ep');
select is((select last_ep from public.stories where id = 'd0000000-0000-0000-0000-000000000001'), '20',
  'clear_backlog bumps last_ep to the max');

-- missed_to_backlog is atomic
select lives_ok($$select public.missed_to_backlog('d0000000-0000-0000-0000-000000000001', 'จันทร์', '{30}')$$,
  'missed_to_backlog');
select is((select count(*)::int from public.backlog_episodes
  where story_id = 'd0000000-0000-0000-0000-000000000001' and ep = '30' and done_at is null), 1, 'missed ep added');
select is((select status from public.story_status where story_id = 'd0000000-0000-0000-0000-000000000001'),
  'delayed', 'missed row marked delayed');
select throws_ok($$select public.missed_to_backlog('d0000000-0000-0000-0000-000000000001', 'อังคาร', '{31}')$$,
  'P0001', 'วันนี้ไม่ได้อยู่ในรอบของเรื่องนี้', 'missed with a bad key fails');
select is((select count(*)::int from public.backlog_episodes
  where story_id = 'd0000000-0000-0000-0000-000000000001' and ep = '31'), 0, 'failed missed adds no ep (atomic)');

-- links, last_ep, season check
select lives_ok($$select public.set_story_links('d0000000-0000-0000-0000-000000000001', 'https://example.com/new', null)$$,
  'set_story_links');
select is((select link || '|' || gdrive from public.stories where id = 'd0000000-0000-0000-0000-000000000001'),
  'https://example.com/new|https://example.com/d1', 'null leaves gdrive unchanged');
select lives_ok($$select public.set_last_ep('d0000000-0000-0000-0000-000000000001', '  ')$$, 'blank last_ep');
select is((select last_ep from public.stories where id = 'd0000000-0000-0000-0000-000000000001'), null, 'blank clears last_ep');
select lives_ok($$select public.season_check('d0000000-0000-0000-0000-000000000002')$$, 'season_check');
select is((select season_checked_by from public.stories where id = 'd0000000-0000-0000-0000-000000000002'),
  'b0000000-0000-0000-0000-000000000003'::uuid, 'season_checked_by is my person');

-- LC check / undo (d..02: not dropped)
select is(public.lc_check('d0000000-0000-0000-0000-000000000002', true),
  '{"lc_checked_at":null,"lc_checked_by":null,"lc_found":false,"dropped":null}'::jsonb,
  'lc_check returns the previous values');
select is((select dropped || '|' || lc_found::text || '|' || lc_checked_by::text
  from public.stories where id = 'd0000000-0000-0000-0000-000000000002'),
  'lc|true|b0000000-0000-0000-0000-000000000003', 'found sets dropped=lc and the checker');

select act_as('member1b@test.local');
select throws_ok($$select public.lc_undo('d0000000-0000-0000-0000-000000000002',
  '{"lc_checked_at":null,"lc_checked_by":null,"lc_found":false,"dropped":null}')$$,
  'P0001', 'ไม่มีสิทธิ์ในทีมนี้', 'another member cannot undo the LC check');

select act_as('member1@test.local');
select lives_ok($$select public.lc_undo('d0000000-0000-0000-0000-000000000002',
  '{"lc_checked_at":null,"lc_checked_by":null,"lc_found":false,"dropped":null}')$$, 'checker undoes LC');
select is((select coalesce(dropped, 'none') || '|' || lc_found::text || '|' || coalesce(lc_checked_at::text, 'none')
  from public.stories where id = 'd0000000-0000-0000-0000-000000000002'), 'none|false|none', 'lc_undo restored the fields');
select lives_ok($$select public.lc_check('d0000000-0000-0000-0000-000000000002', false)$$, 'not found check');
select lives_ok($$select public.lc_undo('d0000000-0000-0000-0000-000000000002',
  '{"lc_checked_at":null,"lc_checked_by":null,"lc_found":false,"dropped":"ended"}')$$,
  'undo with a forged snapshot succeeds but restores the stored one');
select is((select coalesce(dropped, 'none') from public.stories where id = 'd0000000-0000-0000-0000-000000000002'),
  'none', 'forged dropped value ignored');
select lives_ok($$select public.lc_check('d0000000-0000-0000-0000-000000000002', true)$$, 'found again');
select act_as('lead1@test.local');
select lives_ok($$select public.lc_undo('d0000000-0000-0000-0000-000000000002',
  '{"lc_checked_at":null,"lc_checked_by":null,"lc_found":false,"dropped":null}')$$, 'lead can undo any LC check');

-- lc_undo ignores a forged client snapshot (member1)
select act_as('member1@test.local');
select lives_ok($$select public.lc_check('d0000000-0000-0000-0000-000000000002', true)$$, 'forge setup: lc_check');
select lives_ok($$select public.lc_undo('d0000000-0000-0000-0000-000000000002',
  '{"lc_checked_at":"2099-01-01T00:00:00Z","lc_checked_by":"b0000000-0000-0000-0000-000000000002","lc_found":true,"dropped":"finished"}')$$,
  'forged undo does not raise');
select is((select coalesce(dropped, 'none') || '|' || coalesce(lc_checked_at::text, 'none') || '|' || coalesce(lc_checked_by::text, 'none')
  from public.stories where id = 'd0000000-0000-0000-0000-000000000002'), 'none|none|none',
  'forged dropped/checked_at/checked_by ignored; real snapshot restored');
select lives_ok($$select public.lc_undo('d0000000-0000-0000-0000-000000000002', '{}')$$, 'second undo is a no-op');
-- a lead's drop survives a member lc_check + undo
select act_as('lead1@test.local');
select lives_ok($$update public.stories set dropped = 'ended' where id = 'd0000000-0000-0000-0000-000000000004'$$,
  'lead drops a story as ended');
select act_as('member1@test.local');
select lives_ok($$select public.lc_check('d0000000-0000-0000-0000-000000000004', true)$$, 'member lc_check on dropped story');
select is((select dropped from public.stories where id = 'd0000000-0000-0000-0000-000000000004'), 'lc', 'lc_check sets lc');
select lives_ok($$select public.lc_undo('d0000000-0000-0000-0000-000000000004', '{"dropped":null}')$$, 'member undo');
select is((select dropped from public.stories where id = 'd0000000-0000-0000-0000-000000000004'), 'ended',
  'undo restores the lead drop from the stored snapshot');
select act_as('lead1@test.local');

-- ── lead1 : story writes and guards ─────────────────────────────────────────
with u as (update public.stories set name = 'หัวหน้าแก้' where id = 'd0000000-0000-0000-0000-000000000001' returning 1)
select is(count(*)::int, 1, 'lead1 updates own team story') from u;
select throws_ok($$update public.stories set person_id = 'b0000000-0000-0000-0000-000000000004'
  where id = 'd0000000-0000-0000-0000-000000000001'$$,
  'P0001', 'คนนี้ไม่ได้อยู่ในทีมนี้', 'person must be a member of the story team');
select throws_ok($$update public.stories set team_id = 'c0000000-0000-0000-0000-000000000002', person_id = null
  where id = 'd0000000-0000-0000-0000-000000000001'$$,
  '42501', null, 'lead cannot move a story to a team they do not lead');
select is((select count(*)::int from public.stories where team_id = 'c0000000-0000-0000-0000-000000000002'),
  3, 'lead1 can read ทีม2 stories');
select lives_ok($$insert into public.story_status (story_id, week_start, day, status)
  values ('d0000000-0000-0000-0000-000000000002', '2026-12-14', 'จันทร์', 'done')$$,
  'lead writes story_status directly');
select lives_ok($$update public.stories set days = '{ตามวันที่}', month_dates = '{5}'
  where id = 'd0000000-0000-0000-0000-000000000004'$$, 'switch to by-date');
select isnt((select month_dates_since from public.stories where id = 'd0000000-0000-0000-0000-000000000004'),
  null, 'by-date sets month_dates_since');
select lives_ok($$update public.stories set days = '{จันทร์}' where id = 'd0000000-0000-0000-0000-000000000004'$$,
  'leave by-date');
select is((select cardinality(month_dates)::text || coalesce(month_dates_since::text, 'null')
  from public.stories where id = 'd0000000-0000-0000-0000-000000000004'), '0null',
  'leaving by-date clears month_dates and month_dates_since');
select lives_ok($$update public.stories set person_id = 'b0000000-0000-0000-0000-000000000002'
  where id = 'd0000000-0000-0000-0000-000000000006'$$, 'reassign to the old backlog owner');
select is((select owner_person_id from public.backlog_episodes
  where story_id = 'd0000000-0000-0000-0000-000000000006' and ep = '29'), null,
  'owner rows equal to the new person become null');

-- ── lead2 : read-only on ทีม1 ───────────────────────────────────────────────
select act_as('lead2@test.local');
select ok((select count(*) from public.stories where team_id = 'c0000000-0000-0000-0000-000000000001') > 0,
  'lead2 reads ทีม1 stories');
with u as (update public.stories set name = 'x' where id = 'd0000000-0000-0000-0000-000000000001' returning 1)
select is(count(*)::int, 0, 'lead2 cannot update a ทีม1 story') from u;
select throws_ok($$insert into public.story_status (story_id, week_start, day, status)
  values ('d0000000-0000-0000-0000-000000000001', '2026-12-14', 'จันทร์', 'done')$$,
  '42501', null, 'lead2 cannot write ทีม1 story_status');
select throws_ok($$select public.set_story_status('d0000000-0000-0000-0000-000000000001', 'จันทร์', 'done')$$,
  'P0001', 'ไม่มีสิทธิ์ในทีมนี้', 'lead2 cannot use member RPCs on ทีม1');

-- ── backup : reads everything, writes nothing ───────────────────────────────
select act_as('backup@test.local');
select is((select count(*)::int from public.stories), 11, 'backup reads stories of both teams');
select throws_ok($$insert into public.day_links (day, url, sort) values ('จันทร์', 'https://example.com/b', 9)$$,
  '42501', null, 'backup cannot insert day_links');
select throws_ok($$insert into public.stories (team_id, name) values ('c0000000-0000-0000-0000-000000000001', 'x')$$,
  '42501', null, 'backup cannot insert stories');
select throws_ok($$select public.set_story_status('d0000000-0000-0000-0000-000000000002', 'จันทร์', 'done')$$,
  'P0001', 'ไม่มีสิทธิ์ในทีมนี้', 'backup: set_story_status');
select throws_ok($$select public.add_backlog('d0000000-0000-0000-0000-000000000002', '{1}')$$,
  'P0001', 'ไม่มีสิทธิ์ในทีมนี้', 'backup: add_backlog');
select throws_ok($$select public.finish_backlog('e0000000-0000-0000-0000-000000000002')$$,
  'P0001', 'ไม่มีสิทธิ์ในทีมนี้', 'backup: finish_backlog');
select throws_ok($$select public.unfinish_backlog('e0000000-0000-0000-0000-000000000002')$$,
  'P0001', 'ไม่มีสิทธิ์ในทีมนี้', 'backup: unfinish_backlog');
select throws_ok($$select public.remove_backlog('e0000000-0000-0000-0000-000000000002')$$,
  'P0001', 'ไม่มีสิทธิ์ในทีมนี้', 'backup: remove_backlog');
select throws_ok($$select public.clear_backlog('d0000000-0000-0000-0000-000000000002')$$,
  'P0001', 'ไม่มีสิทธิ์ในทีมนี้', 'backup: clear_backlog');
select throws_ok($$select public.missed_to_backlog('d0000000-0000-0000-0000-000000000002', 'จันทร์', '{1}')$$,
  'P0001', 'ไม่มีสิทธิ์ในทีมนี้', 'backup: missed_to_backlog');
select throws_ok($$select public.set_story_links('d0000000-0000-0000-0000-000000000002', 'x', 'y')$$,
  'P0001', 'ไม่มีสิทธิ์ในทีมนี้', 'backup: set_story_links');
select throws_ok($$select public.set_last_ep('d0000000-0000-0000-0000-000000000002', '3')$$,
  'P0001', 'ไม่มีสิทธิ์ในทีมนี้', 'backup: set_last_ep');
select throws_ok($$select public.lc_check('d0000000-0000-0000-0000-000000000002', true)$$,
  'P0001', 'ไม่มีสิทธิ์ในทีมนี้', 'backup: lc_check');
select throws_ok($$select public.lc_undo('d0000000-0000-0000-0000-000000000002', '{}')$$,
  'P0001', 'ไม่มีสิทธิ์ในทีมนี้', 'backup: lc_undo');
select throws_ok($$select public.season_check('d0000000-0000-0000-0000-000000000002')$$,
  'P0001', 'ไม่มีสิทธิ์ในทีมนี้', 'backup: season_check');
select throws_ok($$select public.archive_day_links('x')$$,
  'P0001', 'ไม่มีสิทธิ์ในทีมนี้', 'backup: archive_day_links');
select throws_ok($$select public.move_person_team('b0000000-0000-0000-0000-000000000003',
  'c0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000002')$$,
  'P0001', 'เฉพาะหัวหน้าทีม', 'backup: move_person_team');

-- ── day links (shared by every team) ────────────────────────────────────────
select act_as('member1@test.local');
select lives_ok($$insert into public.day_links (day, url, label, sort) values ('ศุกร์', 'https://example.com/fri', 'ศุกร์ ก', 1)$$,
  'member1 inserts a day link');
select lives_ok($$update public.day_links set day = 'เสาร์' where url = 'https://example.com/fri'$$,
  'member1 moves a day link to another day');
select is((select count(*)::int from public.day_links where day = 'เสาร์'), 1, 'link moved');
select lives_ok($$select public.archive_day_links('สมาชิกหนึ่ง')$$, 'archive_day_links');
select is((select count(*)::int from public.day_links), 0, 'archive empties day_links');
select is((select count(*)::int from public.day_links_archive), 1, 'one archive row');
select is((select jsonb_array_length(links)::text || '|' || (links -> 0 ->> 'day') || '|' || (links -> 4 ->> 'day')
  from public.day_links_archive), '5|จันทร์|เสาร์', 'snapshot ordered by day then sort');
do $$
begin
  for i in 1..53 loop
    insert into public.day_links (day, url, sort) values ('จันทร์', 'https://example.com/x' || i, i);
    perform public.archive_day_links('t');
  end loop;
end $$;
select is((select count(*)::int from public.day_links_archive), 52, 'archive keeps the newest 52');
select is((select count(*)::int from public.day_links_archive where jsonb_array_length(links) = 5), 0,
  'oldest archive was trimmed');

-- unlinked account (no person, not admin): cannot write day links or archive
reset role;
insert into auth.users (id, instance_id, aud, role, email)
values ('a0000000-0000-0000-0000-000000000007', '00000000-0000-0000-0000-000000000000',
        'authenticated', 'authenticated', 'unlinked@test.local');
select act_as('unlinked@test.local');
select throws_ok($$insert into public.day_links (day, url, sort) values ('จันทร์', 'https://example.com/u', 1)$$,
  '42501', null, 'unlinked account cannot insert day_links');
select throws_ok($$select public.archive_day_links('x')$$,
  'P0001', 'ไม่มีสิทธิ์ในทีมนี้', 'unlinked account: archive_day_links');

-- saved_by_name is derived server-side, p_by is ignored
select act_as('member1@test.local');
select lives_ok($$insert into public.day_links (day, url, sort) values ('จันทร์', 'https://example.com/n', 1)$$,
  'member1 adds a link before archiving');
select lives_ok($$select public.archive_day_links('a@evil.example')$$, 'archive with a forged name');
select is((select saved_by_name from public.day_links_archive order by saved_at desc limit 1),
  (select name from public.people where id = public.my_person_id()), 'saved_by_name = people.name, not p_by');
-- admin without a person falls back to profile display_name / แอดมิน
reset role;
update public.profiles set display_name = null where user_id = (select id from auth.users where email = 'admin@test.local');
select act_as('admin@test.local');
insert into public.day_links (day, url, sort) values ('จันทร์', 'https://example.com/adm', 1);
select public.archive_day_links('admin@test.local');
select ok((select saved_by_name from public.day_links_archive order by saved_at desc limit 1) not like '%@%',
  'saved_by_name never an email');

-- ── move_person_team ────────────────────────────────────────────────────────
select act_as('lead1@test.local');
select throws_ok($$select public.move_person_team('b0000000-0000-0000-0000-000000000003',
  'c0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000002')$$,
  'P0001', 'เฉพาะหัวหน้าทีม', 'lead of only one team cannot move a person');
select act_as('member1@test.local');
select throws_ok($$select public.move_person_team('b0000000-0000-0000-0000-000000000003',
  'c0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000002')$$,
  'P0001', 'เฉพาะหัวหน้าทีม', 'member cannot move a person');
-- a lead of both teams (set up as postgres)
reset role;
insert into public.team_members (team_id, person_id, role)
values ('c0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000002', 'lead');
select act_as('lead1@test.local');
select lives_ok($$select public.move_person_team('b0000000-0000-0000-0000-000000000006',
  'c0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000002')$$, 'dual lead moves a member');
select is((select team_id::text || '|' || role from public.team_members
  where person_id = 'b0000000-0000-0000-0000-000000000006'),
  'c0000000-0000-0000-0000-000000000002|member', 'member moved');
select throws_ok($$select public.move_person_team('b0000000-0000-0000-0000-000000000004',
  'c0000000-0000-0000-0000-000000000002', 'c0000000-0000-0000-0000-000000000001')$$,
  'P0001', 'เฉพาะหัวหน้าทีม', 'dual lead cannot move a co-lead');
select act_as('admin@test.local');
select throws_ok($$select public.move_person_team('b0000000-0000-0000-0000-000000000003',
  'c0000000-0000-0000-0000-000000000002', 'c0000000-0000-0000-0000-000000000001')$$,
  'P0001', 'คนนี้ไม่ได้อยู่ในทีมนี้', 'person must be in the from team');
select lives_ok($$select public.move_person_team('b0000000-0000-0000-0000-000000000003',
  'c0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000002')$$, 'admin moves a person');
select is((select team_id::text || '|' || role from public.team_members
  where person_id = 'b0000000-0000-0000-0000-000000000003'),
  'c0000000-0000-0000-0000-000000000002|member', 'membership moved with role member');
select is((select count(*)::int from public.stories
  where person_id = 'b0000000-0000-0000-0000-000000000003' and deleted_at is null
    and team_id = 'c0000000-0000-0000-0000-000000000001'), 0, 'no stories left in ทีม1');
select ok((select count(*) from public.stories
  where person_id = 'b0000000-0000-0000-0000-000000000003' and team_id = 'c0000000-0000-0000-0000-000000000002') > 0,
  'stories followed to ทีม2');
select ok((select count(*) from public.backlog_episodes where story_id = 'd0000000-0000-0000-0000-000000000001') > 0,
  'backlog follows its story');
select lives_ok($$select public.set_story_status('d0000000-0000-0000-0000-000000000011', 'อังคาร', 'done')$$,
  'admin may use member RPCs on any team');

select * from finish();
rollback;
