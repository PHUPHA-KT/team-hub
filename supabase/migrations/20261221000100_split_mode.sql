-- Episode-split style: zigzag (round-robin, the original) or block (contiguous ranges).
-- Stored in new_stories.split ->> 'mode'; a split without it (older, imported) is zigzag.
drop function public.save_split(uuid, int, int, uuid[]);

-- Ref §4.4: validate, store the split, and advance teams.split_next only for a first-time split.
create function public.save_split(p_id uuid, p_from int, p_to int, p_order uuid[], p_mode text default 'zigzag') returns void
language plpgsql security definer set search_path = public as $$
declare
  v_team uuid;
  v_old jsonb;
  v_next int;
  v_rot uuid[];
  v_n int;
  v_used int;
  v_p uuid;
begin
  v_team := public.assert_can_work_new(p_id);
  if p_mode is null or p_mode not in ('zigzag', 'block') then
    raise exception 'รูปแบบแบ่งตอนไม่ถูกต้อง' using errcode = 'P0001';
  end if;
  if p_from is null or p_to is null or p_from < 0 or p_to < p_from or p_to - p_from >= 2000 then
    raise exception 'ใส่ตอนแรกและถึงตอนให้ถูก (ถึงตอน ≥ ตอนแรก)' using errcode = 'P0001';
  end if;
  if p_order is null or cardinality(p_order) = 0 or array_ndims(p_order) <> 1
     or (select count(distinct x) from unnest(p_order) x) <> cardinality(p_order)
     or exists (select 1 from unnest(p_order) x where x is null) then
    raise exception 'ใส่ลำดับคนให้ถูก' using errcode = 'P0001';
  end if;
  select n.split into v_old from public.new_stories n where n.id = p_id for update;
  -- Each person must be a current member, or already part of this card's saved order (someone who
  -- left after the first split stays in it).
  foreach v_p in array p_order loop
    if not exists (
         select 1 from public.team_members tm
         join public.people p on p.id = tm.person_id and p.deleted_at is null
         where tm.team_id = v_team and tm.person_id = v_p)
       and not (coalesce(v_old -> 'order', '[]'::jsonb) ? v_p::text) then
      raise exception 'ไม่มีสมาชิกในทีมนี้' using errcode = 'P0001';
    end if;
  end loop;

  perform set_config('app.rpc', 'on', true);
  update public.new_stories
  set split = jsonb_build_object('from', p_from, 'to', p_to, 'order', to_jsonb(p_order),
                                 'mode', p_mode, 'at', now(), 'by', public.my_person_id())
  where id = p_id;
  perform set_config('app.rpc', '', true);

  if v_old is null then
    select t.split_next into v_next from public.teams t where t.id = v_team for update;
    v_rot := public.split_rotation(v_team);
    v_n := greatest(coalesce(cardinality(v_rot), 0), 1);
    v_used := array_position(v_rot, p_order[1]);
    update public.teams
    set split_next = (case when v_used is null then ((coalesce(v_next, 0) % v_n) + v_n) % v_n else v_used - 1 end + 1) % v_n
    where id = v_team;
  end if;
end;
$$;

revoke all on function public.save_split(uuid, int, int, uuid[], text) from public, anon;
grant execute on function public.save_split(uuid, int, int, uuid[], text) to authenticated;
