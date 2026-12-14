# Phase 3 — New Stories, Schedule, Story Codes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move the เรื่องเปิดใหม่ and กำหนดการเปิดเรื่อง tabs to the new site:
- ticks per person;
- split with person rotation;
- promote to a recurring story;
- the four schedule statuses with countdown;
- send to new story;
- next running number.

The DB also guarantees that a story number is never used by two unrelated stories.

**Architecture:**
- New tables `schedule_entries`, `new_stories`, `new_story_ticks` and `team_notes` get RLS.
- Every code-bearing table (`stories`, `new_stories`, `schedule_entries`) gets a `chain_id` and a generated `code_keys text[]`.
- A trigger takes an advisory lock per key and rejects any key already held by a row of a different chain. A chain is schedule → new story → recurring story.
- Cross-team needs (next number, duplicate preview, calendar tray) go through `security definer` RPCs that return only the needed fields.
- Pure rules live in `src/lib/newstory/`. Pages are thin. Realtime invalidates caches.

**Tech Stack:** Same as phase 2: Vite, React 19, TS strict, TanStack Query v5, Tailwind v4 + shadcn base-nova (@base-ui/react), supabase-js v2, Vitest (jsdom, globals off), and pgTAP via `npx supabase test db`.

**Spec:** `docs/superpowers/specs/2026-12-14-new-team-site-design.md`. Relevant sections:
- §5 permissions;
- §7 `new_stories`, `new_story_ticks`, `schedule_entries`, `team_notes`;
- §8.1 the new-story and schedule bullets;
- §8.2 code uniqueness and split RPC.

**Legacy reference:** `docs/superpowers/reference/phase3-legacy-behaviors.md`, cited as **Ref §N**. Copy the strings and rules verbatim unless this plan overrides them. The phase-2 reference is cited as **P2 Ref §N**.

## Global Constraints

Everything in the phase-2 plan's Global Constraints still holds: repo and secrets, migration rules, permission messages, roles, time model, day names, look, tests and commits. See `docs/superpowers/plans/2026-12-15-phase2-core-work.md` §Global Constraints. Additions and overrides:

**Migrations**
- New files are `supabase/migrations/20261216000*_*.sql`.
- The 20261214/20261215 migrations are in production. Never edit them.
- `stories` changes (adding `chain_id`, `code_keys`, the claim trigger) go in the new migration with `alter table`.

**Code uniqueness (user decision, 2026-12-16): block duplicates except within the same chain. No override.**
- A *code key* is computed from a code:
  - Trim and lowercase it.
  - For each series in `CODE_SERIES = ['18','11']`, every match of `(?:^|-)<series>-(\d+)(?!\d)` yields `s:<series>-<n>`. The number has its leading zeros removed (`18-07` → `s:18-7`).
  - If no series matched and the code is non-empty, the single key is `c:<normalized code>`.
  - An empty code has no keys.
- A row may hold a key only if no other row with a *different* `chain_id` holds it, in any of the three tables. Soft-deleted rows still hold their keys, so a deleted number is never reused (legacy history behaviour, Ref §8.2).
- The violation message is exactly `รหัสนี้มีอยู่แล้ว`, with SQLSTATE `23505`. The phase-2 api already toasts this.
- `chain_id` is set by the DB:
  - Inserts get a fresh one unless a trusted RPC passes one in.
  - It never changes after insert.
  - The two chain links are "schedule → new story" (`new_story_from_schedule`) and "new story → story" (`promote_new_story`).

**Roles for the new tables**
- `schedule_entries` belong to all teams. `team_id` is optional.
  - Every signed-in non-backup user reads them. Backup reads too.
  - Writers: admin; a lead of `team_id`; or, when `team_id` is null, any lead.
  - Members are read-only.
- `new_stories` follow `stories` rules:
  - Read: own teams; any lead; admin; backup.
  - Create, edit and delete: a lead of the team, or admin.
  - Ticks and split go through member RPCs. Any member of the card's team can tick for any member of that team and can save a split.
- `team_notes`: read and write by the team's lead or admin. Members read their own team's note.

**Copy**
- New messages, exactly:
  - `ใส่ตอนแรกและถึงตอนให้ถูก (ถึงตอน ≥ ตอนแรก)` for a bad split range from the RPC;
  - `เรื่องนี้อยู่ในงานประจำแล้ว` for promoting twice;
  - `ไม่มีสมาชิกในทีมนี้` for a tick or split on a person who is not in the card's team.
- Everything else comes from Ref.

**Time**
- Schedule countdown and `agoLabel` use the plain Bangkok calendar date or elapsed time. There is no 20:00 shift (Ref §7.4, §2), and this is documented in code.
- Never use local-time getters.

