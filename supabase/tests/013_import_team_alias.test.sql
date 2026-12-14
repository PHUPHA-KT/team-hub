begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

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

-- payload: one real legacy team + one story that belongs to a removed legacy team (alias:<name>)
create function public.ta(p_alias_name text default 'ทีมทดลอง2', p_with_story boolean default true) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'version', 1,
    'teams', jsonb_build_array(jsonb_build_object('legacyId', '1', 'name', 'ทีมนำเข้า', 'sort', 1,
      'members', '["คนซี"]'::jsonb, 'splitRotate', '[]'::jsonb, 'splitLast', null, 'splitNext', 0)),
    'teamAliases', jsonb_build_array(jsonb_build_object('legacyId', 'alias:' || p_alias_name, 'name', p_alias_name)),
    'people', '[{"name":"คนซี"}]'::jsonb,
    'stories', case when p_with_story then jsonb_build_array(jsonb_build_object(
      'legacyId', 'r_alias1', 'teamLegacyId', 'alias:' || p_alias_name, 'person', null, 'code', '18-901', 'name', 'เรื่องทีมสอง',
      'origName', '', 'link', '', 'gdrive', '', 'days', jsonb_build_array('จันทร์'), 'monthDates', '[]'::jsonb,
      'monthDatesSince', null, 'lastEp', null, 'coinsPerEp', null, 'dropped', null, 'pauseUntil', null,
      'lcCheckedAt', null, 'lcCheckedBy', null, 'lcFound', false, 'seasonCheckedAt', null, 'seasonCheckedBy', null,
      'chainId', '90000000-0000-0000-0000-000000000901')) else '[]'::jsonb end
  )
$$;
grant execute on function public.ta(text, boolean) to authenticated;

-- an admin-made team (no legacy_id) with a lead and a member
insert into public.teams (id, name, sort) values ('c0000000-0000-0000-0000-0000000000b1', 'ทีมทดลอง2', 7);
insert into public.people (id, name) values
  ('d0000000-0000-0000-0000-0000000000b1', 'คนเอ'), ('d0000000-0000-0000-0000-0000000000b2', 'คนบี');
insert into public.team_members (team_id, person_id, role) values
  ('c0000000-0000-0000-0000-0000000000b1', 'd0000000-0000-0000-0000-0000000000b1', 'lead'),
  ('c0000000-0000-0000-0000-0000000000b1', 'd0000000-0000-0000-0000-0000000000b2', 'member');

select act_as('admin@test.local');
select lives_ok($$select public.import_legacy(public.ta())$$, 'import with a team alias');
select act_none();
select is((select legacy_id from public.teams where id = 'c0000000-0000-0000-0000-0000000000b1'),
  'alias:ทีมทดลอง2', 'alias adopts the admin-made team (same id, legacy id set)');
select is((select team_id::text from public.stories where legacy_id = 'r_alias1'),
  'c0000000-0000-0000-0000-0000000000b1', 'story with the alias lands in that team');
select is((select count(*)::int from public.teams where name = 'ทีมทดลอง2'), 1, 'no second team created');
select is((select count(*)::int from public.team_members where team_id = 'c0000000-0000-0000-0000-0000000000b1'), 2,
  'members of the alias team survive the import');

-- second run: no story at all, memberships (incl. the lead) still untouched
select act_as('admin@test.local');
select lives_ok($$select public.import_legacy(public.ta('ทีมทดลอง2', false))$$, 're-import with the alias already stamped');
select act_none();
select is((select string_agg(role, ',' order by role) from public.team_members where team_id = 'c0000000-0000-0000-0000-0000000000b1'),
  'lead,member', 'lead and member kept after re-import');
select is((select count(*)::int from public.stories where legacy_id = 'r_alias1'), 0, 'work data is still wiped and reloaded');

-- missing team
select act_as('admin@test.local');
select throws_ok($$select public.import_legacy(public.ta('ทีมที่ไม่มี'))$$, 'P0001',
  'ไม่พบทีม ทีมที่ไม่มี ในเว็บใหม่ (TEAM_MAP)', 'alias name with no live team');

-- a real legacy team cannot be an alias target
select act_none();
insert into public.teams (name, sort, legacy_id) values ('ทีมเว็บเก่า', 8, 'real9');
select act_as('admin@test.local');
select throws_ok($$select public.import_legacy(public.ta('ทีมเว็บเก่า'))$$, 'P0001',
  'ทีม ทีมเว็บเก่า เป็นทีมจากเว็บเก่าอยู่แล้ว ใช้ใน TEAM_MAP ไม่ได้', 'team that already has another legacy id');
select act_none();

-- a soft-deleted team of that name does not count
update public.teams set deleted_at = now() where id = 'c0000000-0000-0000-0000-0000000000b1';
select act_as('admin@test.local');
select throws_ok($$select public.import_legacy(public.ta())$$, 'P0001',
  'ไม่พบทีม ทีมทดลอง2 ในเว็บใหม่ (TEAM_MAP)', 'deleted team is not found');
select act_none();

select * from finish();
rollback;
