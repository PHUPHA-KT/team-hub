begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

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

-- The sheet's calls carry the anon key only: no user.
create function public.act_as_sheet() returns void
language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform set_config('request.jwt.claim.sub', '', true);
  set local role anon;
end;
$$;
grant execute on function public.act_as_sheet() to authenticated, anon;

create temp table _k (k text);
grant all on _k to authenticated, anon;

-- ── keys ────────────────────────────────────────────────────────────────────
select act_as('member1@test.local');
select throws_ok($$select public.ledger_new_key('c0000000-0000-0000-0000-000000000001')$$,
  'P0001', 'เฉพาะหัวหน้าทีม', 'a member cannot make a key');
select act_as('lead2@test.local');
select throws_ok($$select public.ledger_new_key('c0000000-0000-0000-0000-000000000001')$$,
  'P0001', 'เฉพาะหัวหน้าทีม', 'another team''s lead cannot either');
select act_as('lead1@test.local');
select lives_ok($$insert into _k select public.ledger_new_key('c0000000-0000-0000-0000-000000000001')$$, 'own lead can');
select throws_ok('select * from public.ledger_keys', '42501', null, 'key hashes are not readable');
select throws_ok($$update public.team_ledgers set summary = '{}' where true$$, '42501', null, 'the site cannot write ledger numbers');

-- ── the sheet ───────────────────────────────────────────────────────────────
select act_as_sheet();
select throws_ok($$select public.ledger_pull('wrong')$$, 'P0001', 'รหัสเชื่อมไม่ถูกต้องหรือถูกเปลี่ยนแล้ว', 'wrong key is refused');
select throws_ok($$select public.ledger_pull(null)$$, 'P0001', 'รหัสเชื่อมไม่ถูกต้องหรือถูกเปลี่ยนแล้ว', 'missing key is refused');
select is((select public.ledger_pull(k) ->> 'team' from _k), 'ทีม1', 'pull names the key''s own team');
select ok((select jsonb_array_length(public.ledger_pull(k) -> 'members') > 0 from _k), 'pull lists members');
select throws_ok('select * from public.team_ledgers', '42501', null, 'the sheet cannot read ledgers');
select throws_ok($$select public.ledger_push((select k from _k), 'https://evil.example/spreadsheets/d/x', '{}')$$,
  'P0001', 'ลิงก์ชีตไม่ถูกต้อง', 'only a Google Sheets link is stored');
select throws_ok($$select public.ledger_push((select k from _k), 'https://docs.google.com/spreadsheets/d/abc/edit', '[]')$$,
  'P0001', 'ข้อมูลไม่ถูกต้อง', 'summary must be an object');
select lives_ok($$select public.ledger_push((select k from _k), 'https://docs.google.com/spreadsheets/d/abc_-1/edit', '{"v":1}')$$,
  'push works');

-- ── who sees it ─────────────────────────────────────────────────────────────
select act_as('lead1@test.local');
select is((select summary from public.team_ledgers where team_id = 'c0000000-0000-0000-0000-000000000001'), '{"v":1}'::jsonb, 'own lead reads it');
select act_as('lead2@test.local');
select is((select count(*)::int from public.team_ledgers), 0, 'another lead does not');
select act_as('member1@test.local');
select is((select count(*)::int from public.team_ledgers), 0, 'a member does not');

-- ── a new key retires the old one ───────────────────────────────────────────
select act_as('admin@test.local');
select isnt((select public.ledger_new_key('c0000000-0000-0000-0000-000000000001')), (select k from _k), 'admin makes a new key');
select act_as_sheet();
select throws_ok($$select public.ledger_pull((select k from _k))$$, 'P0001', 'รหัสเชื่อมไม่ถูกต้องหรือถูกเปลี่ยนแล้ว', 'the old key stops working');

select * from finish();
rollback;
