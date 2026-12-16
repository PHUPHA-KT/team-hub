-- Coin opening balance: an admin records the real balance per platform at a point in time.
-- From then on: remaining = opening_coins + coins bought after opening_at - coins used after opening_at.
-- The average baht/coin rate still uses every top-up, so team costs are unchanged.

alter table public.coin_platforms
  add column opening_coins numeric check (opening_coins >= 0),
  add column opening_at timestamptz,
  add constraint coin_platforms_opening_pair check ((opening_coins is null) = (opening_at is null));

-- Only through set_coin_opening (the server stamps the time); no column grant for direct updates.

create function public.set_coin_opening(p_platform text, p_coins numeric) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'เฉพาะแอดมิน' using errcode = 'P0001';
  end if;
  if p_coins is not null and (p_coins < 0 or p_coins <> trunc(p_coins)) then
    raise exception 'จำนวนเหรียญต้องเป็นจำนวนเต็มไม่ติดลบ' using errcode = 'P0001';
  end if;
  update public.coin_platforms
     set opening_coins = p_coins,
         opening_at = case when p_coins is null then null else now() end,
         updated_at = now()
   where key = p_platform;
  if not found then
    raise exception 'ไม่พบเว็บ %', p_platform using errcode = 'P0001';
  end if;
end;
$$;

revoke all on function public.set_coin_opening(text, numeric) from public, anon;
grant execute on function public.set_coin_opening(text, numeric) to authenticated;

-- Usage counts only rows logged after the platform's opening balance was set.
create or replace function public.coin_platform_totals() returns table (platform text, used numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.is_admin() or public.is_backup() or public.is_lead_anywhere()) then
    raise exception 'เฉพาะหัวหน้าทีม' using errcode = 'P0001';
  end if;
  return query
    select cu.platform, sum(cu.coins)
    from public.coin_usage cu
    join public.coin_platforms p on p.key = cu.platform
    where cu.deleted_at is null
      and (p.opening_at is null or cu.created_at > p.opening_at)
    group by cu.platform;
end;
$$;
