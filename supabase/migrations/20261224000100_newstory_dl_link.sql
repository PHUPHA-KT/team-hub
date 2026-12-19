-- Download link for a new story's files (e.g. a file host), next to the source link and Drive.
alter table public.new_stories add column dl_link text not null default '';

-- Same as before, plus dl_link. p_new keys: team_id, code, link, gdrive, dl_link, days, month_dates.
create or replace function public.new_story_from_schedule(p_schedule uuid, p_new jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_team uuid;
  v_sched public.schedule_entries;
  v_r public.new_stories;
  v_id uuid;
begin
  begin
    v_team := (p_new ->> 'team_id')::uuid;
  exception when others then
    v_team := null;
  end;
  if v_team is null or public.is_backup() or not (public.is_admin() or public.is_lead_of(v_team)) then
    raise exception 'เฉพาะหัวหน้าทีม' using errcode = 'P0001';
  end if;
  select * into v_sched from public.schedule_entries where id = p_schedule and deleted_at is null for update;
  if not found then
    raise exception 'ไม่พบเรื่องนี้' using errcode = 'P0001';
  end if;
  if v_sched.sent_to_new then
    raise exception 'ส่งเข้าเรื่องเปิดใหม่แล้ว' using errcode = 'P0001';
  end if;

  v_r := jsonb_populate_record(null::public.new_stories, p_new);
  perform set_config('app.chain_ok', 'on', true);
  perform set_config('app.rpc', 'on', true);
  insert into public.new_stories (team_id, code, link, gdrive, dl_link, days, month_dates, from_schedule_id, chain_id)
  values (v_team, coalesce(v_r.code, ''), coalesce(v_r.link, ''), coalesce(v_r.gdrive, ''), coalesce(v_r.dl_link, ''),
          coalesce(nullif(v_r.days, '{}'), '{ไม่ระบุวัน}'), coalesce(v_r.month_dates, '{}'), p_schedule, v_sched.chain_id)
  returning id into v_id;
  perform set_config('app.chain_ok', '', true);
  update public.schedule_entries set sent_to_new = true where id = p_schedule;
  perform set_config('app.rpc', '', true);
  return v_id;
end;
$$;
