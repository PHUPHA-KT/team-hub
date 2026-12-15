-- LOCAL STAGING ONLY. Adds a helper account on top of supabase/seed.sql.
-- Applied by `npm run staging:reset`; never run against a hosted project.
do $$ begin
  if not exists (select 1 from auth.users where email = 'admin@test.local') then
    raise exception 'extras.sql: needs the local seed (admin@test.local missing)';
  end if;
end $$;

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  email_change_token_current, phone_change, phone_change_token, reauthentication_token
) values (
  '00000000-0000-0000-0000-000000000000', 'a0000000-0000-0000-0000-000000000006', 'authenticated', 'authenticated',
  'helper1@test.local', crypt('test1234', gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}'::jsonb, jsonb_build_object('name', 'ผู้ช่วยหนึ่ง'),
  now(), now(), '', '', '', '', '', '', '', ''
);

insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
values (gen_random_uuid(), 'a0000000-0000-0000-0000-000000000006', 'a0000000-0000-0000-0000-000000000006', 'email',
  jsonb_build_object('sub', 'a0000000-0000-0000-0000-000000000006', 'email', 'helper1@test.local', 'email_verified', true),
  now(), now(), now());

insert into public.people (id, name, user_id)
values ('b0000000-0000-0000-0000-000000000006', 'ผู้ช่วยหนึ่ง', 'a0000000-0000-0000-0000-000000000006');

-- Member of ทีม2, helping ทีม1.
insert into public.team_members (team_id, person_id, role) values
  ('c0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000006', 'member'),
  ('c0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000006', 'helper');