**Ruled out (legacy quirks dropped):**
- `new_stories.name`;
- a 0-member team counting as done;
- `rel` missing on links (use `safeUrl` + `rel="noopener noreferrer"`);
- undated opened entries sorting to the top (they sort last);
- the stat chip counting by `date` (use the next date).

## Review Focus

1. **Two people take the next number at once.**
   - Both open `+ เพิ่มกำหนดการ` with `18-29-`.
   - The second save must fail with `รหัสนี้มีอยู่แล้ว`, and the first must stay intact.
   - *Pinned in Task 1 pgTAP: two inserts of the same key in different chains, the second raises 23505.*
2. **The chain is legitimate, not forged.**
   - A lead inserting a story whose `chain_id` names another team's chain must not bypass uniqueness. The DB overwrites `chain_id` on direct inserts.
   - Changing `chain_id` by update must fail.
   - *Pinned in Task 1 pgTAP.*
3. **A member leaves after a split, or joins later.**
   - The departed person's episodes are still listed, marked `(ออกจากทีม)`, and nobody's share silently disappears.
   - A newly joined member gets no episodes and no crash.
   - The rotation pointer re-maps modulo the current rotation.
   - *Pinned in Task 3 split tests and the Task 6 dialog test.*
4. **Schedule countdown at the date boundary for a browser outside UTC+7.** At 23:30 Bangkok on the target date, the countdown still says `วันนี้` for a browser set to UTC−5. *Pinned in Task 3 schedule tests.*
5. **Promote with partial ticks, then the last person ticks.**
   - The card shows `✓ อยู่ในงานประจำแล้ว · รอ: …`.
   - After the last tick the card leaves the active list but stays in history with `→ งานประจำ <code>`.
   - Promoting twice raises `เรื่องนี้อยู่ในงานประจำแล้ว`.
   - *Pinned in Task 2 pgTAP and the Task 7 page test.*

---

## File Structure

```
supabase/migrations/20261216000100_newstory_schema.sql   tables, enums, chain_id + code_keys on 3 tables, claim trigger, audit, realtime, grants
supabase/migrations/20261216000200_newstory_rls_rpc.sql  policies, guard triggers, RPCs
supabase/tests/006_newstory_schema.test.sql
supabase/tests/007_newstory_rls_rpc.test.sql
supabase/seed.sql                         + fabricated schedule entries / new stories / ticks
src/lib/newstory/codes.ts       codeKeys, serialOf, splitCodeName, hasCode, CODE_SERIES
src/lib/newstory/split.ts       splitConf, splitOrderFrom, computeSplit, rotateOrder, splitText
src/lib/newstory/progress.ts    progress, group, agoLabel, historyStatus
src/lib/newstory/schedule.ts    bkkToday, daysUntil, nextDate, countdown, sort helpers, STATUS meta
src/features/newstory/types.ts  NewStory, ScheduleEntry, SerialInfo, CodeConflict, TrayItem
src/features/newstory/api.ts    queries, mutations, RPC wrappers, keys
src/features/newstory/NewStoriesPage.tsx (+ NewStoryCard, NewStoryDialog, SplitDialog, HistoryDialog)
src/features/newstory/useCodeCheck.ts   duplicate preview + confirm text
src/features/schedule/SchedulePage.tsx  (+ ScheduleDialog, SerialBar, TeamNoteBox, ScheduleActions)
src/features/calendar/CalendarPage.tsx  + new-story tray chips, drop = promote
src/features/work/components/StoryDialog.tsx  + promote mode
src/features/today/TodayPage.tsx        replace "มาในช่วงถัดไป" stub
src/features/all/AllStoriesPage.tsx     + new-story / schedule search results
```

---

### Task 1: Schema and code-key claims

**Files:**
- Create: `supabase/migrations/20261216000100_newstory_schema.sql`, `supabase/tests/006_newstory_schema.test.sql`
- Modify: `supabase/seed.sql` (append fabricated rows using the existing `@test.local` people)

**Interfaces:**
- Produces:
  - Enum `schedule_status` with values `planned | preparing | firstout | opened`.
  - Table `schedule_entries`: id, team_id uuid null → teams, code text not null default '', open_date date, first_date date, person_id uuid null → people, link text default '', note text default '', status schedule_status default 'planned', sent_to_new bool default false, chain_id uuid not null, code_keys text[] generated, legacy_id text unique, plus the standard columns.
  - Table `new_stories`: id, team_id not null, code not null default '', link, gdrive, days text[] default '{}', month_dates int[] default '{}', split jsonb null, promoted_story_id uuid null → stories, from_schedule_id uuid null → schedule_entries, done_at timestamptz null, chain_id, code_keys, legacy_id, plus the standard columns.
  - Table `new_story_ticks`: pk(new_story_id, person_id), ticked_at timestamptz default now().
  - Table `team_notes`: team_id pk → teams, text not null default '', updated_at, updated_by.
  - `stories.chain_id uuid not null default gen_random_uuid()` and `stories.code_keys` (generated).
  - Function `public.code_keys(text) returns text[] immutable` exactly per Global Constraints.
  - Trigger function `public.claim_code_keys()`, BEFORE INSERT OR UPDATE OF code, chain_id on all three tables.
  - Trigger function `public.set_chain_id()`, BEFORE INSERT: sets `chain_id := gen_random_uuid()` unless `current_setting('app.chain_ok', true) = 'on'`. BEFORE UPDATE: raises `แก้ได้เฉพาะแอดมิน` if `chain_id` changed.

