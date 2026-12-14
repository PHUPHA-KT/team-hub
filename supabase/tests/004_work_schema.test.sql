begin;
create extension if not exists pgtap with schema extensions;
select plan(25);

-- Columns: each table must have none of its listed columns missing.
select is((select count(*)::int from unnest(array['id','team_id','person_id','code','name','orig_name','link','gdrive',
  'days','month_dates','month_dates_since','last_ep','coins_per_ep','dropped','pause_until','lc_checked_at',
  'lc_checked_by','lc_found','season_checked_at','season_checked_by','created_at','updated_at','created_by',
  'deleted_at','legacy_id']) c
  where not exists (select 1 from information_schema.columns where table_schema='public' and table_name='stories' and column_name=c)),
  0, 'stories has all columns');
select is((select count(*)::int from unnest(array['story_id','week_start','day','status','set_by','set_at']) c
  where not exists (select 1 from information_schema.columns where table_schema='public' and table_name='story_status' and column_name=c)),
  0, 'story_status has all columns');
select is((select count(*)::int from unnest(array['id','story_id','ep','ep_key','owner_person_id','added_at','added_by',
  'done_at','done_by','deleted_at']) c
  where not exists (select 1 from information_schema.columns where table_schema='public' and table_name='backlog_episodes' and column_name=c)),
  0, 'backlog_episodes has all columns');
select is((select count(*)::int from unnest(array['id','day','url','label','sort','created_at','created_by','updated_at']) c
  where not exists (select 1 from information_schema.columns where table_schema='public' and table_name='day_links' and column_name=c)),
  0, 'day_links has all columns');
select is((select count(*)::int from unnest(array['id','saved_at','saved_by','saved_by_name','links']) c
  where not exists (select 1 from information_schema.columns where table_schema='public' and table_name='day_links_archive' and column_name=c)),
  0, 'day_links_archive has all columns');
select has_column('public', 'audit_log', 'story_id', 'audit_log.story_id exists');

-- stories constraints
select throws_ok($$insert into public.stories (team_id, name, days)
  values ('c0000000-0000-0000-0000-000000000001', 'x', '{จันทร์,ไม่ระบุวัน}')$$,
  '23514', null, 'exclusive day mixed with weekday rejected');
select throws_ok($$insert into public.stories (team_id, name, days)
  values ('c0000000-0000-0000-0000-000000000001', 'x', '{ศุกร์จ}')$$,
  '23514', null, 'unknown day name rejected');
select throws_ok($$insert into public.stories (team_id, name, days)
  values ('c0000000-0000-0000-0000-000000000001', 'x', '{}')$$,
  '23514', null, 'empty days rejected');
select throws_ok($$insert into public.stories (team_id, name, orig_name)
  values ('c0000000-0000-0000-0000-000000000001', '  ', '')$$,
  '23514', null, 'blank name and orig_name rejected');
select throws_ok($$insert into public.stories (team_id, name, days, month_dates)
  values ('c0000000-0000-0000-0000-000000000001', 'x', '{ตามวันที่}', '{32}')$$,
  '23514', null, 'month_dates out of range rejected');
select throws_ok($$insert into public.stories (team_id, name, coins_per_ep)
  values ('c0000000-0000-0000-0000-000000000001', 'x', 0)$$,
  '23514', null, 'coins_per_ep must be positive');
select throws_ok($$insert into public.stories (team_id, name, dropped)
  values ('c0000000-0000-0000-0000-000000000001', 'x', 'bogus')$$,
  '23514', null, 'bad dropped value rejected');

-- unique code
insert into public.stories (id, team_id, name, code)
values ('d1000000-0000-0000-0000-0000000000f1', 'c0000000-0000-0000-0000-000000000001', 't1', '7-1');
select throws_ok($$insert into public.stories (team_id, name, code)
  values ('c0000000-0000-0000-0000-000000000002', 't2', ' 7-1 ')$$,
  '23505', null, 'duplicate code (trimmed) rejected');
-- phase 3: soft-deleted rows keep holding their code key (chain-scoped claims), so a deleted
-- duplicate in another chain is now rejected too.
select throws_ok($$insert into public.stories (team_id, name, code, deleted_at)
  values ('c0000000-0000-0000-0000-000000000002', 't3', '7-1', now())$$,
  '23505', null, 'soft-deleted duplicate code in another chain rejected (phase 3 claims)');

-- ep_key
insert into public.backlog_episodes (id, story_id, ep) values
  ('e1000000-0000-0000-0000-0000000000f1', 'd1000000-0000-0000-0000-0000000000f1', '12.0'),
  ('e1000000-0000-0000-0000-0000000000f2', 'd1000000-0000-0000-0000-0000000000f1', '9.50'),
  ('e1000000-0000-0000-0000-0000000000f3', 'd1000000-0000-0000-0000-0000000000f1', ' พิเศษ ');
select is((select ep_key from public.backlog_episodes where id = 'e1000000-0000-0000-0000-0000000000f1'), 'n:12', 'ep_key 12.0');
select is((select ep_key from public.backlog_episodes where id = 'e1000000-0000-0000-0000-0000000000f2'), 'n:9.5', 'ep_key 9.50');
select is((select ep_key from public.backlog_episodes where id = 'e1000000-0000-0000-0000-0000000000f3'), 's:พิเศษ', 'ep_key text');

select throws_ok($$insert into public.backlog_episodes (story_id, ep)
  values ('d1000000-0000-0000-0000-0000000000f1', '12')$$,
  '23505', null, 'second live 12 rejected');
update public.backlog_episodes set done_at = now() where id = 'e1000000-0000-0000-0000-0000000000f1';
select lives_ok($$insert into public.backlog_episodes (story_id, ep)
  values ('d1000000-0000-0000-0000-0000000000f1', '12')$$, '12 allowed after first is done');

-- story_status
select throws_ok($$insert into public.story_status (story_id, week_start, day, status)
  values ('d1000000-0000-0000-0000-0000000000f1', '2026-12-14', 'จันทร์', 'pending')$$,
  '23514', null, 'pending status never stored');

-- audit
select is((select count(*)::int from public.audit_log
  where table_name = 'backlog_episodes' and action = 'insert'
    and story_id = 'd1000000-0000-0000-0000-0000000000f1'
    and team_id = 'c0000000-0000-0000-0000-000000000001'), 4,
  'backlog inserts audited with story_id and team_id');

-- privileges
select is(has_table_privilege('anon', 'public.stories', 'SELECT'), false, 'anon cannot select stories');
select is(has_table_privilege('authenticated', 'public.stories', 'TRUNCATE'), false, 'authenticated cannot truncate stories');

-- realtime
select is((select count(*)::int from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public'
  and tablename in ('stories','story_status','backlog_episodes','day_links','day_links_archive')), 5,
  'new tables published to realtime');

select * from finish();
rollback;
