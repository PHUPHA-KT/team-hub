begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

select has_table('public', 'profiles', 'profiles exists');
select has_table('public', 'people', 'people exists');
select has_table('public', 'teams', 'teams exists');
select has_table('public', 'team_members', 'team_members exists');
select has_table('public', 'user_prefs', 'user_prefs exists');

select col_is_pk('public', 'profiles', 'user_id', 'profiles pk');
select col_is_pk('public', 'people', 'id', 'people pk');
select col_is_pk('public', 'teams', 'id', 'teams pk');
select col_is_pk('public', 'team_members', array['team_id', 'person_id'], 'team_members pk');

select throws_ok(
  $$insert into public.people(name) values (' เหนือ ')$$,
  '23514', null, 'untrimmed name rejected');

insert into public.people(name) values ('เหนือ');
select throws_ok(
  $$insert into public.people(name) values ('เหนือ')$$,
  '23505', null, 'duplicate live name rejected');

insert into auth.users (id, instance_id, aud, role, email)
values ('99999999-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000',
        'authenticated', 'authenticated', 'trigger@test.local');
select is((select count(*)::int from public.profiles where user_id = '99999999-0000-0000-0000-000000000001'), 1, 'profile auto-created');
select is((select count(*)::int from public.user_prefs where user_id = '99999999-0000-0000-0000-000000000001'), 1, 'prefs auto-created');

insert into public.teams(name) values ('ทีมทดสอบ');
select throws_ok(
  $$insert into public.team_members(team_id, person_id, role)
    select t.id, p.id, 'boss' from public.teams t, public.people p where t.name='ทีมทดสอบ' and p.name='เหนือ'$$,
  '23514', null, 'bad role rejected');

select * from finish();
rollback;
