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

-- ── Phase 2 work fixtures (fabricated; example.com links) ───────────────────
-- ทีม1 owner ids: lead b…02, member b…03. ทีม2 owner: lead b…04.
insert into public.stories (id, team_id, person_id, code, name, orig_name, link, gdrive, days, month_dates,
  last_ep, coins_per_ep, dropped, pause_until) values
  ('d0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000003',
    '1-1', 'เรื่องทดสอบหนึ่ง', 'Test Story One', 'https://example.com/s1', 'https://example.com/d1', '{จันทร์}', '{}', '12', 5, null, null),
  ('d0000000-0000-0000-0000-000000000002', 'c0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000003',
    '1-2', 'เรื่องทดสอบสอง', '', 'https://example.com/s2', '', '{จันทร์,พฤหัสบดี}', '{}', '40', null, null, null),
  ('d0000000-0000-0000-0000-000000000003', 'c0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000002',
    '1-3', 'เรื่องตามวันที่', '', '', '', '{ตามวันที่}', '{8,18,28}', '7', 3, null, null),
  ('d0000000-0000-0000-0000-000000000004', 'c0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000003',
    '1-4', 'เรื่องไม่ระบุวัน', '', '', '', '{ไม่ระบุวัน}', '{}', null, null, null, null),
  ('d0000000-0000-0000-0000-000000000005', 'c0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000002',
    '0-1', 'เรื่องจบแล้ว', 'Finished Story', 'https://example.com/s5', '', '{จบแล้ว}', '{}', '100', null, 'finished', null),
  ('d0000000-0000-0000-0000-000000000006', 'c0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000003',
    '1-6', 'เรื่องหยุดมีค้าง', '', '', '', '{ศุกร์}', '{}', '30', 4, 'hiatus', null),
  ('d0000000-0000-0000-0000-000000000007', 'c0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000003',
    '1-7', 'เรื่องพักถึงอนาคต', '', '', '', '{เสาร์}', '{}', '15', null, null, '2099-01-01'),
  ('d0000000-0000-0000-0000-000000000008', 'c0000000-0000-0000-0000-000000000001', null,
    '', 'เรื่องไม่มีเจ้าของ', 'No Owner', '', '', '{อาทิตย์}', '{}', null, null, null, null),
  ('d0000000-0000-0000-0000-000000000011', 'c0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000004',
    '2-1', 'เรื่องทีมสองหนึ่ง', '', 'https://example.com/t1', '', '{อังคาร}', '{}', '9', 6, null, null),
  ('d0000000-0000-0000-0000-000000000012', 'c0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000004',
    '2-2', 'เรื่องทีมสองสอง', '', '', '', '{พุธ,ศุกร์}', '{}', '21', null, null, null),
  ('d0000000-0000-0000-0000-000000000013', 'c0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000004',
    '2-3', 'เรื่องทีมสองสาม', '', '', '', '{ไม่ระบุวัน}', '{}', null, null, null, null);

insert into public.backlog_episodes (story_id, ep, owner_person_id) values
  ('d0000000-0000-0000-0000-000000000001', '10', null),
  ('d0000000-0000-0000-0000-000000000001', '11', null),
  ('d0000000-0000-0000-0000-000000000006', '28', null),
  ('d0000000-0000-0000-0000-000000000006', '29', 'b0000000-0000-0000-0000-000000000002'),
  ('d0000000-0000-0000-0000-000000000011', 'พิเศษ', null);

insert into public.day_links (day, url, label, sort) values
  ('จันทร์', 'https://example.com/mon-a', 'ลิงก์จันทร์ ก', 1),
  ('จันทร์', 'https://example.com/mon-b', 'ลิงก์จันทร์ ข', 2),
  ('พุธ', 'https://example.com/wed-a', 'ลิงก์พุธ ก', 1),
  ('พุธ', 'https://example.com/wed-b', '', 2);

-- ── Phase 3 fixtures (fabricated) ───────────────────────────────────────────
-- Phase-2 seed story codes (1-1 … 2-3, 0-1) hold no series-18/11 keys, so these cannot clash.
insert into public.schedule_entries (id, team_id, code, open_date, first_date, person_id, link, note, status, sent_to_new) values
  ('f0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', '18-28-ตัวอย่างหนึ่ง', '2027-01-10', '2027-01-03',
    'b0000000-0000-0000-0000-000000000003', 'https://example.com/sch1', 'ตัวอย่างกำหนดการ', 'preparing', true),
  ('f0000000-0000-0000-0000-000000000002', null, '18-29-ตัวอย่างสอง', '2027-01-17', null,
    null, '', '', 'planned', false);

-- Chain link schedule → new story: trusted path sets app.chain_ok and passes the schedule's chain_id.
select set_config('app.chain_ok', 'on', true);
insert into public.new_stories (id, team_id, code, link, gdrive, days, month_dates, from_schedule_id, chain_id) values
  ('f0000000-0000-0000-0000-000000000011', 'c0000000-0000-0000-0000-000000000001', '18-28-ตัวอย่างหนึ่ง',
    'https://example.com/ns1', 'https://example.com/nsd1', '{จันทร์}', '{}', 'f0000000-0000-0000-0000-000000000001',
    (select chain_id from public.schedule_entries where id = 'f0000000-0000-0000-0000-000000000001'));
select set_config('app.chain_ok', 'off', true);
insert into public.new_stories (id, team_id, code, link, days, month_dates) values
  ('f0000000-0000-0000-0000-000000000012', 'c0000000-0000-0000-0000-000000000002', '11-5-ตัวอย่างสาม',
    'https://example.com/ns2', '{ตามวันที่}', '{8,18}');

insert into public.new_story_ticks (new_story_id, person_id) values
  ('f0000000-0000-0000-0000-000000000011', 'b0000000-0000-0000-0000-000000000003'),
  ('f0000000-0000-0000-0000-000000000012', 'b0000000-0000-0000-0000-000000000004');

insert into public.team_notes (team_id, text) values
  ('c0000000-0000-0000-0000-000000000001', 'โน้ตทีมตัวอย่าง');

-- ── Phase 4 money fixtures (fabricated) ─────────────────────────────────────
insert into public.expenses (id, platform, amount, date, note, coins, reimbursed, created_by) values
  ('e0000000-0000-0000-0000-000000000001', 'Ridi', 1750, '2026-11-03', 'เติมตัวอย่าง', 50000, false, 'a0000000-0000-0000-0000-000000000002'),
  ('e0000000-0000-0000-0000-000000000002', 'Ridi', 700, '2026-12-01', '', 20000, true, 'a0000000-0000-0000-0000-000000000002'),
  ('e0000000-0000-0000-0000-000000000003', 'Toptoon', 900, '2026-12-05', 'เติมเหรียญตัวอย่าง', 122, false, 'a0000000-0000-0000-0000-000000000004');
insert into public.coin_usage (id, team_id, platform, coins, eps, note, date, by_person) values
  ('e1000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'ridi', 600, '{10,11}', 'ใช้ตัวอย่าง', '2026-12-02',
   'b0000000-0000-0000-0000-000000000002');
insert into public.income (id, team_id, story_id, month, amount) values
  ('e2000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', '2026-11', 1200),
  ('e2000000-0000-0000-0000-000000000002', 'c0000000-0000-0000-0000-000000000002', 'd0000000-0000-0000-0000-000000000011', '2026-11', 800);
