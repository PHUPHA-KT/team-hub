# Phase 5: Migrate, New Backup, Cutover — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move the old site's data and login accounts into the new Supabase project, give the new site a daily backup, a 30-day trash purge, and a one-way cutover switch.

**Architecture:** A Node tool (`tools/migrate`, run with `tsx`) reads the old `app_kv` rows (read-only) or an old backup file, turns them into one `ImportPayload` with pure, unit-tested functions, and sends it to an admin-only `import_legacy` RPC that wipes and reloads the work tables in one transaction. Accounts are copied DB-to-DB with `pg` (the user types both connection strings). A second tool (`tools/backup`) logs in as the `is_backup` account, dumps every table through a shared `dumpAll()` that the admin "ข้อมูล" tab also uses for JSON export, and records `backup_status` through an RPC; Windows Task Scheduler runs it daily and commits into the existing private backup repo. `pg_cron` runs `purge_trash()` nightly.

**Tech Stack:** Vite, React 19, TS strict, TanStack Query v5, supabase-js v2, Vitest, pgTAP (`npx supabase test db`), new devDeps `tsx` and `pg` (+ `@types/pg`).

**Spec:** `docs/superpowers/specs/2026-12-14-new-team-site-design.md` (§4 roles, §6 schema rules, §8.1 checklist, §9 migration, §10 phase 5). Data facts: `docs/superpowers/reference/phase5-legacy-data-shape.md` (field map, anomalies, open questions answered below). Blockers: `docs/superpowers/reference/phase5-import-notes.md`.

## Global Constraints

- Old project `xlmjtnfoacqhypieeitc`: **read only**. Only `GET`/`select` of global `app_kv` rows and `auth.users`/`auth.identities`. Never write, never touch the old repo `C:\Users\tanap\Desktop\เว็บทีมรอง`.
- Keys with prefix `stg_` are staging data: the importer refuses a source whose `appdata` came from a `stg_` key. Per-user `u:<uid>` rows are not imported.
- Passwords, DB connection strings and the backup account's credentials are typed by the user (hidden prompt or env var in their own terminal / gitignored file). Nothing secret is committed; no `service_role`/`sb_secret_` key anywhere. Real data, names, emails never go into the repo or tests — fixtures are fabricated (`<person-A>`-style values like `คนเอ`, `r_ex1`).
- Local data files live in gitignored `tools/migrate/.data/` and `tools/backup/backup.env`.
- `import_legacy` runs only for admins and refuses forever once `app_state.cutover_done` exists. Message: `ย้ายข้อมูลครั้งสุดท้ายไปแล้ว รันซ้ำไม่ได้`.
- Errors raised in SQL use `P0001` with Thai messages (project convention). Admin-only RPCs raise `เฉพาะแอดมิน`.
- Bangkok time: dates via the existing helpers (`weekStartOf`, `workDay`, `bkkToday`); never local getters.
- Backup warning chip: shown when the last backup is ≥ 36 hours old; hidden when there is no status row. Copy: `backup ล่าสุด {N} ชม.ก่อน` for < 48 h, else `backup ล่าสุด {N} วันก่อน` (floor).
- Trash purge: rows with `deleted_at < now() - interval '30 days'` in `stories`, `backlog_episodes`, `schedule_entries`, `new_stories`, `expenses`, `coin_usage`, `income`. `people` and `teams` are never purged. Schedule: `pg_cron` daily at `0 20 * * *` UTC (03:00 Bangkok), job name `purge-trash`.
- Backup output (in the backup repo dir from `BACKUP_REPO_DIR`): `team-hub/latest.json` and `team-hub/history/YYYY/YYYY-MM-DD.json` (Bangkok date), shape `{ backed_up_at, tables: { <table>: rows[] } }`. `audit_log` is not dumped.
- Code duplicates: no copy-paste between modules except within one feature chain; shared logic is imported (`codeKeys` from `src/lib/newstory/codes.ts`, `epKey` from `src/lib/work/episodes.ts`, `weekStartOf` from `src/lib/work/time.ts`, `selectAll` from `src/lib/supabaseQuery.ts`).
- Prod: never run `db push`, `db reset --linked`, `config push` against prod; the user pushes migrations. Do not create data on prod.

### Import rulings (binding; from the data-shape doc §8)

