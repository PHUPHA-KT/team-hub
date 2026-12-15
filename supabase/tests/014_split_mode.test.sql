begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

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

insert into public.new_stories (id, team_id, code) values
  ('f2000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', '7-18-228');
update public.teams set split_rotate = array['b0000000-0000-0000-0000-000000000002'::uuid,
  'b0000000-0000-0000-0000-000000000003'], split_next = 0
  where id = 'c0000000-0000-0000-0000-000000000001';

select act_as('member1@test.local');

select lives_ok($$select public.save_split('f2000000-0000-0000-0000-000000000001', 1, 10,
  array['b0000000-0000-0000-0000-000000000003','b0000000-0000-0000-0000-000000000002']::uuid[])$$,
  'a 4-argument call still works (mode defaults)');
select is((select split ->> 'mode' from public.new_stories where id = 'f2000000-0000-0000-0000-000000000001'),
  'zigzag', 'mode defaults to zigzag');
select lives_ok($$select public.save_split('f2000000-0000-0000-0000-000000000001', 1, 10,
  array['b0000000-0000-0000-0000-000000000003','b0000000-0000-0000-0000-000000000002']::uuid[], 'block')$$,
  'block split saved');
select is((select split ->> 'mode' from public.new_stories where id = 'f2000000-0000-0000-0000-000000000001'),
  'block', 'block mode is stored');
select throws_ok($$select public.save_split('f2000000-0000-0000-0000-000000000001', 1, 10,
  array['b0000000-0000-0000-0000-000000000003']::uuid[], 'diagonal')$$,
  'P0001', 'รูปแบบแบ่งตอนไม่ถูกต้อง', 'an unknown mode is rejected');
select is((select split ->> 'mode' from public.new_stories where id = 'f2000000-0000-0000-0000-000000000001'),
  'block', 'a rejected save leaves the stored split alone');

select * from finish();
rollback;