- [ ] **Step 1: Write the failing pgTAP test `006_newstory_schema.test.sql`.** Assertions:
  - `code_keys('7-18-44')` = `{s:18-44}`.
  - `code_keys(' 3-18-030-ชื่อ ')` = `{s:18-30}`.
  - `code_keys('11-3-18-5')` = `{s:11-3,s:18-5}` (sorted).
  - `code_keys('ชื่อเรื่อง')` = `{c:ชื่อเรื่อง}`.
  - `code_keys('')` = `{}`.
  - `code_keys('18-27x')` = `{s:18-27}`.
  - `code_keys('118-2')` = `{c:118-2}`.
  - Insert a schedule entry `18-28-ก`, then a new story `18-28` in a fresh chain: `throws_ok` with `23505` and `รหัสนี้มีอยู่แล้ว`.
  - The same new story inserted inside `set_config('app.chain_ok','on',true)` with the schedule's `chain_id` succeeds (`lives_ok`).
  - A story `7-18-28` with a forged `chain_id` and no `app.chain_ok`: the inserted row's `chain_id` differs from the one passed, and the insert raises 23505.
  - `update stories set chain_id = gen_random_uuid()` raises.
  - A soft-deleted new story `18-40` still blocks a fresh `18-40` schedule entry.
  - `has_table` for the 4 tables; RLS enabled on each; `anon` has no table privileges.
  - The realtime publication includes `schedule_entries`, `new_stories`, `new_story_ticks`, `team_notes`.
  - An audit row is written on a `new_stories` insert. `audit_row` gets one extra branch: for `new_story_ticks` it derives `team_id` from `new_stories`.
- [ ] **Step 2: Run it and see it fail.** `npx supabase db reset` then `npx supabase test db`. Expected: 006 fails with missing relations/functions.
- [ ] **Step 3: Write the migration.**
  - The claim algorithm (the only non-obvious part):
    ```
    for k in NEW.code_keys (sorted):
      perform pg_advisory_xact_lock(hashtext('code:'||k));
      if exists (select 1 from stories where k = any(code_keys) and chain_id <> NEW.chain_id and id <> NEW.id)
         or exists (... new_stories ...) or exists (... schedule_entries ...)
      then raise exception 'รหัสนี้มีอยู่แล้ว' using errcode = '23505';
    ```
  - Add GIN indexes on `code_keys` for the three tables.
  - Redefine `audit_row()` with the new branch. Keep the signature and the revoke.
  - Grants per the phase-2 rules.
  - Keep `stories_code_live_uniq`.
- [ ] **Step 4: Run it and see it pass.** `npx supabase db reset && npx supabase test db`. Expected: all files pass, 001–005 unchanged.
- [ ] **Step 5: Commit.** `feat(db): new-story and schedule schema with chain-scoped code claims`

### Task 2: RLS and RPCs

**Files:**
- Create: `supabase/migrations/20261216000200_newstory_rls_rpc.sql`, `supabase/tests/007_newstory_rls_rpc.test.sql`
- Modify: `src/lib/database.types.ts` (regenerate with `npx supabase gen types typescript --local`)

**Interfaces** (all `security definer`, `set search_path = public`, permission check first):
- `can_work_on_new(p_id uuid) returns boolean`:
  - true when the card is live, the caller is not backup, and the caller is admin or `is_in_team(card.team_id)`;
  - revoked from authenticated.
- `set_new_story_tick(p_id uuid, p_person uuid, p_on boolean) returns timestamptz` (member):
  - Raises `ไม่มีสมาชิกในทีมนี้` if `p_person` is not a member of the card's team.
  - Idempotent insert or delete of the tick.
  - Then recomputes `done_at`: if every current member of the team has a tick, `done_at` becomes `coalesce(done_at, max(ticked_at))`; otherwise null.
  - Returns the new `done_at`.