1. Team id not in `teams` → row skipped, listed in the report (`skipped`, reason `ไม่มีทีม <id>`).
2. Exact duplicate live story codes (`lower(btrim(code))`) → the first non-dropped story in array order keeps the code (else the first); each other one becomes `<code> (ซ้ำ N)` with N = 2, 3…; listed in `renamedCodes`.
3. History-only `new_story_history` records with a `promotedCode` → imported as finished `new_stories` (`done_at` = `doneAt`, `promoted_story_id` from the story with that exact code; ticks from `contribAt`).
4. Weekly status `week_start` = `app_kv.last_reset_week`; if absent, the export's `resetWeek`; else the current `weekStart()`. Warn (`สถานะเป็นของสัปดาห์ <date> ไม่ใช่สัปดาห์นี้`) when it differs from the current week. Date-type occurrences: every `dateStatus` entry, with its own Monday. Statuses of dropped stories and past `pauseUntil` are imported as-is.
5. Tick time: `contribAt[name]` → history `contribAt[name]` → history `doneAt` → card `createdAt` → import time.
6. People = `teams[].members` ∪ every name in `person`, `pendingOwners` values, `contrib`/`contribAt` keys, `split.order`, schedule `person`, `seasonCheckedBy`. "By"-style fields (`lcCheck.by`, `split.by`, `coin_usage.by`) only match existing names, else null + listed in `unmatchedNames`. `day_links_archive.by` → `saved_by_name` raw.
7. `schedule_note` → one `team_notes` row per imported team. Absent → nothing.
8. New memberships get role `member`; on re-run existing `(team, person)` rows keep their role. Admin sets leads in หลังบ้าน.
9. `coin_usage.storyId` not found → `story_id` null, row kept. `income.storyId` not found → skipped + reported. `income` duplicates per `(story, month)`: the last one in array order wins.
10. `new_stories.created_at` from `createdAt` (or history `createdAt`); other tables use `now()`.
11. After loading, unlinked people get `user_id` from the one `auth.users` row whose `raw_user_meta_data->>'name'` equals `people.name` (skip when 0 or >1 match).

## Review Focus

1. **Re-running the import** (dev rehearsals) must give the same counts, keep `people.id`/`teams.id`, `people.user_id` links and roles, and leave no duplicates → pgTAP "second run is identical" (Task 2).
2. **Final run is one-way**: `--final` asks the user to type `CUTOVER`; after it, every `import_legacy` call fails with the cutover message → pgTAP + CLI test (Tasks 2, 5).
3. **Stale or partial source**: an export-format file (no `split_next*`/`schedule_note`/`last_reset_week`) or a `stg_` source → export accepted with warnings, `stg_` refused; stale `last_reset_week` warns → transform tests (Task 3).
4. **Backup failure must not look like success**: login failure, a table error or zero tables → exit code 1, no file overwritten, `record_backup` not called (so the chip turns red after 36 h) → backup tests (Task 7).
5. **Purge vs. foreign keys**: a 31-day-deleted story with status, backlog, coin usage, income and a promoted new-story card purges without FK errors; a 29-day one stays → pgTAP (Task 1).

---

### Task 1: Ops schema — app state, backup status, FK actions, trash purge

**Files:**
- Create: `supabase/migrations/20261218000100_ops.sql`
- Test: `supabase/tests/011_ops.test.sql`
- Modify: `supabase/seed.sql` (nothing secret; only if a fixture row is needed), `src/lib/database.types.ts` (regenerate: `npx supabase gen types typescript --local > src/lib/database.types.ts`)

**Interfaces:**
- Produces:
  - `public.app_state(key text primary key, value jsonb not null, updated_at timestamptz default now())`; RLS select for admin or `is_backup()`; no client writes (RPCs write).
  - `public.backup_status(id boolean primary key default true check (id), at timestamptz not null, counts jsonb not null)`; select for every authenticated user.
  - `record_backup(p_counts jsonb) returns void` — `is_backup()` only, else `เฉพาะบัญชี backup`; upserts the single row with `at = now()`.
  - `admin_set_backup(p_user uuid, p_on boolean) returns void` — admin only; sets `profiles.is_backup`; refuses `p_on` for an admin account (`บัญชีแอดมินเป็น backup ไม่ได้`).
  - `purge_trash() returns jsonb` — security definer, execute revoked from `public, anon, authenticated`; deletes per the Global Constraints list (children first) and returns `{table: deleted_count}`.
  - FK changes: `coin_usage.story_id` and `coin_usage.backlog_ep_id` → `on delete set null`; `income.story_id` → `on delete cascade`; `new_stories.promoted_story_id` and `new_stories.from_schedule_id` → `on delete set null`.
  - `create extension if not exists pg_cron;` and `cron.schedule('purge-trash', '0 20 * * *', 'select public.purge_trash()')`.

