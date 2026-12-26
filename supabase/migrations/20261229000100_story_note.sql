-- Free-text note on a recurring story, shown on the schedule grid.
-- Existing RLS covers it: the team reads, the lead or admin writes.
alter table public.stories add column note text not null default '';