- `split_rotation(p_team uuid) returns uuid[]`: the `splitConf.rotate` rule from Ref §4.1, over current members, excluding `split_last`. Not granted.
- `save_split(p_id uuid, p_from int, p_to int, p_order uuid[]) returns void` (member):
  - Validates `p_from >= 0`, `p_to >= p_from` and `p_to - p_from < 2000`; otherwise raises `ใส่ตอนแรกและถึงตอนให้ถูก (ถึงตอน ≥ ตอนแรก)`.
  - The order must be non-empty and distinct.
  - Sets `split = {from,to,order,at:now(),by:my_person_id()}`.
  - If the card had no split before, it advances `teams.split_next` per Ref §4.4, inside the same transaction with `select … for update` on the team row.
- `promote_new_story(p_id uuid, p_story jsonb) returns uuid` (lead of `p_story->>'team_id'`, or admin):
  - Raises `เรื่องนี้อยู่ในงานประจำแล้ว` if `promoted_story_id` points at a live story.
  - Inserts into `stories` from `jsonb_populate_record` restricted to the StoryInput columns, under `app.chain_ok` with the card's `chain_id`.
  - Sets `promoted_story_id`.
  - Returns the story id.
- `new_story_from_schedule(p_schedule uuid, p_new jsonb) returns uuid` (lead of `p_new->>'team_id'`, or admin): inserts a new story with `from_schedule_id` and the schedule `chain_id`, then sets `sent_to_new = true`.
- `schedule_mark(p_id uuid, p_status schedule_status) returns void` (schedule writer):
  - `firstout` sets `first_date` to the Bangkok today when it is null.
  - `opened` sets `open_date` the same way.
- `next_serials() returns table(series text, max_serial int, reserved int[])` (any signed-in user, including backup):
  - Considers every row of the 3 tables, including soft-deleted ones.
  - `reserved` is the sorted distinct serials of live schedule entries whose status is not `opened`.
- `code_conflicts(p_code text, p_chain uuid default null) returns table(kind text, code text, team_name text)` (any signed-in user):
  - Returns live and deleted rows of other chains that share a key, at most 6.
  - `kind` ∈ `story | new | schedule`.
- `new_story_tray() returns table(id uuid, code text, team_id uuid, team_name text, days text[], month_dates int[])` (any non-backup signed-in user):
  - Returns live, unpromoted cards whose code passes `hasCode` and does not start with `0-` (Ref §5.4).
- Policies per Global Constraints.
- Direct `update` of `split`, `done_at`, `promoted_story_id`, `chain_id` and `sent_to_new` is rejected by a guard trigger unless the caller is admin or inside the RPC. Use a `app.rpc` local setting, like `app.chain_ok`.

- [ ] **Step 1: Write the failing pgTAP test `007_newstory_rls_rpc.test.sql`.** Define `act_as` as in 005. Assertions:
  - A member ticks for a teammate: ok, and `done_at` gets set when everyone has ticked.
  - Unticking clears `done_at`.
  - Ticking a non-member gives `ไม่มีสมาชิกในทีมนี้`.
  - A member of another team gets `ไม่มีสิทธิ์ในทีมนี้`.
  - Backup gets `ไม่มีสิทธิ์ในทีมนี้`.
  - `save_split` with a bad range raises the message.
  - The first split advances `split_next` to the index after `order[0]`. A re-split does not advance it.
  - A member cannot `update new_stories set done_at = now()`: 0 rows or an error.
  - `promote_new_story` by a member gives `เฉพาะหัวหน้าทีม`. By a lead it returns an id whose story has the card's `chain_id`. A second call gives `เรื่องนี้อยู่ในงานประจำแล้ว`.
  - `new_story_from_schedule` sets `sent_to_new` and shares the chain.
  - A member cannot insert `schedule_entries`. A lead with null team can.
  - `next_serials()` counts a soft-deleted new story's serial.
  - `code_conflicts('7-18-28', <chain>)` excludes that chain.
  - `new_story_tray()` hides promoted cards and `0-` codes.
  - `team_notes`: a member of team 1 reads but cannot write; a lead writes.
- [ ] **Step 2: Run it and see it fail.** `npx supabase test db`.
- [ ] **Step 3: Write the migration.** Revoke and grant per the phase-2 rules. Then regenerate the types.
- [ ] **Step 4: Run it and see it pass.** `npx supabase db reset && npx supabase test db`, then `npm run typecheck`.
- [ ] **Step 5: Commit.** `feat(db): new-story/schedule RLS and member RPCs`

### Task 3: Pure rules

**Files:**
- Create: `src/lib/newstory/{codes,split,progress,schedule}.ts` with matching `*.test.ts`.

**Interfaces:**
- `codes.ts`:
  - `CODE_SERIES = ['18','11'] as const`
  - `codeKeys(code: string): string[]`, which mirrors SQL exactly
  - `serialOf(code: string, series: string): number | null`
  - `splitCodeName(code: string): { code: string; name: string }`, per Ref §5.2
  - `hasCode(code: string): boolean`, per Ref §5.4