- [ ] **Step 1: Write the failing pgTAP file `011_ops.test.sql`** with these assertions:
  - `record_backup('{"stories":3}')` as a backup user → `backup_status.counts->>'stories' = '3'`; as admin and as lead → throws `P0001`.
  - Any authenticated user can `select at from backup_status`; anon cannot.
  - `admin_set_backup(<member uid>, true)` as admin → `profiles.is_backup` true; as lead → throws; on an admin account → throws with `บัญชีแอดมินเป็น backup ไม่ได้`.
  - A story soft-deleted 31 days ago that has a `story_status` row, a `backlog_episodes` row, a `coin_usage` row (with `backlog_ep_id`), an `income` row and a `new_stories` row pointing at it via `promoted_story_id` → `purge_trash()` succeeds, the story, status, backlog and income rows are gone, the live coin_usage row stays with `story_id` and `backlog_ep_id` null, the new story's `promoted_story_id` is null.
  - A story deleted 29 days ago and a soft-deleted person 40 days ago both survive.
  - `authenticated` cannot execute `purge_trash()` (`throws_ok … '42501'`).
  - `select count(*) from cron.job where jobname = 'purge-trash' and schedule = '0 20 * * *'` = 1.
  - `app_state` is not readable by a lead; readable by the backup user.
- [ ] **Step 2: Run** `npx supabase db reset && npx supabase test db` — Expected: 011 FAILS (missing objects), 001–010 pass.
- [ ] **Step 3: Write the migration** with the objects in Interfaces. FK changes: drop and re-add the named constraints (look up the generated names in the earlier migrations). Grants: `revoke all … from public, anon`; `grant execute` to `authenticated` for `record_backup`, `admin_set_backup`.
- [ ] **Step 4: Run** `npx supabase db reset && npx supabase test db` — Expected: all 11 files pass. Regenerate `database.types.ts`; `npm run typecheck` clean.
- [ ] **Step 5: Commit** `feat(db): app state, backup status, FK actions and nightly trash purge`.

### Task 2: `import_legacy` RPC

**Files:**
- Create: `supabase/migrations/20261218000200_import_legacy.sql`
- Test: `supabase/tests/012_import_legacy.test.sql`
- Modify: `src/lib/database.types.ts` (regenerate)

**Interfaces:**
- Consumes: `app_state` (Task 1).
- Produces: `import_legacy(p jsonb, p_final boolean default false) returns jsonb` — admin only; payload shape = `ImportPayload` (Task 3, keys camelCase exactly as defined there). Returns `{counts: {<table>: n}, linkedPeople: n}`; also writes `app_state['last_import'] = {at, final, counts}`; when `p_final` writes `app_state['cutover_done'] = {at}`.

Order inside the one transaction:
1. Guard admin; guard `cutover_done` absent.
2. Hard-delete all rows of: `story_status, backlog_episodes, coin_usage, income, new_story_ticks, new_stories, schedule_entries, stories, day_links, day_links_archive, team_notes, expenses`.
3. Upsert `teams` by `legacy_id` (name, sort) and `people` by `legacy_name` (name); clear `deleted_at` on matches. Insert missing `team_members` (role `member`), delete memberships of imported teams whose person is not in that team's `members`.
4. `perform set_config('app.chain_ok', 'on', true)`; insert stories, schedule, new stories with the payload's `chainId`; then status, backlog, ticks, notes, links, archive, expenses, coin usage, income, resolving names → `people.id` and legacy ids → new ids by join.
5. Set `teams.split_rotate/split_last/split_next` from the payload (names → ids).
6. Link people per Import ruling 11.
If an existing guard trigger rejects an admin insert that the payload needs (e.g. ticks for someone else, `created_by`), add a skip on `current_setting('app.importing', true) = 'on'` to that guard, set transaction-local by `import_legacy` only, and cover it in pgTAP.

