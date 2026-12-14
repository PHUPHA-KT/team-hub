# Phase 5 import notes (from the phase 3 final review)

These notes are for whoever writes the importer that brings the old site's data over. They list known blockers only; they are not a design.

## Code-key claims block a naive import
- The insert triggers on `stories`, `new_stories` and `schedule_entries` claim code keys per chain.
- A row whose code key is already held by a different chain is rejected with `23505 รหัสนี้มีอยู่แล้ว`. Soft-deleted rows count as holding their keys.
- **Upsert doesn't avoid this.** BEFORE INSERT triggers fire before ON CONFLICT is resolved, so `insert ... on conflict (legacy_id) do update` still raises 23505 on a re-run. Pick one of these:
  - set `app.chain_ok = 'on'` (transaction-local) and supply the existing `chain_id`;
  - update existing rows first, then insert only the missing ones;
  - disable the claim triggers inside the import transaction.
- **Legacy data reuses numbers across lists on purpose** (schedule → new story → recurring). It also has "save anyway" true duplicates. The importer must:
  - assign chains: group by `fromScheduleId` / `promotedId`, and possibly by serial;
  - resolve the true duplicates before inserting.
- Linking chains also covers the dropped legacy tray filter ("serial already in recurring"). The tray hides cards whose chain has a live story.

## Other
- `legacy_id` exists on `stories`, `new_stories` and `schedule_entries`.
- Ticks use a composite primary key. `team_notes` is keyed by team.
- The guard triggers skip when there is no JWT, which suits a service-side importer.
- Expect a large burst of `audit_log` rows.
- `new_stories.done_at` is only recomputed on a tick. The UI treats a promoted card as finished when every current member has ticked (`isFinished`), so imported cards don't need `done_at` to be exact.

## Read-only prod query: existing stories that share a code key
Run this before deploying phase 3 to size the cleanup. It inlines `code_keys()` for prod databases that don't have the function yet.

```sql
with c as (select id, code, lower(btrim(code)) n from public.stories where btrim(code) <> ''),
k as (
  select c.id, c.code, 's:'||s||'-'||coalesce(nullif(ltrim(m[1],'0'),''),'0') as key
  from c cross join unnest(array['18','11']) s
  cross join lateral regexp_matches(c.n, '(?:^|-)'||s||'-([0-9]+)(?![0-9])', 'g') m
  union all
  select c.id, c.code, 'c:'||c.n from c where c.n !~ '(?:^|-)(18|11)-[0-9]+(?![0-9])')
select key, count(distinct id) n, array_agg(code order by code) codes
from k group by key having count(distinct id) > 1 order by n desc;
```

Existing clashes do not break the migration, and they don't block edits that keep the same code.

## Phase 4 money tables

- `coin_usage.story_id`, `coin_usage.backlog_ep_id` and `income.story_id` have no `ON DELETE` action. The 30-day hard-delete job for stories (and backlog episodes) must delete or null the related money rows first, or an `ON DELETE` rule must be added. Decide this in phase 5.
- The importer should set `legacy_id`, `created_by` and `by_person` as `postgres` (no JWT, so the guards and column grants are skipped). Authenticated users cannot insert those columns.
