begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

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

select is((select note from public.stories where id = 'd0000000-0000-0000-0000-000000000001'), '', 'note starts empty');

select act_as('lead1@test.local');
update public.stories set note = 'รอไฟล์' where id = 'd0000000-0000-0000-0000-000000000001';
select is((select note from public.stories where id = 'd0000000-0000-0000-0000-000000000001'), 'รอไฟล์', 'lead writes the note');
update public.stories set note = 'x' where id = 'd0000000-0000-0000-0000-000000000011';

select act_as('member1@test.local');
select is((select note from public.stories where id = 'd0000000-0000-0000-0000-000000000001'), 'รอไฟล์', 'member reads the note');
update public.stories set note = 'x' where id = 'd0000000-0000-0000-0000-000000000001';

reset role;
select is((select note from public.stories where id = 'd0000000-0000-0000-0000-000000000001'), 'รอไฟล์', 'member cannot write the note');
select is((select note from public.stories where id = 'd0000000-0000-0000-0000-000000000011'), '', 'lead cannot write another team''s note');

select * from finish();
rollback;