- [ ] **Step 1: Write the failing pgTAP file** with a small fabricated payload (`jsonb` literal: 1 team with 2 members, 3 stories incl. one multi-day and one date-type, 2 backlog episodes with one foreign owner, 2 status rows, 1 schedule entry + 1 new story from it sharing a chain, 1 tick, 1 expense, 1 coin usage, 1 income, 1 day link, 1 archive, 1 team note) and assert:
  - lead calling it → throws `เฉพาะแอดมิน`.
  - after the admin call: counts per table equal the payload's; the schedule entry and new story share `chain_id`; `backlog_episodes.owner_person_id` set only for the foreign owner; `teams.split_next` equals the payload.
  - an auth user whose `raw_user_meta_data.name` equals a member name → that person's `user_id` is set; `linkedPeople = 1`.
  - **second run is identical**: run again → same counts, same `teams.id` and `people.id`, `user_id` still set; a role changed to `lead` between runs survives.
  - `p_final := true` → `app_state` has `cutover_done`; a third call throws `ย้ายข้อมูลครั้งสุดท้ายไปแล้ว รันซ้ำไม่ได้`.
  - a payload story whose code equals another chain's live code key → whole call fails and nothing changed (transaction rolled back).
- [ ] **Step 2: Run** `npx supabase db reset && npx supabase test db` — Expected: 012 fails.
- [ ] **Step 3: Implement the migration** (security definer, `set search_path = public`, `revoke … from public, anon`, `grant execute … to authenticated`). Use `jsonb_to_recordset` per collection.
- [ ] **Step 4: Run** the same command — Expected: 12 files pass; regenerate types; typecheck clean.
- [ ] **Step 5: Commit** `feat(db): admin-only import_legacy RPC with one-way cutover`.

### Task 3: Transform part A — source, teams, people, stories, status, backlog, chains

**Files:**
- Create: `tools/migrate/types.ts`, `tools/migrate/source.ts`, `tools/migrate/transform/core.ts`, `tools/migrate/transform/chains.ts`
- Test: `tools/migrate/source.test.ts`, `tools/migrate/transform/core.test.ts`, `tools/migrate/transform/chains.test.ts`
- Create: `tsconfig.tools.json` (extends node settings, `"paths": {"@/*": ["./src/*"]}`, `"include": ["tools"]`), add it to `tsconfig.json` references; add `"test": { include: ['src/**/*.test.{ts,tsx}', 'tools/**/*.test.ts'] }` to `vite.config.ts`; add `tools/migrate/.data/` and `tools/backup/backup.env` to `.gitignore`; devDeps `tsx`, `pg`, `@types/pg`.

**Interfaces:**
- Produces (`tools/migrate/types.ts`):
```ts
export type LegacySource = {
  appdata: Record<string, unknown>        // parsed appdata blob (collections are arrays)
  splitNext: Record<string, number>       // team legacy id -> index ('1' for key split_next)
  scheduleNote: string | null
  lastResetWeek: string | null            // YYYY-MM-DD
  format: 'raw' | 'export'
}
export type ImportPayload = {
  version: 1
  teams: { legacyId: string; name: string; sort: number; members: string[]; splitRotate: string[]; splitLast: string | null; splitNext: number }[]
  people: { name: string }[]
  stories: { legacyId: string; teamLegacyId: string; person: string | null; code: string; name: string; origName: string; link: string; gdrive: string; days: string[]; monthDates: number[]; monthDatesSince: string | null; lastEp: string | null; coinsPerEp: number | null; dropped: string | null; pauseUntil: string | null; lcCheckedAt: string | null; lcCheckedBy: string | null; lcFound: boolean; seasonCheckedAt: string | null; seasonCheckedBy: string | null; chainId: string }[]
  storyStatus: { storyLegacyId: string; weekStart: string; day: string; status: 'done' | 'skipped' | 'delayed' }[]
  backlog: { storyLegacyId: string; ep: string; owner: string | null }[]
  schedule: { legacyId: string; code: string; openDate: string | null; firstDate: string | null; person: string | null; status: string; link: string; note: string; sentToNew: boolean; chainId: string }[]
  newStories: { legacyId: string; teamLegacyId: string; code: string; link: string; gdrive: string; days: string[]; monthDates: number[]; createdAt: string | null; split: { from: number; to: number; order: string[]; at: string | null; by: string | null } | null; promotedStoryLegacyId: string | null; fromScheduleLegacyId: string | null; doneAt: string | null; chainId: string }[]
  ticks: { newStoryLegacyId: string; person: string; tickedAt: string }[]
  teamNotes: { teamLegacyId: string; text: string }[]
  dayLinks: { day: string; url: string; label: string; sort: number }[]
  dayLinksArchive: { savedAt: string; savedByName: string; links: { day: string; url: string; label: string }[] }[]
  expenses: { legacyId: string; platform: string; amount: number; date: string | null; note: string; coins: number | null; reimbursed: boolean }[]
  coinUsage: { legacyId: string; teamLegacyId: string; platform: string; coins: number; eps: string[]; storyLegacyId: string | null; date: string; note: string; byPerson: string | null; createdAt: string | null }[]
  income: { legacyId: string; teamLegacyId: string; storyLegacyId: string; month: string; amount: number; createdAt: string | null }[]
}
export type ImportReport = {
  counts: Record<string, number>
  warnings: string[]
  renamedCodes: { legacyId: string; from: string; to: string }[]
  skipped: { kind: string; legacyId: string; reason: string }[]
  unmatchedNames: { field: string; name: string; count: number }[]
}
```
- Produces functions:
  - `parseSource(json: unknown): LegacySource` (`source.ts`) — accepts the old backup raw shape `{keys:{<key>:{value}}}` and the export shape `{data:{…}, resetWeek?}`; throws `ไฟล์นี้เป็นข้อมูล staging (stg_) ห้ามย้าย` when only `stg_appdata` is present; throws `ไม่พบ appdata` when neither shape matches.
  - `buildTeamsAndPeople(src, report): Pick<ImportPayload,'teams'|'people'>`
  - `buildStories(src, now: Date, report): Pick<ImportPayload,'stories'|'storyStatus'|'backlog'>` (chainId left `''`; filled by `assignChains`)
  - `assignChains(p: ImportPayload, history: unknown[]): void` (`chains.ts`) — union-find over `codeKeys(code)` of stories, schedule and new stories plus `fromScheduleLegacyId`, `promotedStoryLegacyId`; one `crypto.randomUUID()` per component.

