# Phase 2 — Core Work Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Daily work runs on the new site: recurring stories with per-week status, backlog episodes, the งานประจำ page, calendar, daily download links, ทุกเรื่อง + LC check, and the "วันนี้ของฉัน" home page. Every permission is enforced in Postgres.

**Architecture:** Add normalized tables (`stories`, `story_status`, `backlog_episodes`, `day_links`, `day_links_archive`) with RLS. Leads write stories directly. Members act only through `security definer` RPCs that check team membership. The frontend keeps all date and episode rules in pure, unit-tested modules under `src/lib/work/`. Pages are thin. Realtime `postgres_changes` invalidates TanStack Query caches.

**Tech Stack:** Vite, React 19, TypeScript, TanStack Query v5, Tailwind v4 and shadcn (base-nova), supabase-js v2, Vitest with jsdom, and pgTAP via `npx supabase test db`.

**Spec:** `docs/superpowers/specs/2026-12-14-new-team-site-design.md` (§5 permissions, §7 tables, §8.1 checklist, §8.2 upgrades, §8.3 look)
**Legacy behaviour reference (exact Thai copy, rules, edge cases):** `docs/superpowers/reference/phase2-legacy-behaviors.md`. Cited below as **Ref §N**. When a task says "per Ref §N", copy the strings and rules from that section verbatim unless this plan overrides them.

## Global Constraints

- **Repo and secrets.**
  - The repo is public. Never add a `service_role` or secret key, real emails, or real team data. Seed and test data are fabricated only.
  - The old site, its Supabase project `xlmjtnfoacqhypieeitc`, and the old repo are never touched.
- **Migrations.**
  - Migrations are new files `supabase/migrations/20261215000*_*.sql`. Phase-1 migrations are already in production; never edit them.
  - Every new table: RLS enabled. Revoke all from anon. Grant only the needed privileges to `authenticated`. Revoke `truncate, references, trigger` from `authenticated`. Production has "auto-grant new tables" OFF, so explicit grants are required.
  - Every new `security definer` function: `set search_path = public`. Revoke execute from `public, anon`. Grant execute to `authenticated` only if it is callable from the app. The first statement checks permission and raises P0001 with a Thai message.