- `split.ts`:
  - `splitConf(team: { members: {personId:string}[]; splitRotate: string[]; splitLast: string|null }): { rotate: string[]; last: string }`
  - `splitOrderFrom(first: number, rotate: string[], last: string): string[]`
  - `computeSplit(from: number, to: number, order: string[]): Record<string, number[]>`
  - `rotateOrder(order: string[], last: string): string[]`
  - `splitText(code: string, from: number, to: number, order: string[], nameOf: (id:string)=>string): string`, per Ref §4.5
  - `validRange(from: number, to: number): boolean`
- `progress.ts`:
  - `progress(memberIds: string[], ticked: Set<string>): { done: number; total: number; missing: string[] }`. A 0-member team gives `total 0`, which is NOT done.
  - `group(p): 'done'|'progress'|'none'`
  - `agoLabel(createdAt: string, now: Date): string`
  - `historyStatus(card): 'done'|'removed'|'active'`
- `schedule.ts`:
  - `bkkToday(now: Date): string`, the plain Bangkok calendar `YYYY-MM-DD`
  - `daysUntil(ymd: string, now: Date): number`
  - `nextDate(e: ScheduleEntry): string | null`
  - `countdown(e, now): { text: string; tone: 'overdue'|'today'|'soon'|'plain' } | null`
  - `byNextAsc` and `byOpenDesc` comparators, with undated entries last in both
  - `SCHEDULE_STATUS` meta: label plus colour, with the colours added to `src/lib/work/colors.ts`
  - `shortDate(iso)` = `D <TH_MON> <BE yy>`

- [ ] **Step 1: Write the failing tests.** Values come from Ref:
  - `computeSplit(0,9,['B','C','A','Z'])` → B `[0,4,8]`, C `[1,5,9]`, A `[2,6]`, Z `[3,7]`.
  - `splitOrderFrom(4,['A','B','C'],'Z')` → `['B','C','A','Z']`.
  - `splitConf`:
    - drops departed people from the rotation;
    - appends new members at the end;
    - empty `last` when `splitLast` is not a member;
    - `rotate = []` when there is only `last`.
  - `rotateOrder(['B','C','A','Z'],'Z')` → `['C','A','B','Z']`.
  - The `splitText` exact lines.
  - `validRange(1,0)` is false, and `validRange(0,2000)` is false.
  - `codeKeys` gives the same cases as the Task 1 pgTAP.
  - `splitCodeName('3-18-30-ชื่อเรื่อง')` → `{code:'3-18-30', name:'ชื่อเรื่อง'}`, and `splitCodeName('18-25')` → `{code:'18-25', name:''}`.
  - `hasCode('ชื่อ')` is false, and `hasCode('7-18-53')` is true.
  - `progress([], new Set())` is not done.
  - `agoLabel` gives `เพิ่มวันนี้`, `เพิ่มเมื่อวาน`, `เพิ่มเมื่อ 5 วันก่อน`, `เพิ่มเมื่อ 2 เดือนก่อน`.
  - **Review Focus 4:** with `TZ`-independent `now = 2026-12-20T16:30:00Z`, which is 23:30 Bangkok, `daysUntil('2026-12-20', now) === 0` and `countdown` gives `วันนี้`. At `17:00Z`, which is Dec 21 00:00 Bangkok, it gives `เลยมา 1 วัน`.
  - `countdown` adds the `ตอนแรก ` / `ที่เหลือ ` prefixes.
  - `nextDate` uses `first_date` until `firstout`.
  - Opened entries return null.
- [ ] **Step 2: Run them and see them fail.** `npx vitest run src/lib/newstory`.
- [ ] **Step 3: Implement.** Use only `getUTC*` after a +7h shift.
- [ ] **Step 4: Run them and see them pass.**
- [ ] **Step 5: Commit.** `feat(newstory): pure rules for codes, split, progress, schedule`

### Task 4: Data layer

**Files:**
- Create: `src/features/newstory/{types,api}.ts`, `src/features/newstory/api.test.ts`
- Modify: `src/features/work/realtime.ts`. Add `schedule_entries → 'schedule'`, `new_stories → 'newStories'`, `new_story_ticks → 'newStories'` and `team_notes → 'teamNotes'`. `stories` must also invalidate `'newStories'`, because promoted state depends on it.

**Interfaces:**
- Types:
  - `NewStory { id; teamId; code; link; gdrive; days: DayName[]; monthDates: number[]; split: {from;to;order:string[];at;by}|null; promotedStoryId: string|null; promotedCode: string|null; fromScheduleId: string|null; doneAt: string|null; createdAt: string; deletedAt: string|null; chainId: string; ticks: Record<personId, tickedAt> }`
  - `ScheduleEntry { id; teamId: string|null; code; openDate: string|null; firstDate: string|null; personId: string|null; link; note; status: ScheduleStatus; sentToNew: boolean; chainId: string }`