- [ ] **Step 1: Write failing tests** (fabricated fixtures only):
  - `parseSource`: raw shape with `split_next` `"2"` and `split_next_3` `"1"` → `splitNext` `{ '1': 2, '3': 1 }`, `format 'raw'`; export shape → `format 'export'`, `lastResetWeek` from `resetWeek`; raw with only `stg_appdata` → throws the staging message.
  - stories: multi-day `statusByDay {จันทร์:'done', พุธ:'pending'}` → one status row `{day:'จันทร์'}`; date-type `dateStatus {'2026-12-02':'done'}` → `weekStart '2026-11-30'`; single-day `status:'skipped'` → `weekStart` = `lastResetWeek`; `lastEp 9.5` → `'9.5'`, `12` → `'12'`; absent `team` → `teamLegacyId '1'`.
  - stale week: `lastResetWeek` ≠ `weekStart(now)` → warning contains `ไม่ใช่สัปดาห์นี้`.
  - duplicates: codes `'A-1'` (dropped, first) and `'a-1 '` (active, second) → the active one keeps `'a-1 '`, the dropped one becomes `'A-1 (ซ้ำ 2)'`, `renamedCodes.length === 1`.
  - backlog: `pendingOwners {'n:12':'คนบี'}` on a story of `คนเอ` → episode 12 owner `คนบี`, others null; owner equal to the story's person → null.
  - people: a `lcCheck.by` that is no member → `lcCheckedBy null` and listed in `unmatchedNames` with `field 'lcCheck.by'`; not added to `people`.
  - unknown team (`team: 2` with only team 1) → skipped with reason `ไม่มีทีม 2`.
  - chains: schedule `18-101` + new story `18-101` + story `18-101-ชื่อ` → one shared chainId; unrelated story → different chainId.
- [ ] **Step 2: Run** `npx vitest run tools/migrate` — Expected: FAIL (modules missing).
- [ ] **Step 3: Implement** per the field map in `phase5-legacy-data-shape.md` §5.1–5.4 and the Import rulings.
- [ ] **Step 4: Run** `npx vitest run tools/migrate && npm run typecheck` — Expected: PASS, clean.
- [ ] **Step 5: Commit** `feat(migrate): parse legacy source and build teams, people, stories`.

### Task 4: Transform part B — new stories, schedule, links, notes, money, report

**Files:**
- Create: `tools/migrate/transform/newstories.ts`, `tools/migrate/transform/misc.ts`, `tools/migrate/transform/index.ts`
- Test: `tools/migrate/transform/newstories.test.ts`, `tools/migrate/transform/misc.test.ts`, `tools/migrate/transform/index.test.ts`

**Interfaces:**
- Consumes: Task 3 types and functions.
- Produces: `buildPayload(src: LegacySource, now: Date): { payload: ImportPayload; report: ImportReport }` (`index.ts`) — calls every builder, then `assignChains`, then fills `report.counts` with the length of every payload array; `formatReport(report): string` (Thai, plain text, one section per non-empty list).

