begin;
create extension if not exists pgtap with schema extensions;
select plan(51);

-- Test helper, created inside this transaction so it is rolled back.
-- Resets to the session role, looks up the user, then acts as them.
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

-- Spare auth user (no person bound) for the admin bind test.
insert into auth.users (id, instance_id, aud, role, email)
values ('99999999-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000000',
        'authenticated', 'authenticated', 'spare@test.local');

-- ── member1 ───────────────────────────────────────────────
select act_as('member1@test.local');

select is((select count(*)::int from public.profiles), 1, 'member sees only own profile');

with u as (update public.profiles set is_admin = true where user_id = auth.uid() returning 1)
select is(count(*)::int, 0, 'member cannot make self admin') from u;

with u as (update public.profiles set is_backup = true where user_id = auth.uid() returning 1)
select is(count(*)::int, 0, 'member cannot make self backup') from u;

select throws_ok(
  $$insert into public.team_members (team_id, person_id, role)
    values ('c0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000005', 'member')$$,
  '42501', null, 'member cannot add team members');

select throws_ok(
  $$insert into public.people (name) values ('สมาชิกเพิ่ม')$$,
  '42501', null, 'member cannot create people');

with u as (update public.people set name = 'เปลี่ยน' where id = 'b0000000-0000-0000-0000-000000000005' returning 1)
select is(count(*)::int, 0, 'member cannot edit people') from u;

select is((select count(*)::int from public.user_prefs), 1, 'member sees only own prefs');

-- ── lead1 (lead of ทีม1) ──────────────────────────────────
select act_as('lead1@test.local');

select lives_ok(
  $$insert into public.people (name) values ('ใหม่')$$,
  'lead creates a person');

select throws_ok(
  $$insert into public.people (name, user_id) values ('ผูกเอง', 'a0000000-0000-0000-0000-000000000002')$$,
  '42501', null, 'lead cannot create a person bound to an account');

select lives_ok(
  $$insert into public.team_members (team_id, person_id, role)
    values ('c0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000005', 'member')$$,
  'lead adds unassigned person to own team');

select throws_ok(
  $$insert into public.team_members (team_id, person_id, role)
    values ('c0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000004', 'member')$$,
  '42501', null, 'lead cannot add a person who is in another team');

select throws_ok(
  $$insert into public.team_members (team_id, person_id, role)
    select 'c0000000-0000-0000-0000-000000000001', id, 'lead' from public.people where name = 'ใหม่'$$,
  '42501', null, 'lead cannot add a lead');

-- The admin's person is in no team, but must not be pulled in (then renamed).
select throws_ok(
  $$insert into public.team_members (team_id, person_id, role)
    values ('c0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', 'member')$$,
  '42501', null, 'lead cannot add the admin''s person to own team');

with u as (update public.team_members set role = 'lead'
  where team_id = 'c0000000-0000-0000-0000-000000000001' and person_id = 'b0000000-0000-0000-0000-000000000003'
  returning 1)
select is(count(*)::int, 0, 'lead cannot promote a member to lead') from u;

-- Provenance columns are forced for non-admin inserts.
insert into public.people (name, legacy_name, created_by, created_at)
values ('ปลอมที่มา', 'x', 'a0000000-0000-0000-0000-000000000001', '2000-01-01');
select is((select legacy_name from public.people where name = 'ปลอมที่มา'), null,
  'lead insert: legacy_name forced to null');
select is((select created_by from public.people where name = 'ปลอมที่มา'),
  'a0000000-0000-0000-0000-000000000002'::uuid, 'lead insert: created_by forced to lead');
select is((select created_at from public.people where name = 'ปลอมที่มา'), now(),
  'lead insert: created_at forced to now()');

select throws_ok(
  $$update public.people set user_id = 'a0000000-0000-0000-0000-000000000003'
    where id = 'b0000000-0000-0000-0000-000000000005'$$,
  'P0001', 'เฉพาะแอดมินที่ผูกบัญชีได้', 'lead cannot bind an account');

select throws_ok(
  $$update public.people set deleted_at = now() where name = 'ใหม่'$$,
  'P0001', 'แก้ได้เฉพาะแอดมิน', 'lead cannot soft-delete a person');

select lives_ok(
  $$update public.people set name = 'ใหม่จริง' where name = 'ใหม่'$$,
  'lead renames an unassigned person');

select throws_ok(
  $$update public.people set id = gen_random_uuid() where id = 'b0000000-0000-0000-0000-000000000005'$$,
  'P0001', 'แก้ได้เฉพาะแอดมิน', 'lead cannot change a person id');

with u as (update public.people set name = 'x' where id = 'b0000000-0000-0000-0000-000000000001' returning 1)
select is(count(*)::int, 0, 'lead cannot rename an account-linked person in no team') from u;

with u as (update public.people set name = 'เปลี่ยน' where id = 'b0000000-0000-0000-0000-000000000004' returning 1)
select is(count(*)::int, 0, 'lead cannot edit a person in another team') from u;

with u as (update public.teams set name = 'x' where id = 'c0000000-0000-0000-0000-000000000002' returning 1)
select is(count(*)::int, 0, 'lead cannot edit another team') from u;

select lives_ok(
  $$update public.teams set split_rotate = array['b0000000-0000-0000-0000-000000000003'::uuid]
    where id = 'c0000000-0000-0000-0000-000000000001'$$,
  'lead edits own team split_rotate');