- Queries:
  - `useNewStories(): UseQueryResult<NewStory[]>` returns live cards and also cards deleted in the last 365 days, for history. `promotedCode` is filled by a join on `stories(code)`.
  - `useSchedule(): UseQueryResult<ScheduleEntry[]>` returns live entries.
  - `useSerials(): UseQueryResult<SerialInfo[]>`
  - `useTeamNote(teamId: string|null): UseQueryResult<string>`
  - `useNewStoryTray(): UseQueryResult<TrayItem[]>`
- Mutations: each returns `boolean`, or `id | null`. Each toasts on failure through the phase-2 `fail` helper and invalidates the keys.
  - `createNewStory(input)`, `updateNewStory(id, patch)`, `deleteNewStory(id)`
  - `setTick(id, personId, on)`, `saveSplit(id, from, to, order)`
  - `promoteNewStory(id, storyInput)`, `newStoryFromSchedule(scheduleId, input)`
  - `createSchedule(input)`, `updateSchedule(id, patch)`, `deleteSchedule(id)`, `markSchedule(id, status)`
  - `saveTeamNote(teamId, text)`
  - `codeConflicts(code, chainId?) → CodeConflict[]`
- The new query keys go under `workKeys`-style prefixes `['newStories']`, `['schedule']`, `['serials']`, `['teamNotes', teamId]` and `['tray']`. Any code-changing mutation also invalidates `['serials']` and `['tray']`.

- [ ] **Step 1: Write the failing tests.** Mock supabase as in `src/features/work/api.test.ts`:
  - `setTick` calls `rpc('set_new_story_tick', {p_id, p_person, p_on})`.
  - `promoteNewStory` sends the snake_case story columns as `p_story`.
  - A 23505 error toasts `รหัสนี้มีอยู่แล้ว`.
  - `useNewStories` maps `new_story_ticks` rows into `ticks`.
  - `deleteNewStory` uses `.select()` and toasts `ไม่มีสิทธิ์` on 0 rows.
- [ ] **Step 2: Run them and see them fail.** `npx vitest run src/features/newstory`.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them and see them pass.**
- [ ] **Step 5: Commit.** `feat(newstory): data layer and realtime`

### Task 5: New stories page — list, ticks, form, history

**Files:**
- Create: `src/features/newstory/NewStoriesPage.tsx`, `NewStoryCard.tsx`, `NewStoryDialog.tsx`, `HistoryDialog.tsx`, `useCodeCheck.ts`, plus tests
- Modify: `src/App.tsx` to add the route `new`.

**Behaviour:**
- Ref §2, §3, §6 and §1.3, with these overrides:
  - Team scope = `prefs.viewTeamId`, like RecurringPage.
  - The `⭐ ที่ฉันยังไม่ติ๊ก (<me.person.name>)` chip shows only when `me.person` is set. Unlinked users see no chip; there is no "ตั้งชื่อก่อน".
  - The tick grid lists the current team members, plus any person in `split.order` who has left, rendered disabled with `(ออกจากทีม)`.
  - The undo bar is the phase-2 `useUndo` with label `ติ๊ก {person} "{code}"` / `เอาติ๊กออก {person} "{code}"`.
  - The `✎`, `✕`, `→ งานประจำ` and `+ เพิ่มเรื่องเปิดใหม่` controls show for lead or admin of the card's team only.
  - The `✂` control shows for members.
  - Backup sees no controls and disabled checkboxes.
- The active list is the live cards minus those with `promotedStoryId && doneAt`.
- History comes from the same query: every card, including deleted ones, with `historyStatus`.
- `useCodeCheck(code, chainId?) → Promise<boolean>`: before save, call `codeConflicts`.
  - If any come back, show an info dialog with the title `รหัสซ้ำ`.
  - Its body is the Ref §6.3 list (`{เลข 18-27 | รหัส "{code}"} มีอยู่แล้วใน…` plus up to 5 `• …` lines and `• …อีก N`). The `บันทึกต่อไหม?` line is replaced by `ใช้รหัสอื่น หรือแก้รายการเดิมก่อน`.
  - The only button is `ปิด`, and the hook resolves false. There is no override, because the DB would reject the save anyway.
  - Kind labels: `งานประจำ` / `เรื่องเปิดใหม่` / `กำหนดการ`. Other teams' rows add ` ({team_name})`.
- Delete: confirm `ลบเรื่องนี้? (ย้ายไปถังขยะ กู้คืนได้)` with the title `ลบเรื่อง`, then soft delete.