- [ ] **Step 1: Write failing tests:**
  - tick time chain: tick with `contribAt` → that time; without, history `contribAt` → that; without both, history `doneAt`; without all → `createdAt`; else `now.toISOString()`.
  - history-only record with `promotedCode` matching story `r1`'s code → a new story with `promotedStoryLegacyId 'r1'`, `doneAt` set.
  - `split.order` names map 1:1; `split.by` not a member → `null` + `unmatchedNames` field `split.by`.
  - schedule: `date ''` → `openDate null`; missing `status` → `'planned'`; absent `sentToNew` → `false`.
  - `scheduleNote 'โน้ต'` with 2 teams → 2 `teamNotes`; `null` → none.
  - day links keep array order as `sort` 0,1,2; archive `by` kept raw in `savedByName`.
  - expenses: `date ''` → null, absent `reimbursed` → false, absent `coins` → null.
  - coin usage with unknown `storyId` → kept, `storyLegacyId null`; income with unknown `storyId` → skipped `kind 'income'`; two income rows same story+month → only the last.
  - `buildPayload` on an export-format source → warning for each missing row: `ไม่มี split_next ในไฟล์`, `ไม่มี schedule_note ในไฟล์`, `ไม่มี last_reset_week ในไฟล์`.
  - `report.counts.stories` equals `payload.stories.length`.
