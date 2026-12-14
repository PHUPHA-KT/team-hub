do $$ begin if exists (select 1 from auth.users) then raise exception 'seed.sql: local empty DB only'; end if; end $$;

-- LOCAL TEST DATA ONLY. Fake users, password 'test1234'.
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  email_change_token_current, phone_change, phone_change_token, reauthentication_token
)
select '00000000-0000-0000-0000-000000000000', v.id, 'authenticated', 'authenticated', v.email,
  crypt('test1234', gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}'::jsonb, jsonb_build_object('name', v.name),
  now(), now(), '', '', '', '', '', '', '', ''
from (values
  ('a0000000-0000-0000-0000-000000000001'::uuid, 'admin@test.local',   'แอดมิน'),
  ('a0000000-0000-0000-0000-000000000002'::uuid, 'lead1@test.local',   'หัวหน้าหนึ่ง'),
  ('a0000000-0000-0000-0000-000000000003'::uuid, 'member1@test.local', 'สมาชิกหนึ่ง'),
  ('a0000000-0000-0000-0000-000000000004'::uuid, 'lead2@test.local',   'หัวหน้าสอง')
) as v(id, email, name);

insert into auth.identities (
  id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at
)
select gen_random_uuid(), u.id, u.id::text, 'email',
  jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
  now(), now(), now()
from auth.users u where u.email like '%@test.local';

update public.profiles set is_admin = true where user_id = 'a0000000-0000-0000-0000-000000000001';

insert into public.people (id, name, user_id) values
  ('b0000000-0000-0000-0000-000000000001', 'แอดมิน',      'a0000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000002', 'หัวหน้าหนึ่ง', 'a0000000-0000-0000-0000-000000000002'),
  ('b0000000-0000-0000-0000-000000000003', 'สมาชิกหนึ่ง',  'a0000000-0000-0000-0000-000000000003'),
  ('b0000000-0000-0000-0000-000000000004', 'หัวหน้าสอง',   'a0000000-0000-0000-0000-000000000004'),
  ('b0000000-0000-0000-0000-000000000005', 'คนว่าง',       null);

insert into public.teams (id, name, sort) values
  ('c0000000-0000-0000-0000-000000000001', 'ทีม1', 1),
  ('c0000000-0000-0000-0000-000000000002', 'ทีม2', 2);

insert into public.team_members (team_id, person_id, role) values
  ('c0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000002', 'lead'),
  ('c0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000003', 'member'),
  ('c0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000004', 'lead');