- [ ] **Step 1: Write the failing tests.**
  - The groups render in the order `🔧 กำลังทำ`, `⬜ ยังไม่เริ่ม`, `✅ เสร็จแล้ว`, and done is collapsed.
  - Clicking a teammate's checkbox calls `setTick(id, p2, true)` and the undo bar shows `ติ๊ก …`.
  - The ⭐ chip hides cards I have already ticked.
  - A member sees no `✎`/`✕`/`→ งานประจำ` but does see `✂`.
  - A departed split person shows `(ออกจากทีม)`.
  - Saving the form with an empty code toasts `กรุณาใส่รหัสหรือชื่อเรื่อง`.
  - A `codeConflicts` hit shows the `รหัสซ้ำ` dialog listing `• 7-18-28` and does not call `createNewStory` (only `ปิด` button).
  - The history dialog shows `→ งานประจำ 7-18-28` and `ลบ <date>` badges.
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Implement.** Reuse `ConfirmDialog`, `PromptDialog`, the day pills from StoryDialog (extract a shared `DayPicker` if it is not already shared), and `safeUrl`.
- [ ] **Step 4: Run them and see them pass.** `npx vitest run src/features/newstory`.
- [ ] **Step 5: Commit.** `feat(newstory): new stories page with ticks, form, history`

### Task 6: Split dialog

**Files:**
- Create: `src/features/newstory/SplitDialog.tsx`, `SplitDialog.test.tsx`

**Behaviour:**
- Ref §4.2–§4.6 verbatim copy.
- The draft order comes from `splitOrderFrom(team.splitNext, splitConf(team).rotate, last)`, where `team.splitNext` is read fresh with `queryClient.fetchQuery` when the dialog opens.
- An existing split loads its saved order as is, including any departed people (with the `(ออกจากทีม)` suffix).
- No rotation and no last person: toast `{teamName} ยังไม่มีสมาชิก — เพิ่มที่ ⚙️ จัดการทีม` and do not open.
- Reorder with ▲▼, `↻ สลับ`, and HTML5 drag of `⠿`.
- `📋 คัดลอก` uses `splitText`.
- `บันทึก` calls `saveSplit` and toasts `บันทึกการแบ่งตอนแล้ว`.

- [ ] **Step 1: Write the failing tests.**
  - Opening on a card with no split, team rotate `[A,B,C]`, last `Z` and `splitNext 1` gives preview rows in the order B, C, A, Z.
  - Typing `from 0`, `to 9` shows `ตอนที่ 0, 4, 8` for B.
  - `↻ สลับ` gives C first.
  - `บันทึก` calls `saveSplit(id, 0, 9, [C,A,B,Z])`.
  - `📋 คัดลอก` writes the exact `splitText`.
  - An invalid range toasts `ใส่ตอนแรกและถึงตอนให้ถูก (ถึงตอน ≥ ตอนแรก)` and does not call `saveSplit`.
- [ ] **Step 2–4: Red, implement, green.** `npx vitest run src/features/newstory/SplitDialog`.
- [ ] **Step 5: Commit.** `feat(newstory): split dialog with rotation`

### Task 7: Promote, calendar tray, Today

**Files:**
- Modify:
  - `src/features/work/components/StoryDialog.tsx`: add an optional `promote?: { newStoryId: string; title: string }` prop. When it is set, save calls `promoteNewStory` instead of `createStory`.
  - `src/features/newstory/NewStoryCard.tsx`: wire the `→ งานประจำ` button.
  - `src/features/calendar/CalendarPage.tsx`: tray chips from `useNewStoryTray`. A drop on a cell opens StoryDialog in promote mode, prefilled with person and day. A drop on `จบแล้ว` toasts the Ref §5.4 message.
  - `src/features/today/TodayPage.tsx`: the `เรื่องใหม่ที่ยังไม่ติ๊ก` section lists my team's cards where I am a member and have not ticked, each with a checkbox that calls `setTick`. Empty text: `ติ๊กครบแล้ว 🎉`.
- Prefill comes from Ref §5.2:
  - `splitCodeName` gives the code and the original name.
  - The days and month dates come from the card.
  - The person comes from the linked schedule entry's `personId` when that person is still a member of some team. The team is that person's team, otherwise the card's team.
  - The title is per Ref.
- Toasts after a successful promote are per Ref §5.3 (partial vs complete). They are chosen from the card's progress before the call.

- [ ] **Step 1: Write the failing tests.**
  - The promote button opens StoryDialog with the title `ย้ายเข้างานประจำ — เลือกวัน (คนทำจากกำหนดการ: <name>)` and code `3-18-30` / original name `ชื่อเรื่อง`.
  - Saving calls `promoteNewStory(cardId, {...})` and not `createStory`.
  - With one person missing, the toast reads `ย้ายเข้างานประจำแล้ว — การ์ดเรื่องเปิดใหม่รอ B ติ๊ก แล้วหายเอง`.
  - In the calendar, click-selecting a tray chip and then clicking cell (p1, พุธ) opens promote mode with days `['พุธ']`.
  - Today lists the unticked card, and clicking calls `setTick`.