- [ ] **Step 2: Run** `npx vitest run tools/migrate` — Expected: new tests FAIL.
- [ ] **Step 3: Implement** per `phase5-legacy-data-shape.md` §5.5–5.10 and the rulings.
- [ ] **Step 4: Run** `npx vitest run tools/migrate && npm run typecheck` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(migrate): build new stories, schedule, links, money and report`.

### Task 5: Migrate CLI — fetch, plan, import

**Files:**
- Create: `tools/migrate/cli.ts`, `tools/migrate/prompt.ts`, `tools/migrate/legacy.ts`, `tools/migrate/env.example`
- Test: `tools/migrate/cli.test.ts`, `tools/migrate/legacy.test.ts`
- Modify: `package.json` script `"migrate": "tsx --tsconfig tsconfig.tools.json tools/migrate/cli.ts"`

**Interfaces:**
- Consumes: `parseSource`, `buildPayload`, `formatReport` (Tasks 3–4); RPC `import_legacy` (Task 2).
- Produces:
  - `fetchLegacy(client: SupabaseClient): Promise<unknown>` (`legacy.ts`) — `select key, value, updated_at from app_kv where scope = 'global'` (paged with `selectAll`), returns the raw shape `{ fetched_at, keys: {<key>: {updated_at, value}} }` with JSON values parsed; never issues a write.
  - `runCli(argv: string[], io: CliIo): Promise<number>` (`cli.ts`) where `CliIo = { readFile, writeFile, prompt(q: string, hidden?: boolean): Promise<string>, print(s: string): void, connect(url: string, anonKey: string): SupabaseClient, now(): Date }`.
  - Commands: `fetch` (env `LEGACY_URL`, `LEGACY_ANON_KEY`; prompts email + hidden password; writes `tools/migrate/.data/legacy-raw.json`); `plan [file]` (default that file; writes `tools/migrate/.data/plan-report.txt`, prints it); `import [file] [--final]` (env `NEW_URL`, `NEW_ANON_KEY`; prompts admin email + hidden password; runs plan first and prints the report; asks `พิมพ์ yes เพื่อย้าย`; with `--final` asks `พิมพ์ CUTOVER เพื่อย้ายครั้งสุดท้าย (รันซ้ำไม่ได้อีก)`; calls `import_legacy`; prints counts). Env is read from `tools/migrate/.env` if present (gitignored via `.env*`), `env.example` lists the names with empty values.

- [ ] **Step 1: Write failing tests** with a fake `CliIo` and a fake client (records calls):
  - `plan` on a fixture file prints the report and writes `plan-report.txt`; never calls `connect`.
  - `import` with answer `no` → no RPC call, exit 1.
  - `import --final` with answer `yes` (not `CUTOVER`) → no RPC call; with `CUTOVER` → `rpc('import_legacy', { p: payload, p_final: true })`.
  - RPC error `ย้ายข้อมูลครั้งสุดท้ายไปแล้ว…` → printed, exit 1.
  - `fetchLegacy` with a fake client issues only `select` and parses JSON values; a non-JSON value (`schedule_note`) stays a string.
  - The password prompt is called with `hidden: true`.
- [ ] **Step 2: Run** `npx vitest run tools/migrate` — Expected: FAIL.
- [ ] **Step 3: Implement**; `prompt.ts` hides input by muting `readline` output.
- [ ] **Step 4: Run** `npx vitest run tools/migrate && npm run typecheck && npm run lint` — Expected: PASS. Then a local smoke run: `npm run migrate -- plan tools/migrate/fixtures/sample-raw.json` on a fabricated fixture committed with the tests → report printed.
- [ ] **Step 5: Commit** `feat(migrate): fetch, plan and import commands`.

### Task 6: Account copy (old → new project)

**Files:**
- Create: `tools/migrate/accounts.ts`
- Test: `tools/migrate/accounts.test.ts`
- Modify: `tools/migrate/cli.ts` (new command `accounts [--write]`)

**Interfaces:**
- Produces: `copyAccounts(oldDb: Queryable, newDb: Queryable, opts: { write: boolean }): Promise<{ toCopy: string[]; skippedExisting: string[]; copied: number }>` where `Queryable = { query(sql: string, params?: unknown[]): Promise<{ rows: any[] }> }` (a `pg.Client` fits).
- Behaviour: reads `auth.users` and `auth.identities` from old (select only); skips users whose id **or** email already exists in new; inserts only target columns that are not generated (`information_schema.columns where is_generated = 'NEVER'` and not identity-always), via `jsonb_populate_record`; one transaction on the new DB; without `write` only returns the lists. CLI reads `OLD_DB_URL` and `NEW_DB_URL` from the environment only (never from a file), prints the email list and counts, and with `--write` asks `พิมพ์ yes เพื่อคัดลอกบัญชี`. `profiles` rows come from the existing `handle_new_user` trigger.

- [ ] **Step 1: Write failing tests** with fake `Queryable`s:
  - old has users u1, u2; new has u2's email under another id → `toCopy ['u1 email']`, `skippedExisting` has u2's email.
  - `write: false` → no `insert` sent to new.
  - `write: true` → `begin`, inserts for user + identity of u1 only, `commit`; an insert error → `rollback` and rethrow.
  - the old DB receives only `select` statements.
  - generated columns from the fake `information_schema` result are left out of the insert column list.
- [ ] **Step 2: Run** `npx vitest run tools/migrate/accounts.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run tools/migrate && npm run typecheck` — Expected: PASS. Local check against the local DB as both ends is **not** required.
- [ ] **Step 5: Commit** `feat(migrate): copy login accounts from the old project`.

### Task 7: Daily backup tool + shared dump

**Files:**
- Create: `src/lib/backup/dump.ts`, `src/lib/backup/dump.test.ts`, `tools/backup/backup.ts`, `tools/backup/backup.test.ts`, `tools/backup/run-backup.ps1`, `tools/backup/backup.env.example`, `tools/backup/README.md`
- Modify: `package.json` script `"backup": "tsx --tsconfig tsconfig.tools.json tools/backup/backup.ts"`

**Interfaces:**
- Produces:
  - `BACKUP_TABLES: readonly string[]` — every `public` table except `audit_log` (18 from earlier migrations + `app_state`, `backup_status` = 20).
  - `dumpAll(client: SupabaseClient): Promise<{ backed_up_at: string; tables: Record<string, unknown[]> }>` (`src/lib/backup/dump.ts`) — `selectAll` per table ordered by primary key; any table error throws (no partial result).
  - `runBackup(env: BackupEnv, io: BackupIo): Promise<number>` (`tools/backup/backup.ts`) — env `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `BACKUP_EMAIL`, `BACKUP_PASSWORD`, `BACKUP_REPO_DIR`; signs in, `dumpAll`, writes to temp files then renames into `team-hub/latest.json` and `team-hub/history/YYYY/YYYY-MM-DD.json` (Bangkok date via `bkkToday`), then `rpc('record_backup', { p_counts })` with row counts per table; prints `OK <counts>`; returns 0. Any failure before the write → prints `FAIL <message>`, returns 1, nothing written, no RPC.
  - `run-backup.ps1`: loads `backup.env` beside it (gitignored), runs `npm run backup` from the repo, then in `BACKUP_REPO_DIR` `git add team-hub; git commit -m "team-hub backup <date>"; git pull --rebase; git push` (best effort), appends a line to `backup.log`, shows a Windows notification on failure — same pattern as the old tool.
  - `README.md` (Thai): create the backup account in Supabase Dashboard (Auto Confirm), mark it backup in หลังบ้าน › บัญชี, fill `backup.env`, run once by hand, then register the Task Scheduler job (`Register-ScheduledTask` command given in full, daily 12:00, run when missed) — the registration is done by the user or by Claude only after the user says yes.