select throws_ok(
  $$update public.teams set legacy_id = 'x' where id = 'c0000000-0000-0000-0000-000000000001'$$,
  'P0001', 'แก้ได้เฉพาะแอดมิน', 'lead cannot edit admin-only team columns');

select throws_ok(
  $$delete from public.team_members
    where team_id = 'c0000000-0000-0000-0000-000000000001' and person_id = 'b0000000-0000-0000-0000-000000000002'$$,
  'P0001', 'ทีมต้องมีหัวหน้าอย่างน้อย 1 คน', 'last lead cannot leave a team with members');

with d as (delete from public.team_members
  where team_id = 'c0000000-0000-0000-0000-000000000001' and person_id = 'b0000000-0000-0000-0000-000000000005'
  returning 1)
select is(count(*)::int, 1, 'lead removes a member from own team') from d;

-- คนว่าง is now in no team and not linked to an account.
with u as (update public.people set name = 'คนว่างใหม่' where id = 'b0000000-0000-0000-0000-000000000005' returning 1)
select is(count(*)::int, 1, 'lead renames unlinked person in no team') from u;

-- ── admin ─────────────────────────────────────────────────
select act_as('admin@test.local');

select throws_ok(
  $$update public.teams set deleted_at = now() where id = 'c0000000-0000-0000-0000-000000000001'$$,
  'P0001', 'ทีมนี้ยังมีสมาชิก ย้ายหรือเอาออกก่อน', 'cannot soft-delete a team with members');

select lives_ok(
  $$insert into public.team_members (team_id, person_id, role)
    select 'c0000000-0000-0000-0000-000000000001', id, 'lead' from public.people where name = 'ใหม่จริง'$$,
  'admin adds a lead');

select lives_ok(
  $$update public.people set user_id = '99999999-0000-0000-0000-000000000002'
    where id = 'b0000000-0000-0000-0000-000000000005'$$,
  'admin binds an account');

select throws_ok(
  $$update public.profiles set is_admin = false where user_id = auth.uid()$$,
  'P0001', 'ต้องมีแอดมินอย่างน้อย 1 คน', 'sole admin cannot remove own admin');

select lives_ok(
  $$update public.people set deleted_at = now() where id = 'b0000000-0000-0000-0000-000000000005'$$,
  'admin soft-deletes a person');

select is((select count(*)::int from public.profiles), 5, 'admin sees all profiles');

-- ── lead1 vs another lead of ทีม1 (ใหม่จริง was made lead above) ──
select act_as('lead1@test.local');

with d as (delete from public.team_members
  where team_id = 'c0000000-0000-0000-0000-000000000001'
    and person_id = (select id from public.people where name = 'ใหม่จริง')
  returning 1)
select is(count(*)::int, 0, 'lead cannot remove another lead of own team') from d;

-- ── backup account ────────────────────────────────────────
reset role;
select set_config('request.jwt.claims', '', true);
select set_config('request.jwt.claim.sub', '', true);
insert into auth.users (id, instance_id, aud, role, email)
values ('99999999-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000000',
        'authenticated', 'authenticated', 'backup@test.local');
update public.profiles set is_backup = true where user_id = '99999999-0000-0000-0000-000000000003';

select act_as('backup@test.local');

select throws_ok($$insert into public.teams (name) values ('ทีมสำรอง')$$,
  '42501', null, 'backup cannot insert teams');
select throws_ok($$insert into public.people (name) values ('คนสำรอง')$$,
  '42501', null, 'backup cannot insert people');
select throws_ok(
  $$insert into public.team_members (team_id, person_id, role)
    values ('c0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000003', 'member')$$,
  '42501', null, 'backup cannot insert team_members');

with u as (update public.teams set name = 'x' returning 1)
select is(count(*)::int, 0, 'backup cannot update teams') from u;
with u as (update public.people set name = name || 'x' returning 1)
select is(count(*)::int, 0, 'backup cannot update people') from u;
with u as (update public.team_members set role = 'lead' returning 1)
select is(count(*)::int, 0, 'backup cannot update team_members') from u;

with d as (delete from public.teams returning 1)
select is(count(*)::int, 0, 'backup cannot delete teams') from d;
with d as (delete from public.people returning 1)
select is(count(*)::int, 0, 'backup cannot delete people') from d;
with d as (delete from public.team_members returning 1)
select is(count(*)::int, 0, 'backup cannot delete team_members') from d;

-- ── privileges ────────────────────────────────────────────
reset role;
select is(has_table_privilege('authenticated', 'public.people', 'TRUNCATE'), false,
  'authenticated cannot truncate people');
select is(has_table_privilege('anon', 'public.people', 'TRUNCATE'), false,
  'anon cannot truncate people');
select is(has_table_privilege('authenticated', 'public.team_members', 'REFERENCES,TRIGGER'), false,
  'authenticated has no references/trigger on team_members');
select is(has_table_privilege('authenticated', 'public.audit_log', 'TRUNCATE,REFERENCES,TRIGGER'), false,
  'authenticated has no truncate/references/trigger on audit_log');
select is(has_sequence_privilege('anon', 'public.audit_log_id_seq', 'USAGE,SELECT,UPDATE'), false,
  'anon has no privileges on audit_log_id_seq');

-- ── anon ──────────────────────────────────────────────────
reset role;
set local role anon;
select throws_ok($$select * from public.people$$, '42501', null, 'anon cannot read people');
reset role;

select * from finish();
rollback;
