-- Free episodes (e.g. specials): add_backlog can queue the work without charging coins.
-- Replaces the two-argument version; callers that omit p_free (older clients, missed_to_backlog) still charge.
drop function public.add_backlog(uuid, text[]);

create function public.add_backlog(p_story uuid, p_eps text[], p_free boolean default false) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_ep text;
  v_added int := 0;
  v_n int;
  v_id uuid;
begin
  perform public.assert_can_work(p_story);
  foreach v_ep in array coalesce(p_eps, '{}') loop
    v_ep := btrim(v_ep);
    continue when v_ep is null or v_ep = '';
    v_id := null;
    insert into public.backlog_episodes (story_id, ep, added_by)
    values (p_story, v_ep, auth.uid())
    on conflict (story_id, ep_key) where done_at is null and deleted_at is null do nothing
    returning id into v_id;
    get diagnostics v_n = row_count;
    v_added := v_added + v_n;
    if v_id is not null and not coalesce(p_free, false) then
      perform public.record_coin_use(p_story, v_id, v_ep);
    end if;
  end loop;
  return v_added;
end;
$$;

revoke all on function public.add_backlog(uuid, text[], boolean) from public, anon;
grant execute on function public.add_backlog(uuid, text[], boolean) to authenticated;
