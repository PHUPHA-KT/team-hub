begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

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

-- Fixture: one ridi row logged an hour ago (before the opening), as the table owner.
insert into public.coin_usage (team_id, platform, coins, created_at, by_person)
values ('c0000000-0000-0000-0000-000000000001', 'ridi', 300, now() - interval '1 hour', null);

select act_as('admin@test.local');
select ok((select coalesce(used, 0) from public.coin_platform_totals() where platform = 'ridi') >= 300,
  'before an opening, totals count every row');

-- permissions
select act_as('lead1@test.local');
select throws_ok($$select public.set_coin_opening('ridi', 400)$$, 'P0001', 'เฉพาะแอดมิน', 'lead cannot set the opening');
select throws_ok($$update public.coin_platforms set opening_coins = 1, opening_at = now() where key = 'ridi'$$,
  '42501', null, 'no direct column update');

-- validation
select act_as('admin@test.local');
select throws_ok($$select public.set_coin_opening('ridi', -1)$$, 'P0001', 'จำนวนเหรียญต้องเป็นจำนวนเต็มไม่ติดลบ', 'negative refused');
select throws_ok($$select public.set_coin_opening('ridi', 1.5)$$, 'P0001', 'จำนวนเหรียญต้องเป็นจำนวนเต็มไม่ติดลบ', 'fraction refused');
select throws_ok($$select public.set_coin_opening('nope', 1)$$, 'P0001', 'ไม่พบเว็บ nope', 'unknown platform refused');

-- set
select lives_ok($$select public.set_coin_opening('ridi', 400)$$, 'admin sets the opening');
select is((select opening_coins from public.coin_platforms where key = 'ridi'), 400::numeric, 'opening stored');
select is((select opening_at from public.coin_platforms where key = 'ridi'), now(), 'server stamps the time');
select is((select used from public.coin_platform_totals() where platform = 'ridi'), null,
  'rows before the opening no longer count');

-- usage after the opening counts
reset role;
insert into public.coin_usage (team_id, platform, coins, created_at, by_person)
values ('c0000000-0000-0000-0000-000000000001', 'ridi', 300, now() + interval '1 minute', null);
select act_as('admin@test.local');
select is((select used from public.coin_platform_totals() where platform = 'ridi'), 300::numeric,
  'rows after the opening count');

-- clear
select public.set_coin_opening('ridi', null);
select ok((select opening_at is null and opening_coins is null from public.coin_platforms where key = 'ridi'),
  'null clears the opening');

select * from finish();
rollback;
