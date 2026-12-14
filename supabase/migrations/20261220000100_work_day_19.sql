-- The work day now rolls over at 19:00 Bangkok instead of 20:00: work day D runs D 19:00 -> D+1 18:59,
-- so work day = (Bangkok wall clock - 19h). Same signature, so existing grants and callers are kept.
create or replace function public.work_day_at(p_at timestamptz)
returns table (ymd date, week_start date, weekday text)
language sql immutable set search_path = public as $$
  with w as (select ((p_at at time zone 'Asia/Bangkok') - interval '19 hours') as t)
  select w.t::date,
         w.t::date - (extract(isodow from w.t)::int - 1),
         (array['จันทร์','อังคาร','พุธ','พฤหัสบดี','ศุกร์','เสาร์','อาทิตย์'])[extract(isodow from w.t)::int]
  from w
$$;
