-- Hosted Supabase loads pg_safeupdate for API requests, which rejects any DELETE without a
-- WHERE clause ("DELETE requires a WHERE clause"). archive_day_links cleared day_links with a
-- bare DELETE, so the archive button failed on prod while passing locally. Same body, plus
-- `where true` on the clearing delete.
create or replace function public.archive_day_links(p_by_name text) returns void
language plpgsql security definer set search_path = public as $$
declare v_name text;
begin
  if auth.uid() is null or public.is_backup()
     or not (public.is_admin() or public.my_person_id() is not null) then
    raise exception 'ไม่มีสิทธิ์ในทีมนี้' using errcode = 'P0001';
  end if;
  select coalesce(
           (select p.name from public.people p where p.id = public.my_person_id()),
           (select nullif(btrim(pr.display_name), '') from public.profiles pr where pr.user_id = auth.uid()),
           'แอดมิน')
    into v_name;
  -- delete + insert in one statement so links added concurrently are never dropped unarchived
  with d as (delete from public.day_links where true returning *)
  insert into public.day_links_archive (saved_at, saved_by, saved_by_name, links)
  select clock_timestamp(), auth.uid(), v_name,
         jsonb_agg(jsonb_build_object('day', d.day, 'url', d.url, 'label', d.label)
           order by array_position(array['จันทร์','อังคาร','พุธ','พฤหัสบดี','ศุกร์','เสาร์','อาทิตย์'], d.day), d.sort)
  from d
  having count(*) > 0; -- nothing to archive
  delete from public.day_links_archive
  where id in (
    select a.id from public.day_links_archive a order by a.saved_at desc, a.id offset 52
  );
end;
$$;
