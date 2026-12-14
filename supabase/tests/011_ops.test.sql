begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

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

-- ── Fixtures (as postgres) ──────────────────────────────────────────────────
insert into auth.users (id, instance_id, aud, role, email)
values ('a0000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000000',
        'authenticated', 'authenticated', 'backup@test.local');
update public.profiles set is_backup = true where user_id = 'a0000000-0000-0000-0000-000000000005';

insert into public.app_state (key, value) values ('probe', '{"x":1}');

-- old story (31 days) with every kind of child
insert into public.stories (id, team_id, person_id, code, name, deleted_at) values
  ('f7000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000003',
   '70-1', 'เรื่องเก่า', now() - interval '31 days'),
  ('f7000000-0000-0000-0000-000000000002', 'c0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000003',
   '70-2', 'เรื่องใหม่กว่า', now() - interval '29 days');
insert into public.story_status (story_id, week_start, day, status)
  values ('f7000000-0000-0000-0000-000000000001', '2026-12-14', 'จันทร์', 'done');
insert into public.backlog_episodes (id, story_id, ep) values
  ('f7000000-0000-0000-0000-0000000000b1', 'f7000000-0000-0000-0000-000000000001', '5');
insert into public.coin_usage (id, team_id, platform, coins, story_id, backlog_ep_id) values
  ('f7000000-0000-0000-0000-0000000000c1', 'c0000000-0000-0000-0000-000000000001', 'ridi', 300,
   'f7000000-0000-0000-0000-000000000001', 'f7000000-0000-0000-0000-0000000000b1');
insert into public.income (id, team_id, story_id, month, amount) values
  ('f7000000-0000-0000-0000-0000000000d1', 'c0000000-0000-0000-0000-000000000001',
   'f7000000-0000-0000-0000-000000000001', '2026-11', 100);
insert into public.new_stories (id, team_id, code, promoted_story_id) values
  ('f7000000-0000-0000-0000-0000000000e1', 'c0000000-0000-0000-0000-000000000001', '7-70-1',
   'f7000000-0000-0000-0000-000000000001');
insert into public.people (id, name, deleted_at) values
  ('f7000000-0000-0000-0000-0000000000f1', 'คนลบเก่า', now() - interval '40 days');

-- ── record_backup ───────────────────────────────────────────────────────────
select act_as('backup@test.local');
select lives_ok($$select public.record_backup('{"stories":3}'::jsonb)$$, 'backup user records a backup');
select is((select counts ->> 'stories' from public.backup_status), '3', 'counts stored');
select lives_ok($$select public.record_backup('{"stories":4}'::jsonb)$$, 'second call upserts');
select is((select count(*)::int from public.backup_status), 1, 'still a single row');

select act_as('admin@test.local');
select throws_ok($$select public.record_backup('{}'::jsonb)$$, 'P0001', 'เฉพาะบัญชี backup', 'admin cannot record');
select act_as('lead1@test.local');
select throws_ok($$select public.record_backup('{}'::jsonb)$$, 'P0001', 'เฉพาะบัญชี backup', 'lead cannot record');

-- ── backup_status / app_state visibility ────────────────────────────────────
select is((select count(*)::int from public.backup_status), 1, 'lead can read backup_status');
select is((select count(*)::int from public.app_state), 0, 'lead cannot read app_state');
select act_as('backup@test.local');
select is((select count(*)::int from public.app_state), 1, 'backup user reads app_state');
select act_as('admin@test.local');
select is((select count(*)::int from public.app_state), 1, 'admin reads app_state');
select act_none();
set local role anon;
select throws_ok($$select at from public.backup_status$$, '42501', null, 'anon cannot read backup_status');
reset role;

-- ── admin_set_backup ────────────────────────────────────────────────────────
select act_as('admin@test.local');
select lives_ok($$select public.admin_set_backup('a0000000-0000-0000-0000-000000000003', true)$$, 'admin sets backup');
select is((select is_backup from public.profiles where user_id = 'a0000000-0000-0000-0000-000000000003'), true, 'flag set');
select throws_ok($$select public.admin_set_backup('a0000000-0000-0000-0000-000000000001', true)$$,
  'P0001', 'บัญชีแอดมินเป็น backup ไม่ได้', 'cannot make an admin a backup');
select act_as('lead1@test.local');
select throws_ok($$select public.admin_set_backup('a0000000-0000-0000-0000-000000000003', false)$$,
  'P0001', 'เฉพาะแอดมิน', 'lead cannot set backup');

-- ── admin and backup are mutually exclusive ─────────────────────────────────
select act_none();
select throws_ok($$update public.profiles set is_backup = true where user_id = 'a0000000-0000-0000-0000-000000000001'$$,
  'P0001', 'บัญชีแอดมินเป็น backup ไม่ได้', 'direct update cannot make an admin a backup');
select throws_ok($$update public.profiles set is_admin = true where user_id = 'a0000000-0000-0000-0000-000000000005'$$,
  'P0001', 'บัญชีแอดมินเป็น backup ไม่ได้', 'direct update cannot make a backup an admin');
select act_as('lead1@test.local');

-- ── purge_trash ─────────────────────────────────────────────────────────────
select throws_ok($$select public.purge_trash()$$, '42501', null, 'authenticated cannot run purge_trash');
select act_none();
select lives_ok($$select public.purge_trash()$$, 'purge succeeds past every FK');
select is((select count(*)::int from public.stories where id = 'f7000000-0000-0000-0000-000000000001')
  + (select count(*)::int from public.story_status where story_id = 'f7000000-0000-0000-0000-000000000001')
  + (select count(*)::int from public.backlog_episodes where id = 'f7000000-0000-0000-0000-0000000000b1')
  + (select count(*)::int from public.income where id = 'f7000000-0000-0000-0000-0000000000d1'),
  0, 'old story, status, backlog and income are gone');
select is((select (story_id is null and backlog_ep_id is null)::text from public.coin_usage where id = 'f7000000-0000-0000-0000-0000000000c1'),
  'true', 'live coin usage stays with links nulled');
select is((select promoted_story_id is null from public.new_stories where id = 'f7000000-0000-0000-0000-0000000000e1'),
  true, 'promoted card unlinked');
select is((select count(*)::int from public.stories where id = 'f7000000-0000-0000-0000-000000000002')
  + (select count(*)::int from public.people where id = 'f7000000-0000-0000-0000-0000000000f1'),
  2, '29-day story and 40-day person survive');
select is((select count(*)::int from cron.job where jobname = 'purge-trash' and schedule = '0 20 * * *'), 1, 'cron job scheduled');

select * from finish();
rollback;
