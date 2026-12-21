begin;
create extension if not exists pgtap with schema extensions;
select plan(2);

-- API requests go through the authenticator role, which preloads pg_safeupdate: any DELETE or
-- UPDATE without a WHERE clause fails with "DELETE requires a WHERE clause". pgTAP runs as
-- postgres without it, so scan the function bodies instead. Comments are stripped first.
create temp table _fn_src as
select p.proname as fn, regexp_replace(lower(p.prosrc), '--[^\n]*', '', 'g') as src
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.prolang in (select oid from pg_language where lanname in ('plpgsql', 'sql'));

select is(
  (select array_agg(fn order by fn) from _fn_src
   where src ~ 'delete\s+from\s+[a-z_.]+(\s+(as\s+)?[a-z_]+)?\s*(returning|\)|;|$)'),
  null,
  'no function deletes without a WHERE clause');

select is(
  (select array_agg(distinct fn order by fn)
   from _fn_src, regexp_split_to_table(src, ';') as stmt
   where stmt ~ '(^|[^a-z_])update\s+[a-z_.]+(\s+[a-z_]+)?\s+set\s'
     and stmt !~ 'do\s+update\s+set'
     and stmt !~ '\swhere\s'),
  null,
  'no function updates without a WHERE clause');

select * from finish();
rollback;