- **Permission messages.** Reuse the phase-1 messages: `เฉพาะแอดมิน`, `แก้ได้เฉพาะแอดมิน`. New messages, exactly:
  - `ไม่มีสิทธิ์ในทีมนี้` (caller is not a member or lead of the story's team)
  - `เฉพาะหัวหน้าทีม` (a member tries a lead-only action through an RPC)
  - `รหัสนี้มีอยู่แล้ว` (unique-code violation)
  - `ไม่พบเรื่องนี้` (unknown or deleted story)
- **Roles.**
  - admin: everything.
  - lead: full write on stories of teams they lead. Read-only on other teams' stories.
  - member: reads own teams' stories. Writes only through member RPCs.
  - backup: reads everything, writes nothing.
  - Day links are shared by all teams. Any non-backup signed-in user may add, edit, move, or delete them.
- **Time model (Ref §0).**
  - All day and week math is in Asia/Bangkok (fixed UTC+7, no DST).
  - The work day named D runs from D 20:00 to D+1 19:59.
  - The week starts Monday 20:00. `weekStart` is the Monday date `YYYY-MM-DD`.
  - Season-check month and LC day counts use the plain Bangkok calendar with no 20:00 shift.
- **Day names.** Thai strings exactly as in `DAY_ORDER` (Ref §1):
  - Weekdays: `จันทร์`, `อังคาร`, `พุธ`, `พฤหัสบดี`, `ศุกร์`, `เสาร์`, `อาทิตย์`
  - Others: `ตามวันที่`, `ไม่ระบุวัน`, `จบแล้ว`
- **Status values.** `pending | done | skipped | delayed`, labels `ยังไม่ทำ / ทำแล้ว / งด / เลื่อน`. `pending` is never stored; it is the absence of a `story_status` row.
- **Drop reasons.** `ended | lc | hiatus | finished`, labels per Ref §1.
- **Look (spec §8.3).**
  - Use theme tokens only (`bg-card`, `text-muted-foreground`, accent = primary). No hard-coded colours, except the legacy badge, status, and day-pill colour maps, which live in one file, `src/lib/work/colors.ts`.
  - Copy buttons `🔗` and `📋` sit at the far left of each row.
  - Open buttons sit at the right: `＋ ตอน`, `↗ ต้นทาง`, `📁 Drive`. When empty, show dashed `＋ ลิงก์` / `＋ Drive`. Then `⋯`.
- **Tests.** Vitest globals off (import from `vitest`). Mock Supabase at the module boundary like the phase-1 tests. pgTAP files each define their own `act_as(email)` helper inside the transaction (see `supabase/tests/002_rls.test.sql`).
- **Commits.** End each message with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Use the repo-local git identity (noreply email); never change git config.

## Review Focus

1. **The 20:00 day cut and Monday-20:00 week cut at boundaries.** At Mon 19:59 Bangkok the week and day are still the previous ones; at 20:00 they flip. A browser in another timezone must get the same answer. *Pinned in Task 3 tests.*
2. **A member forging writes.** Examples: updating `stories` directly, or calling a member RPC on a story of a team they are not in. Both must fail with `ไม่มีสิทธิ์ในทีมนี้` or 0 rows, and the backup account must fail everywhere. *Pinned in Task 2 pgTAP.*
3. **Concurrent edits.** Two people finish the same backlog episode, or add the same episode, at once. No duplicate live episode, and no error toast for the second finisher. *Pinned in Task 2 pgTAP (idempotent RPCs) and the Task 5 api tests.*
4. **By-date stories in short months.** A story with `monthDates [31]` in a 30-day month, or a story whose current occurrence is in the previous month, still gets the right occurrence, status key, and missed-row behaviour. *Pinned in Task 3 tests.*
5. **Changing the owner of a story with backlog.** The old owner's episodes stay attributed to them when chosen, workload counts follow the owner, and cancelling the dialog changes nothing. *Pinned in Task 3 and Task 8 tests.*

---

## File Structure

```
supabase/migrations/20261215000100_work_schema.sql   tables, indexes, audit hookup, realtime publication, grants
supabase/migrations/20261215000200_work_rls_rpc.sql  RLS policies, guard triggers, member RPCs, move-person RPC
supabase/tests/004_work_schema.test.sql
supabase/tests/005_work_rls_rpc.test.sql
supabase/seed.sql                                    + fabricated stories / backlog / day links
src/lib/work/time.ts        Bangkok work-day/week math, occurrences, pause, Thai date labels
src/lib/work/episodes.ts    parse/sort/key/label, isLaterEp, guessNextEp
src/lib/work/stories.ts     domain helpers over the Story type (days, display name, badges, filters, workload)
src/lib/work/colors.ts      legacy colour maps (status, drop, day pill, source badge, person colours)
src/lib/work/copied.ts      device-local weekly "copied" green state
src/features/work/types.ts  Story, StoryStatusMap, BacklogEp, DayLink, ArchiveSet
src/features/work/api.ts    queries + mutations (RPC wrappers), query keys
src/features/work/realtime.ts  useWorkRealtime()
src/features/work/undo.tsx  UndoProvider + useUndo()
src/features/work/components/*   shared row pieces (CopyButtons, OpenButtons, StatusControl, BacklogChips, LastEpBadge, SourceBadge, StoryMenu, dialogs)
src/features/recurring/RecurringPage.tsx (+ Filters, Strips, Workload, DayLinksBar, ArchiveDialog)
src/features/calendar/CalendarPage.tsx
src/features/all/AllStoriesPage.tsx
src/features/today/TodayPage.tsx (replace placeholder)
src/features/work/StoryHistoryDialog.tsx
```

---

### Task 1: Work schema

**Files:**
- Create: `supabase/migrations/20261215000100_work_schema.sql`, `supabase/tests/004_work_schema.test.sql`
- Modify: `supabase/seed.sql` (append fabricated fixtures after the existing ones; keep the empty-DB guard first)

**Interfaces — Produces (columns exactly):**
- `stories`:
  - Identity and owner: `id uuid pk default gen_random_uuid()`, `team_id uuid not null → teams`, `person_id uuid null → people`.
  - Names and links: `code text not null default ''`, `name text not null default ''`, `orig_name text not null default ''`, `link text not null default ''`, `gdrive text not null default ''`.
  - Days: `days text[] not null default '{ไม่ระบุวัน}'`, `month_dates int[] not null default '{}'`, `month_dates_since date null`.
  - Work fields: `last_ep text null`, `coins_per_ep numeric null check (> 0)`, `dropped text null check in ('ended','lc','hiatus','finished')`, `pause_until date null`.
  - Checks: `lc_checked_at timestamptz null`, `lc_checked_by uuid null → people`, `lc_found boolean not null default false`, `season_checked_at timestamptz null`, `season_checked_by uuid null → people`.
  - Housekeeping: `created_at timestamptz default now()`, `updated_at timestamptz default now()`, `created_by uuid default auth.uid()`, `deleted_at timestamptz null`, `legacy_id text unique null`.
  - Constraints:
    - name or orig_name must be non-blank.
    - `days` non-empty, and every element is in the 10 day names.
    - If any of `ตามวันที่`/`ไม่ระบุวัน`/`จบแล้ว` is present, it is the only element.
    - `month_dates` elements are between 1 and 31.
  - Unique index on `lower(btrim(code))` where `deleted_at is null and btrim(code) <> ''`.
- `story_status`:
  - Columns: `story_id uuid → stories on delete cascade`, `week_start date not null`, `day text not null`, `status text not null check in ('done','skipped','delayed')`, `set_by uuid default auth.uid()`, `set_at timestamptz default now()`.
  - Primary key `(story_id, week_start, day)`.
  - `day` is a weekday name (or `ไม่ระบุวัน`/`จบแล้ว`) keyed by the current `week_start`. For by-date stories, `day` is the occurrence date `YYYY-MM-DD` and `week_start` is the week start containing that date.
- `backlog_episodes`:
  - Columns: `id uuid pk`, `story_id uuid → stories on delete cascade`, `ep text not null check (length(btrim(ep)) between 1 and 30)`, `ep_key text not null`, `owner_person_id uuid null → people` (null = the story's current owner), `added_at`, `added_by uuid default auth.uid()`, `done_at timestamptz null`, `done_by uuid null`, `deleted_at timestamptz null`.
  - `ep_key` is computed by a trigger: `'n:'||canonical number` for numeric eps (`'12'`, `'9.5'`; strip trailing zeros), else `'s:'||lower(btrim(ep))`.
  - Unique `(story_id, ep_key)` where `done_at is null and deleted_at is null`.
- `day_links`: `id uuid pk`, `day text not null check in 7 weekday names`, `url text not null`, `label text not null default ''`, `sort double precision not null`, `created_at`, `created_by`, `updated_at`.
- `day_links_archive`: `id uuid pk`, `saved_at timestamptz default now()`, `saved_by uuid default auth.uid()`, `saved_by_name text not null default ''`, `links jsonb not null` (array of `{day,url,label}`).
- `audit_log`:
  - Add `story_id uuid null`, indexed.
  - `create or replace function audit_row()`:
    - Set `story_id` to NEW/OLD `id` for table `stories`.
    - Set it to the row's `story_id` for `story_status`/`backlog_episodes`.
    - For those two tables, resolve `team_id` from `stories.team_id`.
    - `story_status` row_id = `story_id:week_start:day`.
  - Attach the audit trigger to `stories`, `story_status`, `backlog_episodes`, `day_links`.
- `updated_at` trigger on `stories` and `day_links`.
- `alter publication supabase_realtime add table stories, story_status, backlog_episodes, day_links, day_links_archive`.

- [ ] **Step 1: Write failing pgTAP `004_work_schema.test.sql`:**
  - tables and columns exist (`has_column` for each listed column)
  - inserting a story with `days '{จันทร์,ไม่ระบุวัน}'` throws 23514
  - with `days '{ศุกร์จ}'` throws 23514
  - with blank name and orig_name throws 23514
  - two live stories with codes `'7-1'` and `' 7-1 '` → 23505; a soft-deleted duplicate is allowed
  - `ep_key` for `'12.0'` = `'n:12'`, for `'9.50'` = `'n:9.5'`, for `' พิเศษ '` = `'s:พิเศษ'`
  - a second live `'12'` on the same story → 23505; allowed after the first has `done_at`
  - a `story_status` insert with status `'pending'` → 23514
  - an audit row exists for a `backlog_episodes` insert, with `story_id` and `team_id` filled
  - `has_table_privilege('anon','public.stories','SELECT')` is false
  - `has_table_privilege('authenticated','public.stories','TRUNCATE')` is false
  - the 5 new tables are in `pg_publication_tables` for `supabase_realtime`
- [ ] **Step 2:** Run `npx supabase db reset && npx supabase test db`. Expected: 004 FAILs (relations missing); the others pass.
- [ ] **Step 3:** Write the migration. Grants for `authenticated`:
  - `select, insert, update, delete` on `stories`, `backlog_episodes`, `day_links`.
  - `select, insert, delete` on `story_status`.
  - `select, insert, delete` on `day_links_archive`.
  - RLS is enabled with **no policies yet**; Task 2 adds them.
- [ ] **Step 4:** Append seed fixtures. All names, codes, and links are fabricated; use `example.com` links. With users from the phase-1 seed:
  - ทีม1: 8 stories covering single-day, multi-day `{จันทร์,พฤหัสบดี}`, by-date `month_dates {8,18,28}`, `ไม่ระบุวัน`, `จบแล้ว` (one with code `0-…`), dropped with backlog, and paused until a future date.
  - ทีม2: 3 stories.
  - Backlog on 3 stories, including one with `owner_person_id` = another member.
  - 4 day links on 2 days.
- [ ] **Step 5:** Run `npx supabase db reset && npx supabase test db`. Expected: all files PASS.
- [ ] **Step 6:** Commit `feat(db): work schema — stories, status, backlog, day links`.

---

### Task 2: Work RLS, guards and RPCs

**Files:**
- Create: `supabase/migrations/20261215000200_work_rls_rpc.sql`, `supabase/tests/005_work_rls_rpc.test.sql`
- Modify: `src/lib/database.types.ts` (regenerate with `npx supabase gen types typescript --local > src/lib/database.types.ts` from Git Bash)

**Interfaces — Produces:**
- **Helper** `work_day_now() returns table(ymd date, week_start date, weekday text)`. It applies the Bangkok + 20h shift. `weekday` is the Thai name. It is used inside RPCs; also grant execute to authenticated.
- **`stories` policies:**
  - select: `is_admin() or is_backup() or is_in_team(team_id) or is_lead_anywhere()`.
  - insert/update/delete: `is_admin() or is_lead_of(team_id)`. Update `with check`: `is_admin() or is_lead_of(team_id)`, so a lead can move a story only to another team they lead.
- **Guard trigger `guard_stories` (before insert/update):**
  - `person_id` must be null or a live member of `team_id`; otherwise raise `คนนี้ไม่ได้อยู่ในทีมนี้`.
  - Keep `days`/`month_dates_since` consistent: setting `ตามวันที่` sets `month_dates_since` if null; leaving it clears `month_dates`/`month_dates_since`.
  - When `person_id` changes, `owner_person_id` rows equal to the new person become null.
- **`story_status`, `backlog_episodes`:**
  - select for anyone who can select the parent story.
  - Direct insert/update/delete for `is_admin()` or a lead of the story's team; members go through RPCs.
- **`day_links`:** select for all authenticated; insert/update/delete for `not is_backup()`.
- **`day_links_archive`:** select for all; delete for `not is_backup()`; insert only through the RPC.
- **Member RPCs.** All are `security definer`. Each one:
  - First checks `can_work_on(story_id)`: the story is live, and the caller is admin, or (in the story's team and not backup). Otherwise raise `ไม่มีสิทธิ์ในทีมนี้`; unknown or deleted → `ไม่พบเรื่องนี้`.
  - Returns void unless stated.
  - Is idempotent where noted.

  The RPCs:
  - `set_story_status(p_story uuid, p_key text, p_status text)`.
    - `p_key` is a weekday or `ไม่ระบุวัน`/`จบแล้ว`, keyed to the current week via `work_day_now().week_start`; or an occurrence date `YYYY-MM-DD` for by-date stories.
    - For a date key, the day-of-month must be in `month_dates` (or be clamped month-end per Ref §3), the date must be ≤ today's effective ymd and ≥ today − 100 days, and `week_start` is computed from that date.
    - `p_status 'pending'` deletes the row. Others upsert.
    - A weekday key must be in the story's `days`. Otherwise raise `วันนี้ไม่ได้อยู่ในรอบของเรื่องนี้`.
  - `add_backlog(p_story uuid, p_eps text[]) returns int`. Returns the count actually added. Skips keys already live. Text eps are trimmed; eps longer than 30 chars are rejected by the check. The client parses first.
  - `finish_backlog(p_ep uuid)`.
    - Sets `done_at = now()`, `done_by`. Idempotent: an already-done ep is a no-op.
    - Bumps `stories.last_ep` if the ep is numerically later (Ref §5 `isLaterEp`).
  - `unfinish_backlog(p_ep uuid)`: undo. Clears `done_at`/`done_by` if the caller is the one who finished it, or a lead or admin, and no live duplicate key exists. It does not lower `last_ep`; the client undo restores `last_ep` through `set_last_ep`.
  - `remove_backlog(p_ep uuid)`: "เพิ่มผิด". Sets `deleted_at`. Phase 4 will refund coins here.
  - `clear_backlog(p_story uuid)`: finishes all live eps and bumps `last_ep` to the max per Ref §5.
  - `missed_to_backlog(p_story uuid, p_key text, p_eps text[])`: `add_backlog` plus `set_story_status(p_key,'delayed')` in one transaction.
  - `set_story_links(p_story uuid, p_link text, p_gdrive text)`: null leaves a field unchanged.
  - `set_last_ep(p_story uuid, p_last_ep text)`: null or blank clears it.
  - `lc_check(p_story uuid, p_found boolean)`.
    - Sets `lc_checked_at = now()` and `lc_checked_by = my_person_id()`.
    - Sets `lc_found = p_found`.
    - When found, also sets `dropped = 'lc'`. **Ruling:** the LC path is the only way a member can drop.
    - Returns `jsonb` of the previous `{lc_checked_at, lc_checked_by, lc_found, dropped}` for undo.
  - `lc_undo(p_story uuid, p_prev jsonb)`: allowed only when the current `lc_checked_by = my_person_id()` and `lc_checked_at > now() - interval '10 minutes'`, or the caller is a lead or admin. Restores those 4 fields.
  - `season_check(p_story uuid)`: sets `season_checked_at = now()`, `season_checked_by = my_person_id()`.
  - `archive_day_links(p_by_name text)`. Allowed for `not is_backup()`. In one transaction:
    - insert a snapshot of all day links (ordered by day index, then sort) into the archive;
    - delete all `day_links`;
    - delete archive rows beyond the newest 52.
- **Lead RPC `move_person_team(p_person uuid, p_from uuid, p_to uuid)`.**
  - Allowed for admin, or a lead of both teams. Otherwise raise `เฉพาะหัวหน้าทีม`.
  - In one transaction: move the membership row (keeping the role `member`, or `lead` only if the caller is admin), then set `team_id = p_to` on live stories with `person_id = p_person and team_id = p_from`.
  - Applies spec §5. Backlog follows the story.

- [ ] **Step 1: Write failing pgTAP `005_work_rls_rpc.test.sql`** using seed users. Assertions:
  - **Story reads:**
    - member1 selects ทีม1 stories: count = seed count.
    - member1 selects ทีม2 stories: 0.
    - lead2 selects ทีม1 stories: >0 (read-only).
  - **Story writes:**
    - member1 `update stories set name='x'` affects 0 rows.
    - lead2 updating a ทีม1 story affects 0 rows.
    - lead1 updating own story works.
    - lead1 setting `person_id` to lead2's person → `คนนี้ไม่ได้อยู่ในทีมนี้`.
  - **Status:**
    - member1 `set_story_status(<ทีม1 story>,'จันทร์','done')` creates a row with the current `week_start`.
    - The same call with `'pending'` deletes it.
    - member1 on a ทีม2 story → `ไม่มีสิทธิ์ในทีมนี้`.
    - A weekday not in `days` → `วันนี้ไม่ได้อยู่ในรอบของเรื่องนี้`.
  - **Backlog:**
    - `add_backlog(story, '{12,12.0,พิเศษ}')` returns 2.
    - Calling it again returns 0.
    - `finish_backlog` twice: the second call is a no-op without error.
    - `last_ep` = '12' after finishing 12 when it was '11'.
    - Finishing `'พิเศษ'` does not change `last_ep`.
    - `remove_backlog` sets `deleted_at`.
    - `unfinish_backlog` by another member (not the finisher, not a lead) → `ไม่มีสิทธิ์ในทีมนี้`.
  - **Missed:** `missed_to_backlog` adds the ep and the status row `delayed` atomically.
  - **LC:** `lc_check(story,true)` by member1 sets `dropped='lc'` and returns the previous jsonb. `lc_undo` restores it.
  - **Backup account** (made as postgres in-test):
    - every RPC → `ไม่มีสิทธิ์ในทีมนี้`;
    - inserting into `day_links` fails;
    - selecting stories of both teams works.
  - **Day links:**
    - member1 inserts a `day_links` row OK and moves it to another day OK.
    - `archive_day_links` empties `day_links` and adds 1 archive row.
    - After 53 archives there are 52 rows.
  - **Move person:**
    - `move_person_team` by lead1 (not lead of ทีม2) → `เฉพาะหัวหน้าทีม`.
    - By admin: membership and that person's ทีม1 stories move to ทีม2.
  - **Time helper:** `work_day_now()` returns a `weekday` within the 7 names.
- [ ] **Step 2:** Run `npx supabase db reset && npx supabase test db`. Expected: 005 FAILs.
- [ ] **Step 3:** Write the migration (policies, guard, helpers, RPCs, grants).
- [ ] **Step 4:** Run `npx supabase db reset && npx supabase test db`. Expected: all PASS. Then regenerate types, then run `npm run typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(db): work RLS, guards and member RPCs`.

---

### Task 3: Pure work-domain library

**Files:**
- Create: `src/lib/work/time.ts`, `episodes.ts`, `stories.ts`, `colors.ts`, `copied.ts`, and tests `src/lib/work/*.test.ts`
- Create: `src/features/work/types.ts`

**Interfaces — Produces:**
```ts
// types.ts
export type DayName = 'จันทร์'|'อังคาร'|'พุธ'|'พฤหัสบดี'|'ศุกร์'|'เสาร์'|'อาทิตย์'|'ตามวันที่'|'ไม่ระบุวัน'|'จบแล้ว'
export type Status = 'pending'|'done'|'skipped'|'delayed'
export type DropReason = 'ended'|'lc'|'hiatus'|'finished'
export interface BacklogEp { id: string; ep: string; epKey: string; ownerPersonId: string|null }
export interface Story { id: string; teamId: string; personId: string|null; code: string; name: string; origName: string;
  days: DayName[]; monthDates: number[]; monthDatesSince: string|null; link: string; gdrive: string; lastEp: string|null;
  coinsPerEp: number|null; dropped: DropReason|null; pauseUntil: string|null; lcCheckedAt: string|null; lcCheckedBy: string|null;
  lcFound: boolean; seasonCheckedAt: string|null; seasonCheckedBy: string|null; backlog: BacklogEp[] }
export type StatusMap = Record<string /*storyId*/, Record<string /*day name or YMD*/, Exclude<Status,'pending'>>>
export interface DayLink { id: string; day: DayName; url: string; label: string; sort: number }
export interface ArchiveSet { id: string; savedAt: string; savedByName: string; links: { day: DayName; url: string; label: string }[] }
```
- `time.ts`:
  - `DAY_ORDER`, `WEEKDAYS`, `EXCLUSIVE_DAYS`.
  - `workDay(now?: Date): { ymd: string; weekdayIndex: number; weekday: DayName }`.
  - `weekStart(now?: Date): string`.
  - `weekStartOf(ymd: string): string`.
  - `dayHasPassed(day: DayName, now?)`.
  - `currentOccurrence(monthDates: number[], now?): string|null`.
  - `nextOccurrence(...)`.
  - `isDateToday(story, now?)`.
  - `dateOccPassed(story, now?)`.
  - `isPaused(pauseUntil, now?)`.
  - `bangkokMonthKey(now?)` — no shift.
  - `lcDaysAgo(at, now?)`.
  - `lcIsDue(at, now?)` — 30 days.
  - `thaiDateLabel(ymd, now?)`, `fmtShortDate(iso)`.
  - `TH_MON`, `TH_DOW` — per Ref §§0, 3, 8, 12.
- `episodes.ts`: `parseEpisodeInput(raw): string[]` (returns the canonical text of each token), `epKey(ep)`, `epLabel(ep)`, `sortEpisodes(eps)`, `isLaterEp(a, current)`, `guessNextEp(lastEp, eps)`. Per Ref §5 and §6.
- `stories.ts`:
  - Names and copy text: `displayName(s)`, `copyNameText(s)`, `nameMatches(s, q)`.
  - Days and status: `itemDays(s)`, `statusKey(s, day, now?)`, `dayStatus(s, day, statuses, now?)`.
  - Drop and links: `isEffectivelyDropped(s)`, `safeUrl(url)`, `sourceInfo(url): { label: string; known: boolean } | null`, `linkHostLabel(url)`.
  - Backlog ownership: `epOwner(s, ep)`, `pendingEpsByPerson(s): Record<personId, number>`, `isPersonInvolved(s, personId)`.
  - Counts and labels: `weekEpCount(s, now?)`, `monthDatesLabel(s)`.
  - `endCheckDue(s, now?)`, with ruling: a code starting `0-` is excluded.
  - `missedRows(stories, statuses, now?, personId?)`.
  - `workload(stories, peopleIds)`.
  - `filterStories(stories, f: RecurringFilter, now?)`.
  - All per Ref §§1-8.
  - **Overrides:**
    - `dayFilter` is ignored in dropped mode (Ref §14 quirk 2).
    - Workload uses *effective* drop, for consistency (quirk 4).
- `copied.ts`: `isCopied(storyId, field: 'link'|'name', rowDay, now?)` and `markCopied(...)`. localStorage key `copied_week` = `{ d: weekStart, k: string[] }`; it auto-resets when `d !== weekStart(now)`.

- [ ] **Step 1: Write failing tests**, all using explicit `Date` values built from UTC instants. Exact cases:
  - **Work day and week (`time.ts`):**
    - `workDay(2026-12-14T12:59Z)` (Mon 19:59 BKK) → weekday `อาทิตย์`, ymd `2026-12-13`.
    - `workDay(2026-12-14T13:00Z)` → `จันทร์`, `2026-12-14`.
    - `weekStart(2026-12-14T12:59Z)` = `2026-12-07`.
    - `weekStart(2026-12-14T13:00Z)` = `2026-12-14`.
  - **By-date occurrences:**
    - `currentOccurrence([31], now=2026-12-01T13:00Z)` → `2026-10-31`. November has 30 days, so its 31st is skipped.
    - `currentOccurrence([8,18,28], now=2026-12-14T13:00Z)` → `2026-12-08`.
    - `nextOccurrence` → `2026-12-18`.
  - **Missed rows:** for a single-day `จันทร์` story on Wed 21:00 with no status → one missed row; with `done` → none.
  - **Pause:** `isPaused('2026-12-15', 2026-12-15T12:00Z)` is true (still 14th effective); at `2026-12-15T13:00Z` it is false.
  - **Episodes (`episodes.ts`):**
    - `parseEpisodeInput('12 13, 9.5\nพิเศษ, 0, -3')` → `['12','13','9.5','พิเศษ']`.
    - `sortEpisodes(['พิเศษ','12','9.5'])` → `['9.5','12','พิเศษ']`.
    - `isLaterEp('12','11')` is true.
    - `isLaterEp('พิเศษ','11')` is false.
    - `guessNextEp('24',['25.5','พิเศษ'])` = `'26'`.
  - **Story helpers (`stories.ts`):**
    - `copyNameText({code:'7-18-44',name:'',origName:'원제'})` = `'7-18-44 · 원제'`.
    - `sourceInfo('https://www.lezhin.com/x')` = `{label:'LZ',known:true}`.
    - `sourceInfo('https://foo.co.kr/a')` = `{label:'foo',known:false}`.
    - `safeUrl('javascript:alert(1)')` = `'#'`.
    - `safeUrl('example.com/a')` = `'https://example.com/a'`.
  - **Backlog ownership:** `pendingEpsByPerson` with one foreign ep → counts split between owners. `workload` attributes the foreign ep to its old owner.
  - **Season check:** `endCheckDue` is false for code `'0-5'` and true for a `จบแล้ว` story never checked.
  - **Copied state:** set in week A, read in week B → false.
- [ ] **Step 2:** Run `npx vitest run src/lib/work`. Expected: FAIL (modules missing).
- [ ] **Step 3:** Implement. Bangkok wall time = `new Date(now.getTime() + 7*3600e3)` read with `getUTC*`. The effective time subtracts a further 20h. Never use local-time getters.
- [ ] **Step 4:** Run `npx vitest run src/lib/work`. Expected: PASS. Run `npm run typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(work): pure time, episode and story domain helpers`.

---

### Task 4: Work data layer, realtime, undo

**Files:**
- Create: `src/features/work/api.ts`, `realtime.ts`, `undo.tsx`, `api.test.ts`, `undo.test.tsx`
- Modify: `src/App.tsx` (wrap routes in `<UndoProvider>`), `src/features/shell/AppShell.tsx` (call `useWorkRealtime()` once)

**Interfaces — Produces:**
- **Query keys:** `workKeys = { stories: (teamId|'all') => ['stories', teamId], statuses: (weekStart) => ['story_status', weekStart], dayLinks: ['day_links'], archive: ['day_links_archive'] }`.
- **Queries:**
  - `useStories(teamId: string|null): UseQueryResult<Story[]>`.
    - One select: live stories with embedded live, undone `backlog_episodes`.
    - `null` = all visible.
    - Ordered by code.
  - `useStatuses(): UseQueryResult<StatusMap>`. Rows with `week_start = weekStart(now)` plus by-date rows whose `day` is ≥ 100 days ago.
  - `useDayLinks()`, `useArchive()`.
- **Mutations** — plain async functions returning `Promise<boolean>`. They toast the server `message` on error and invalidate the relevant keys. Exact names:
  - Status and backlog: `setStatus(storyId, key, status)`, `addBacklog(storyId, eps): Promise<number|null>`, `finishBacklog(epId)`, `unfinishBacklog(epId)`, `removeBacklog(epId)`, `clearBacklog(storyId)`, `missedToBacklog(storyId, key, eps)`.
  - Story fields (member RPCs): `setStoryLinks(storyId, {link?, gdrive?})`, `setLastEp(storyId, lastEp|null)`.
  - Checks: `lcCheck(storyId, found): Promise<LcPrev|null>`, `lcUndo(storyId, prev)`, `seasonCheck(storyId)`.
  - Lead writes (direct table):
    - `createStory(input: StoryInput): Promise<string|null>`, `updateStory(id, patch: Partial<StoryInput>)`, `deleteStory(id)` (soft), `restoreStory(id)`.
    - `dropStory(id, reason|null)`, `pauseStory(id, until|null)`.
    - `reassignStory(id, {personId, teamId, days, keepOldOwnerEps: boolean})`. Sets `owner_person_id` = old owner on that person's live eps when `keepOldOwnerEps`, then updates the story.
  - Day links: `addDayLink(day, url, label)`, `updateDayLink(id, {url,label})`, `deleteDayLink(id)`, `moveDayLink(id, day, beforeId|null)` (fractional `sort`), `archiveDayLinks(byName)`, `deleteArchive(id)`.
  - `StoryInput` = the editable fields of `Story` minus backlog/check fields.
  - Unique violation 23505 on `stories` → `รหัสนี้มีอยู่แล้ว`.
  - Writes that RLS can silently filter use `.select()`; an empty result → toast `เฉพาะหัวหน้าทีม`.
- **Realtime:** `useWorkRealtime()` subscribes to `postgres_changes` on the 5 tables and invalidates the matching keys. Unsubscribe on unmount.
- **Undo:**
  - `useUndo(): { offer(label: string, undo: () => Promise<unknown>): void }`.
  - Shows a bottom toast `<label>` with button `เลิกทำ` for 5000 ms.
  - A new offer replaces the old one.
  - On undo, success toasts `เลิกทำแล้ว`.

- [ ] **Step 1: Write failing tests:**
  - `setStatus` calls `rpc('set_story_status', {p_story, p_key, p_status})` and invalidates `['story_status']`.
  - `addBacklog` returns the RPC number.
  - `createStory` maps 23505 → toast `รหัสนี้มีอยู่แล้ว`.
  - `moveDayLink` between links with sort 1 and 2 sends sort 1.5.
  - `reassignStory(keepOldOwnerEps:true)` updates `backlog_episodes.owner_person_id` before the story.
  - `undo.test`:
    - `offer` then click `เลิกทำ` calls `undo` once.
    - After 5 s the button is gone (fake timers).
    - A second `offer` replaces the first.
- [ ] **Step 2:** Run `npx vitest run src/features/work`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npx vitest run`, `npm run typecheck`, `npm run lint`. Expected: PASS, 0 lint errors.
- [ ] **Step 5:** Commit `feat(work): data layer, realtime invalidation, undo`.

---

### Task 5: งานประจำ page — list, filters, rows, status

**Files:**
- Create:
  - `src/features/recurring/RecurringPage.tsx`, `RecurringFilters.tsx`
  - `src/features/work/components/StoryRow.tsx`, `CopyButtons.tsx`, `OpenButtons.tsx`, `StatusControl.tsx`, `SourceBadge.tsx`
  - test `src/features/recurring/RecurringPage.test.tsx`
- Modify: `src/App.tsx` (route `recurring`)

**Interfaces:**
- Consumes: Task 3 helpers, Task 4 hooks and mutations, `useMe`, `usePrefs` (`viewTeamId`, `autoToday`), `isLeadOf`.
- Produces: `<StoryRow story rowDay statuses me canLead onOpenBacklog onOpenMenu />`. It is reused by Tasks 7 and 9.

**Behaviour (per Ref §2, §3, §9; overrides noted):**
- **Toolbar and filters:**
  - Toolbar: search `ค้นหารหัสหรือชื่อเรื่อง...` (150 ms debounce, clear `ล้างคำค้น`). `+ เพิ่มเรื่อง` is lead-only and opens Task 7's dialog.
  - **Override:** there is no "รีเซ็ตสถานะ" button. Status is per week.
  - Filter rows per Ref §2:
    - `⭐ งานของฉัน (<name>)` uses `me.person`. It is hidden when there is no person; the `⚙️` picker is dropped.
    - `⚠️ งานค้างของฉัน (N)`.
    - `📥 ดูเรื่องดรอป/จบ` / `⬅ กลับงานปกติ`.
    - The red `⚠️ เฉพาะงานค้าง …` chip.
    - `📍 วันนี้อัตโนมัติ: เปิด/ปิด` (persists `user_prefs.auto_today`; toasts per Ref §2).
    - Day chips (`ทั้งหมด` + 10, today prefixed `📍 `).
    - Person chips (`ทั้งหมด` + members of the viewed team(s)).
  - The team scope is `prefs.viewTeamId`. Null = all of my teams; admin `ทุกทีม`.
  - Auto-today:
    - On mount, `dayFilter = workDay().weekday` when `autoToday`.
    - A 60 s interval moves the filter to the new day only while `dayFilter === lastAutoDay`.
- **Grouping:** sections per person per Ref §2, coloured headers using `colors.ts` person colours, header right `N เรื่อง · W ตอน/สัปดาห์`. Rows are sorted by `DAY_ORDER`.
- **Row** (left → right):
  - `CopyButtons` (`🔗` copy link / `📋` copy name). Green when `isCopied` this week for this row day. Toasts per Ref §9.
  - `SourceBadge`, `code · displayName` (or `(ไม่มีชื่อ)`), the multi-day badge `N วัน/สัปดาห์`, drop and pause badges, the orig-name line.
  - `LastEpBadge` and backlog chips come from Task 6 (render placeholders now via props).
  - Day pill.
  - Then `OpenButtons`: `＋ ตอน`, `↗ ต้นทาง` / dashed `＋ ลิงก์`, `📁 Drive` / dashed `＋ Drive`.
    - A dashed button prompts `ใส่ลิงก์ต้นทางของเรื่องนี้` / `ใส่ลิงก์ Google Drive ของเรื่องนี้` → `setStoryLinks`. This is allowed for members.
  - `StatusControl`, then `⋯`. `⋯` is shown to lead/admin only; members get no menu.
- **StatusControl:**
  - Main button toggles `done ↔ pending`; from skipped/delayed it goes to done.
  - `▾` menu lists the four statuses with `● ` on the current one.
  - A paused story shows `⏸ พัก`.
  - Every change offers undo with label `"<displayName||code>" → <label>`. The undo sets the previous status.
- **Empty states:** `ยังไม่มีเรื่องที่ดรอป/จบซีซั่น` / `ไม่พบเรื่องที่ตรงกับตัวกรอง`.
- **Linking:** a user with no linked person (admin) sees the team view without the "ของฉัน" chips.

- [ ] **Step 1: Write failing tests** with mocked api hooks returning seed-like fixtures:
  - Filtering by day `จันทร์` shows only Monday rows.
  - A multi-day story renders 2 rows with independent status buttons.
  - Clicking a status on the `พฤหัสบดี` row calls `setStatus(id,'พฤหัสบดี','done')`, and the undo toast appears.
  - `📋` writes `'7-1 · ชื่อ'` to `navigator.clipboard` (mock) and the button gets the copied class.
  - A member sees no `⋯` and no `+ เพิ่มเรื่อง`; a lead sees both.
  - A dropped story with backlog stays in the normal list with badge text containing `รอดรอป`. Without backlog it appears only in dropped mode, even when a day filter is set.
  - Auto-today on sets the day chip to the mocked `workDay().weekday`.
- [ ] **Step 2:** Run `npx vitest run src/features/recurring`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npx vitest run`, `npm run typecheck`, `npm run lint`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(recurring): story list, filters, copy/open buttons, status with undo`.

---

### Task 6: Backlog and last episode

**Files:**
- Create: `src/features/work/components/BacklogChips.tsx`, `BacklogDialog.tsx`, `LastEpBadge.tsx`, tests `BacklogDialog.test.tsx`
- Modify: `StoryRow.tsx` (render them)

**Behaviour (per Ref §5; upgrade spec §8.2):**
- **Row chips:**
  - Red pill `ค้าง N ตอน` (colour by count via `colors.ts`).
  - Per-ep chip with `✕` = **finish** (`finishBacklog`, undo label `ทำ<epLabel> "<name>" แล้ว` → `unfinishBacklog` + `setLastEp(prev)`).
  - Foreign-owner rows per Ref §5 (owner pill, `<owner>ต้องเคลียร์`).
- **Dialog** (`＋ ตอน`):
  - Title `ตอนที่ค้าง — <name||code>` (+ foreign label) and the helper text per Ref §5.
  - Each chip has `✓` (finish, title `ทำตอนนี้เสร็จแล้ว`) and a separate small `ลบ (เพิ่มผิด)` → `removeBacklog` after confirm `ลบตอน <epLabel> ที่เพิ่มผิด? (ไม่นับว่าทำแล้ว)`.
  - Input `เพิ่มตอนที่ค้าง`: Enter or `เพิ่ม` → `parseEpisodeInput`; empty → toast per Ref §5; then `addBacklog`.
  - `✓ ทำเสร็จหมดแล้ว — เคลียร์ทุกตอน` → confirm per Ref §5 → `clearBacklog`.
  - Empty state `ไม่มีตอนค้าง 🎉`. Footer `เสร็จ`.
  - When a dropped story's backlog reaches 0 → toast per Ref §5.
  - Members can do everything in this dialog.
- **LastEpBadge:** `ล่าสุด <epLabel>` / `ล่าสุด ?`. Click prompts per Ref §5 → `setLastEp`.

- [ ] **Step 1: Write failing tests:**
  - Typing `12 13, พิเศษ` and pressing Enter calls `addBacklog(id,['12','13','พิเศษ'])`.
  - Typing `0` shows toast `ใส่เลขตอน หรือชื่อตอน เช่น 12, 9.5, พิเศษ` and makes no call.
  - `✓` on ep 12 calls `finishBacklog`, then undo calls `unfinishBacklog` and `setLastEp(id, previous)`.
  - `ลบ (เพิ่มผิด)` asks for confirmation, then calls `removeBacklog`.
  - A foreign ep renders under its owner's name.
- [ ] **Step 2:** Run `npx vitest run src/features/work`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npx vitest run`, `npm run typecheck`, `npm run lint`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(work): backlog chips, manager dialog, last-episode badge`.

---

### Task 7: Story edit dialog, menu, drop, pause, delete, history

**Files:**
- Create: `src/features/work/components/StoryDialog.tsx`, `StoryMenu.tsx`, `DropPicker.tsx`, `PauseDialog.tsx`, `ReassignDialog.tsx`, `src/features/work/StoryHistoryDialog.tsx`, tests `StoryDialog.test.tsx`, `StoryMenu.test.tsx`

**Behaviour (per Ref §3 modal, §5 reassign, §8; lead/admin only):**
- **StoryDialog:**
  - Titles: `เพิ่มเรื่องประจำ` / `แก้ไขเรื่องประจำ`.
  - Fields and labels per Ref §3: code, Thai name, original name, person (members of the chosen team + `— ยังไม่ระบุ —`), team (only when the user leads more than one team or is admin), day checkboxes with exclusivity and hint, by-date input, link, Drive, `เหรียญต่อตอน` (stored only; label per Ref §13).
  - Validation toasts per Ref §3: name required, by-date needs dates.
  - **Override:** a duplicate code is rejected by the DB → `รหัสนี้มีอยู่แล้ว`. There is no "save anyway".
  - When the person changes and the old owner has live eps, open `ReassignDialog` per Ref §5 before saving:
    - title `ตอนค้างให้ใครทำ`;
    - buttons `<old> ทำต่อ (คนเดิม)` / `<new> รับไปด้วย`;
    - cancel aborts the save.
- **StoryMenu (`⋯`):**
  - `✎ แก้ไข`.
  - `⏏ ดรอปเรื่อง…` / `↩ ยกเลิกการรอดรอป`.
  - `⏸ พักชั่วคราว…` / `▶ ยกเลิกพัก (กลับมาแล้ว)`.
  - `🕘 ประวัติ`.
  - `🗑 ลบเรื่อง` (confirm `ลบเรื่องนี้? (กู้คืนได้ใน 30 วัน)`).
- **Drop:**
  - `DropPicker` per Ref §8, with exact labels, hints, and both orders.
  - Clicking the drop badge opens the change-reason picker per Ref §8.
  - Toasts per Ref §8. Drop is not undoable.
- **Undrop:** per Ref §8. It resets filters by calling the page's `onUndropped(story)` callback and shows the toast.
- **PauseDialog:** per Ref §8 (date min = tomorrow's effective day, `+1..+4 สัปดาห์`, helper, validation toast). Pause and unpause offer undo.
- **StoryHistoryDialog:**
  - Lists `audit_log where story_id = id` newest first: time (`D/M/YYYY HH:MM` Bangkok), actor display name (via `profiles`/`people` join when readable, else `—`), and a Thai summary of the diff (`สถานะ <day> → <label>`, `เพิ่มตอนค้าง …`, `ทำตอน … แล้ว`, field changes `<field>: old → new`).
  - Shown to lead/admin; RLS already limits audit rows.

- [ ] **Step 1: Write failing tests:**
  - Saving with blank names shows the toast and makes no call.
  - Checking `ตามวันที่` unchecks weekdays, and an empty dates input blocks save with toast `ใส่วันที่ของเดือน เช่น 8, 18, 28`.
  - Changing the person on a story with an own ep opens `ตอนค้างให้ใครทำ`. Choosing `<old> ทำต่อ (คนเดิม)` calls `reassignStory(..., keepOldOwnerEps:true)`; closing the dialog makes no call.
  - DropPicker choosing `LC (ถูกลิขสิทธิ์)` calls `dropStory(id,'lc')`.
  - Pause `+2 สัปดาห์` sends the effective today + 14.
  - History renders the summary `สถานะ จันทร์ → ทำแล้ว` for a fixture diff.
- [ ] **Step 2:** Run `npx vitest run src/features/work`. Expected: FAIL.
- [ ] **Step 3:** Implement and wire into `RecurringPage` (`+ เพิ่มเรื่อง`, row `⋯`, badges).
- [ ] **Step 4:** Run `npx vitest run`, `npm run typecheck`, `npm run lint`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(work): story dialog, menu, drop/pause, delete, history`.

---

### Task 8: Strips, workload cards, stats

**Files:**
- Create: `src/features/recurring/MissedStrip.tsx`, `SeasonStrip.tsx`, `WorkloadCards.tsx`, `StatsBar.tsx`, tests `Strips.test.tsx`

**Behaviour (per Ref §2 stats/alert/workload, §6, §7):**
- **MissedStrip:** `missedRows()`. Collapsed by default; header and buttons per Ref §6.
  - `✓ ทำแล้ว` → `setStatus` with undo.
  - `＋ ค้าง` → prompt with `guessNextEp` default → `missedToBacklog(id, key, eps)` → toast `ใส่ตอนค้างแล้ว — <labels>`.
  - Hidden in dropped mode.
- **SeasonStrip:** `endCheckDue`. Header, rows, and buttons per Ref §7.
  - `✓ ยังไม่มีซีใหม่` → `seasonCheck`.
  - `✎ มีซีใหม่` → StoryDialog (lead) — for members the button is hidden.
- **WorkloadCards:** per Ref §2, using effective drop. Click sets the person filter; `⭐` on `me.person`.
- **StatsBar:**
  - `N เรื่องประจำ`, `N ทำแล้วสัปดาห์นี้`, `E ตอนค้าง (S เรื่อง)`.
  - Alert bar `มีงานค้างอยู่ E ตอน จาก S เรื่อง — อย่าลืมเคลียร์นะ` + `ดูงานค้าง` + `✕`, dismissed for the session.

- [ ] **Step 1: Write failing tests:**
  - With fixed now Wed 21:00 BKK, a pending Monday story appears in the missed strip and a done one does not.
  - `＋ ค้าง` defaults to `guessNextEp` and calls `missedToBacklog(id,'จันทร์',['25'])`.
  - The season strip lists a never-checked `จบแล้ว` story but not code `0-9`.
  - Workload attributes a foreign ep to its old owner's card.
  - `ดูงานค้าง` switches to pending-only mode.
- [ ] **Step 2:** Run `npx vitest run src/features/recurring`. Expected: FAIL.
- [ ] **Step 3:** Implement and mount in `RecurringPage` in Ref §2 order.
- [ ] **Step 4:** Run `npx vitest run`, `npm run typecheck`, `npm run lint`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(recurring): missed and season strips, workload cards, stats`.

---

### Task 9: Daily download links + archive

**Files:**
- Create: `src/features/recurring/DayLinksBar.tsx`, `ArchiveDialog.tsx`, test `DayLinksBar.test.tsx`

**Behaviour (per Ref §10):**
- Collapsed button `📥 ลิงก์โหลดรายวัน (N ลิงก์) ▾`. Expanded: 7 day boxes.
- Add, edit (blank = delete), remove (confirm): prompts, toasts, and order per Ref §10.
- Each link opens in a new tab with `safeUrl`.
- **Drag and drop** with HTML5 DnD:
  - Dropping on a link inserts before it.
  - Dropping on a box appends.
  - Calls `moveDayLink(id, day, beforeId)`.
  - A no-op when the position is unchanged.
- **`🧹 ล้าง+เก็บเข้าคลัง (N)`** → confirm per Ref §10 → `archiveDayLinks(me.person?.name ?? me.email)`.
  - **Ruling:** the archived `by` name is the person name, or the account email when unlinked. It is shown only to signed-in users.
- **`📚 คลังย้อนหลัง (M)`** → `ArchiveDialog` per Ref §10. The intro sentence is: `ลิงก์โหลดรายวันของสัปดาห์ก่อนๆ ที่เก็บไว้ตอนกดล้าง เปิดดู/เข้าลิงก์ย้อนหลังได้ (แชร์ทุกทีม) · กดที่หัวแต่ละชุดเพื่อเปิด/ปิด`.
  - It has search, month filter, collapsible sets, and delete (confirm).
- Backup accounts see the bar read-only (no buttons).

- [ ] **Step 1: Write failing tests:**
  - Add flow: two prompts → `addDayLink('จันทร์', url, 'ตอนหลัก')`.
  - Cancelling the label prompt aborts.
  - Edit with blank deletes.
  - A drop event on the `พุธ` box calls `moveDayLink(id,'พุธ',null)`.
  - The archive confirm calls `archiveDayLinks`.
  - The archive search `ตอนหลัก` filters sets.
- [ ] **Step 2:** Run `npx vitest run src/features/recurring`. Expected: FAIL.
- [ ] **Step 3:** Implement and mount at the top of `RecurringPage`.
- [ ] **Step 4:** Run `npx vitest run`, `npm run typecheck`, `npm run lint`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(recurring): daily download links with drag, archive`.

---

### Task 10: Calendar

**Files:**
- Create: `src/features/calendar/CalendarPage.tsx`, `useCalendarDrag.ts`, `moveRules.ts`, tests `moveRules.test.ts`, `CalendarPage.test.tsx`
- Modify: `src/App.tsx` (route `calendar`)

**Interfaces:** `planMove(story, toPersonId, toDay, fromDay): { kind:'noop' } | { kind:'error', toast:string } | { kind:'confirmCollapse', day } | { kind:'apply', personId, days, statusCarry?: { from:string; to:string } }`. It is a pure function per Ref §11 rules 1–5, 7.

**Behaviour (per Ref §11):**
- **Layout:**
  - The toolbar text per Ref §11, minus the PNG export. **Ruling:** PNG export is not part of the spec §8.1 checklist; deferred.
  - Legend chips.
  - One card per person of the viewed team(s), with 10 day rows and the header `<person> (N เรื่อง · W ตอน/สัปดาห์)`.
  - The `❔ ยังไม่ระบุคนทำ` card only for unassigned `0-` stories.
  - A tray of unowned stories (`❔` chips). **Stub:** the new-story chips come in phase 3; render only the unowned recurring chips with the tray head per Ref §11.
- **Chips:** text and tags per Ref §11 (`⏸`, `×N/สัปดาห์`, `📅 8·18·28`, `(ค้าง …)`). Double-click opens StoryDialog (lead).
- **Interaction (lead/admin of the involved teams only; members see read-only):**
  - Pointer drag after 5 px.
  - Click-select, then click a cell.
  - Esc cancels.
  - Touch long-press 300 ms.
  - Auto-scroll near the edges.
- **Apply:**
  - Use `planMove`.
  - The collapse confirm per Ref §11 rule 5.
  - When the person changes → `ReassignDialog`.
  - Then `reassignStory` and, when `statusCarry` is set and this week has a status for `from`, call `setStatus(to, s)` and `setStatus(from, 'pending')`.
  - Undo label `ย้าย "<name>" → <person> · วัน<day>` (undo = reverse `reassignStory` + status).
  - Cross-team drop: RLS decides. On failure toast the server message.

- [ ] **Step 1: Write failing tests** for `moveRules`:
  - same person and day → noop;
  - onto `ตามวันที่` with no monthDates → error `ตั้งวันที่ของเดือนก่อน — ดับเบิลคลิกเรื่องเพื่อแก้ไข`;
  - same person, target day already in days → error `"<name>" ลงวัน<day>อยู่แล้ว`;
  - different person, target day already in days → apply with days unchanged;
  - a multi-day story onto `ไม่ระบุวัน` → confirmCollapse;
  - a multi-day story from `จันทร์` to `พุธ` → apply days `[พุธ, พฤหัสบดี]`, statusCarry `จันทร์→พุธ`.

  Page tests:
  - a member sees no draggable chips;
  - click-select then click a cell calls `reassignStory`.
- [ ] **Step 2:** Run `npx vitest run src/features/calendar`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npx vitest run`, `npm run typecheck`, `npm run lint`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(calendar): person × day calendar with drag, select-move, long-press`.

---

### Task 11: ทุกเรื่อง + LC check + trash + global search

**Files:**
- Create: `src/features/all/AllStoriesPage.tsx`, test `AllStoriesPage.test.tsx`
- Modify: `src/App.tsx` (route `all`), `src/features/shell/TopBar.tsx` (enable search)

**Behaviour (per Ref §12):**
- **Table:**
  - Columns and sort per Ref §12, including dropped rows and their badges.
  - Covers all stories the user can read. Members see their teams; leads see all teams read-only.
- **Inline names:** Thai and original name edits with prompts and rules per Ref §12. **Lead/admin only** (direct update). For members, the names are plain text.
- **`ตอนล่าสุด`:** `LastEpBadge`. Members are allowed.
- **LC mode:**
  - Chips, progress text, sorting, cell badges, and the Google URL per Ref §12.
  - `✓ ยังไม่มี LC` → `lcCheck(id,false)`, undo → `lcUndo`.
  - `⚠ มี LC` → confirm per Ref §12 → `lcCheck(id,true)`, undo → `lcUndo`, toast `ดรอปแล้ว: LC (ถูกลิขสิทธิ์)`.
  - Members are allowed.
- **Trash (lead/admin):** toggle `🗑 ลบแล้ว (30 วัน)` lists stories with `deleted_at` within 30 days, each with `↩ กู้คืน` → `restoreStory`. **Ruling:** a story-only trash now; the all-tables trash page comes before cutover (phase 5 checklist).
- **Global search:**
  - The TopBar input becomes enabled.
  - Enter navigates to `#/all?q=<text>`; the page initialises its search from `q`.
  - It matches code/name/orig_name across readable stories.
  - Phase 3 will add new stories and schedule to the results.

- [ ] **Step 1: Write failing tests:**
  - Sorting `['7-10','7-2']` displays `7-2` first.
  - LC mode default filter `ถึงรอบเช็ค` lists never-checked first.
  - The Google button href = `https://www.google.com/search?q=%22원제%22`.
  - `⚠ มี LC` confirm then calls `lcCheck(id,true)`.
  - A member sees no `กดเพื่อแก้ชื่อแปล` affordance.
  - TopBar Enter on `7-1` navigates to `/all?q=7-1`.
- [ ] **Step 2:** Run `npx vitest run src/features/all src/features/shell`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npx vitest run`, `npm run typecheck`, `npm run lint`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(all): all-stories table, LC check, story trash, global search`.

---

### Task 12: วันนี้ของฉัน + deploy

**Files:**
- Modify: `src/features/today/TodayPage.tsx`, test `TodayPage.test.tsx`
- Modify: `README.md` only if the deploy steps changed

**Behaviour (spec §8.2 "หน้าแรก วันนี้ของฉัน"):**
- **With a linked person:**
  - Header `วันนี้ <thaiDateLabel(workDay().ymd)>`.
  - Section `งานวันนี้` = my rows for today's weekday plus by-date `isDateToday`, using `StoryRow` (status, copy, open buttons). Empty state `วันนี้ไม่มีงานของคุณ 🎉`.
  - Section `ตอนค้างของฉัน` = all eps where `epOwner = me`, grouped by story, with finish `✕`.
  - Section `เรื่องใหม่ที่ยังไม่ติ๊ก`, stubbed with the text `มาในช่วงถัดไป`.
  - Missed rows for me (the MissedStrip with the person filter = me).
- **Without a person (admin):** `<Navigate to="/recurring" replace />`.

- [ ] **Step 1: Write failing tests:**
  - With fixed now Mon 21:00 BKK, a fixture story of mine on `จันทร์` is listed and another person's is not.
  - A by-date story with today's occurrence is listed.
  - My foreign ep on someone else's story appears under `ตอนค้างของฉัน`.
  - An admin without a person redirects to `/recurring`.
- [ ] **Step 2:** Run `npx vitest run src/features/today`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npx vitest run`, `npm run typecheck`, `npm run lint`, `npm run build`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(today): my-day home page`.
- [ ] **Step 6: Production (controller with the user):**
  - Run `npx supabase db push --remote --dry-run`. The list must be exactly the two `20261215…` files.
  - The user runs `npx supabase db push --remote`.
  - Then `npm run deploy`.
  - Smoke test on https://phupha-kt.github.io/team-hub/ as admin: create a team and two people, link nothing new, create a story, toggle a status, add and finish an episode, add a day link.
  - Confirm the old site still loads.

---

## Rulings recorded in this plan (review these)

1. `pending` is never stored, and statuses are per week, so there is no reset button and no weekly job.
2. Finishing an episode keeps the row (`done_at`) for phase-6 reports. "เพิ่มผิด" is a separate soft delete. *Spec §8.2.*
3. Members may:
   - set any status in their team;
   - add, finish, remove, or clear backlog;
   - use missed→backlog;
   - set the story link/Drive;
   - set the last episode;
   - LC check, including LC-found → drop `lc` (the only member drop path);
   - season check;
   - manage day links.

   Everything else on stories is lead/admin.
4. Duplicate codes are blocked at the DB (`รหัสนี้มีอยู่แล้ว`) within stories now. Phase 3 extends uniqueness to new stories and schedule, with the atomic run number.
5. The day filter is ignored in dropped mode. Workload uses the effective drop. *These fix legacy quirks 2 and 4.*
6. "ฉันคือใคร" is gone. "งานของฉัน" uses the linked person.
7. Calendar PNG export is deferred (not in the §8.1 checklist).
8. Story trash lives in ทุกเรื่อง for now. The all-tables trash is in phase 5.
9. The archive `by` is the person name, or the email if unlinked.