- [ ] **Step 1: Write failing tests:**
  - `dumpAll` with a fake client: every table in `BACKUP_TABLES` requested, `audit_log` not; a table error → rejects.
  - `runBackup` success: writes both paths with `tables` and calls `record_backup` with `{ stories: n, … }`.
  - login error → returns 1, `writeFile` never called, no RPC.
  - `dumpAll` rejects → returns 1, existing `latest.json` untouched, no RPC.
  - history path for `now = 2026-12-31T17:30:00Z` is `team-hub/history/2027/2027-01-01.json`.
- [ ] **Step 2: Run** `npx vitest run src/lib/backup tools/backup` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same + `npm run typecheck && npm run lint` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(backup): daily backup tool for the new site`.

### Task 8: UI — backup chip, admin data tab, backup toggle, cutover runbook

**Files:**
- Create: `src/features/admin/data/DataPage.tsx`, `src/features/admin/data/DataPage.test.tsx`, `src/features/admin/data/api.ts`, `src/features/shell/BackupChip.tsx`, `src/features/shell/BackupChip.test.tsx`, `docs/cutover.md`
- Modify: `src/features/shell/TopBar.tsx` (render `BackupChip`), `src/features/admin/AdminLayout.tsx` (admin-only tab `{ to: '/admin/data', label: 'ข้อมูล' }`), `src/App.tsx` (route `data`), `src/features/admin/accounts/AccountsPage.tsx` + `api.ts` + test (backup toggle), `src/lib/realtime` map if it lists tables (add `backup_status`)

**Interfaces:**
- Consumes: `backup_status`, `app_state`, `admin_set_backup` (Task 1); `dumpAll` (Task 7).
- Produces:
  - `backupAgeLabel(at: string | null, now: Date): string | null` (in `BackupChip.tsx` or a small `src/lib/backup/age.ts`) — `null` when `at` is null or age < 36 h; else the Global Constraints copy.
  - `useBackupStatus()`, `useAppState()`, `useSetBackup()` in `admin/data/api.ts` / accounts `api.ts`.
  - DataPage (admin only): section `Backup` (last time in Bangkok `d MMM HH:mm`, counts table, or `ยังไม่เคย backup`); section `ย้ายข้อมูล` (`last_import.at`, final or rehearsal, counts; `สลับเว็บแล้วเมื่อ <date>` when `cutover_done`); button `ดาวน์โหลด JSON ทั้งหมด` → `dumpAll(supabase)` → file `team-hub-export-YYYYMMDD-HHmm.json` (Bangkok) via the same download helper style as `excel.ts` (revoke after 1000 ms).
  - AccountsPage: a `backup` switch per account (hidden for admin accounts) calling `admin_set_backup`.
  - `docs/cutover.md` (Thai checklist): rehearsal steps (`fetch` → `plan` → `import` locally and on prod, check counts, fix names); accounts copy (`accounts` then `accounts --write`); set leads in หลังบ้าน; cutover day (announce stop using the old site → `fetch` → `import --final` → check → announce new URL; old backup job's chip goes red after 36 h, harmless; anything written to the old site after `fetch` is not moved); backup setup per `tools/backup/README.md`; how to restore one table from a backup file (manual SQL, admin).

- [ ] **Step 1: Write failing tests:**
  - `backupAgeLabel(null, now)` → null; 35 h → null; 36 h → `backup ล่าสุด 36 ชม.ก่อน`; 47 h → `… 47 ชม.ก่อน`; 49 h → `backup ล่าสุด 2 วันก่อน`.
  - TopBar shows the chip when status is 40 h old, not when 2 h old.
  - DataPage: a lead is redirected (no tab, route guarded); admin sees counts and `สลับเว็บแล้วเมื่อ` when `cutover_done` exists; clicking the export button calls `dumpAll` and creates one download.
  - AccountsPage: toggling backup on a member account calls `admin_set_backup(user, true)`; no switch on an admin account.
- [ ] **Step 2: Run** `npx vitest run src/features/admin src/features/shell` — Expected: new tests FAIL.
- [ ] **Step 3: Implement**; write `docs/cutover.md`.
- [ ] **Step 4: Run** `npm test -- --run && npm run typecheck && npm run lint && npm run build` — Expected: all pass.
- [ ] **Step 5: Commit** `feat(admin): backup chip, data tab, backup toggle and cutover runbook`.