- [ ] **Step 2–4: Red, implement, green.** `npx vitest run src/features/newstory src/features/calendar src/features/today`.
- [ ] **Step 5: Commit.** `feat(newstory): promote to recurring, calendar tray, today section`

### Task 8: Schedule page

**Files:**
- Create: `src/features/schedule/SchedulePage.tsx`, `ScheduleDialog.tsx`, `ScheduleActions.tsx`, `SerialBar.tsx`, `TeamNoteBox.tsx`, plus tests
- Modify: `src/App.tsx` to add the route `schedule`.

**Behaviour:** Ref §7 and §8, with these overrides:
- **Statuses and sort**
  - Countdown and sort use `src/lib/newstory/schedule.ts`.
  - The `opened` section keeps the 14-day window and its `ดูทั้งหมด (+N)` / `ซ่อนที่เก่ากว่า 14 วัน` toggle.
  - The `✓ ตอนแรกออก` and `✓ เปิดแล้ว` buttons call `markSchedule`.
- **Send to new**
  - `→ เรื่องเปิดใหม่` is offered for every non-sent entry: an override that fixes the quirk.
  - It opens `NewStoryDialog` prefilled per Ref §7.6. The team defaults to the person's team, otherwise the view team.
  - Save calls `newStoryFromSchedule`.
- **Running-number bar**
  - `SerialBar` reads `useSerials` and renders per Ref §8.3.
  - `{series}-{max+1} ＋` opens `ScheduleDialog` with the code `{series}-{max+1}-` and the cursor at the end.
- **Team note**
  - `TeamNoteBox` is shown in add mode for the team selected in the dialog.
  - The default text is empty: the legacy platform scratchpad default is dropped.
  - Edits are lead/admin only; everyone else sees it read-only.
- **Permissions**
  - Writers (admin or any lead) see `+ เพิ่มกำหนดการ`, `✎`, `✕` and the status buttons.
  - Members and backup see the page read-only.
- **Person select:** all people in all teams, grouped by team. A departed person stays shown.

- [ ] **Step 1: Write the failing tests.**
  - Upcoming entries sort by the next date, and undated ones go last.
  - An entry with `first_date` and status `planned` shows the date cell `ตอนแรก …` / `ที่เหลือ …` and only the `✓ ตอนแรกออก` button.
  - Clicking `✓ เปิดแล้ว` calls `markSchedule(id,'opened')`.
  - For serials `[{series:'18', max_serial:28, reserved:[27,28]}]` the bar shows `รหัสล่าสุด 18-28`, the button `18-29 ＋` and `จองไว้ยังไม่เปิด: 18-27, 18-28`. Clicking the button opens the dialog with code `18-29-`.
  - `→ เรื่องเปิดใหม่` saves through `newStoryFromSchedule`.
  - A sent entry shows `✓ อยู่ในเรื่องเปิดใหม่`.
  - A member sees no `+ เพิ่มกำหนดการ`.
  - Saving the note calls `saveTeamNote` and toasts `บันทึกโน้ตแล้ว`.
- [ ] **Step 2–4: Red, implement, green.** `npx vitest run src/features/schedule`.
- [ ] **Step 5: Commit.** `feat(schedule): schedule page with countdown, running number, team note`

### Task 9: Global search, polish, deploy

**Files:**
- Modify: `src/features/all/AllStoriesPage.tsx`. When the search is non-empty, add two result lists under the table:
  - `เรื่องเปิดใหม่ (N)`: code, team and status badge. Clicking goes to `/new`.
  - `กำหนดการ (N)`: code, open date and status. Clicking goes to `/schedule`.
  - Both match on code, case-insensitive.
- Modify: `README.md`, only if the deploy steps changed.

- [ ] **Step 1: Write the failing test.** `/all?q=18-28` shows `เรื่องเปิดใหม่ (1)` and `กำหนดการ (1)` sections with the matching codes.
- [ ] **Step 2–4: Red, implement, green.** Then run the full suite:
  - `npx vitest run`
  - `npm run typecheck`
  - `npm run lint`
  - `npm run build`
  - `npx supabase test db`
- [ ] **Step 5: Commit.** `feat(all): search new stories and schedule`
- [ ] **Step 6: Production (controller, with the user).** The steps are the same as phase 2:
  1. `npx supabase db push --remote --dry-run`. It must list exactly the two `20261216…` files.
  2. The user runs `npx supabase db push --remote`.
  3. Then `npm run deploy`, followed by a smoke test.
