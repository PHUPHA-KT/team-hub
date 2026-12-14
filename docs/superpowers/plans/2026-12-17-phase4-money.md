# Phase 4 — Money (Expenses, Coins, Income + Excel, Coin Settings, Trash) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move the old site's ค่าใช้จ่าย (with its coin block) and รายได้ tabs to the new site. Add four things the old site lacks:
- an admin page for per-platform coin settings;
- one coin-usage row per backlog episode, refunded automatically when the episode was added by mistake;
- a role-scoped trash page with 30-day restore;
- Excel import and export through a standard library.

**Architecture:**
- Four new tables: `coin_platforms`, `expenses`, `coin_usage` and `income`.
- Coin usage is written by the DB, never by the client. A redefined `add_backlog` records it, and a redefined `remove_backlog` refunds it. Both are already `security definer`, so members (who cannot read money) still produce the rows.
- Global numbers that RLS would hide from a lead go through `security definer` RPCs. These are per-platform used totals, the income writes and the recalculation of coins per episode.
- The math lives in pure functions in `src/lib/money/`. Pages stay thin. Realtime invalidates the caches.

**Tech Stack:** Same as phase 3. Add `exceljs` (^4.4.0) for .xlsx reading and writing. It is loaded with a dynamic `import()` on click, so it stays out of the main bundle. CSV is parsed by our own small pure function.

**Spec:** `docs/superpowers/specs/2026-12-14-new-team-site-design.md`. Relevant sections:
- §5: money is admin + lead only. Expenses are shared and editable by admin or their creator. `coin_usage` and `income` are team-scoped.
- §7: the tables, plus `deleted_at` and `legacy_id` on every table.
- §8: the front office includes ถังขยะ; the back office includes ตั้งค่าเหรียญต่อแพลตฟอร์ม.
- §8.1: expenses, coins, income.
- §8.2: coin usage references `backlog_episodes.id`, a mistaken-add delete refunds, and Excel uses a standard library.

**Legacy reference:** `docs/superpowers/reference/phase4-legacy-behaviors.md`, cited as **Ref §N**. Copy its strings and rules verbatim unless this plan overrides them. The phase-2 and phase-3 references are cited as **P2 Ref** and **P3 Ref**.

## Global Constraints

Everything in the phase-2 and phase-3 Global Constraints still holds: repo and secrets, migration rules, permission messages, roles, time model, look, tests and commits. Additions and overrides:

**Migrations**
- New files are `supabase/migrations/20261217000*_*.sql` and the tests are `supabase/tests/008_*`, `009_*`.
- Earlier migrations are in production. Never edit them.
- Changed functions (`add_backlog`, `remove_backlog`) are redefined in the new migration with `create or replace` and the same signatures, so the existing grants still apply.
- The four `coin_platforms` rows are inserted by the migration, not by `seed.sql`, because production needs them.

**Roles**
- `coin_platforms`: every signed-in user reads; only admin writes (insert and update). There is no delete and no `deleted_at`. (Ruling: it is configuration, and other tables reference its key.)
- `expenses`:
  - Read: admin, any lead, backup.
  - Insert: admin or any lead, never backup. `created_by` is forced to `auth.uid()`.
  - Update, including soft delete, reimbursed and restore: admin, or the creator while they are still a lead.
- `coin_usage`:
  - Read: admin, a lead of `team_id`, backup.
  - Manual insert: admin or a lead of `team_id`, only with `story_id` and `backlog_ep_id` null.
  - Update is limited to the `note` and `deleted_at` columns, by admin or a lead of `team_id`.
  - Auto rows are inserted only by `add_backlog`.
- `income`:
  - Read: admin, a lead of `team_id`, backup.
  - No direct writes. Every write goes through `set_income` / `import_income`.
- The money nav (ค่าใช้จ่าย, รายได้) stays `canSeeMoney` (admin or a lead of any team). Backup can read the money tables for the phase-5 backup job, but the UI does not show them money pages.

**Money rules (rulings, cost if wrong: one function each)**
- *Platforms.* Exactly the four in Ref §2.3 / §5 (`ridi`, `lezhin`, `toptoon`, `mrblue`), with their label, host, perEp, unit and packs. Each pack is stored as `{coins, baht, note}`:
  - Ridi packs have `baht` = the price and `note` = `''`;
  - the other platforms have `baht` = null and `note` = the won string (e.g. `'5,000₩'`).
  - Clicking a pack fills the coins field. It also fills the amount field when `baht` is not null; otherwise it focuses the amount field (Ref §2.3).
- *Expense → platform key.* `normPlatform(text)` lowercases and strips everything except `a-z`. It matches `normPlatform(key)` or `normPlatform(label)`. Otherwise there is no platform (Ref §3.1).
- *Story → platform* (server side, for auto usage):
  - Take the host of `stories.link`: lowercase it, strip the scheme, cut at the first `/ ? # :`, and strip a leading `www.`.
  - It matches a platform when `host = p.host` or `host` ends with `'.' || p.host`.
  - *Override of Ref §8.2: sub-domains such as `m.lezhin.com` now count.*
- *Coins per episode.* `stories.coins_per_ep` when it is > 0, else the platform's `per_ep` (Ref §3.3).
- *Usage granularity (override of Ref §3.6).*
  - There is **one `coin_usage` row per newly added backlog episode**: `coins = per`, `eps = {ep}`, `backlog_ep_id = the episode`.
  - It is created only by `add_backlog`, which also covers `missed_to_backlog`. No other path creates it, so reassignment, split, promote and the importer never do.
  - A silent no-op when there is no platform or `per` ≤ 0.
- *Refund.*
  - `remove_backlog` ("ลบ (เพิ่มผิด)") soft-deletes the usage row of that episode.
  - Finishing (✓/✕ done), `clear_backlog` and undo never touch usage (Ref §3.8).
  - Re-adding a removed or finished episode charges again.
- *Usage month.* `coin_usage.date` defaults to the Bangkok calendar date `(now() at time zone 'Asia/Bangkok')::date`, with no 20:00 shift. The usage month is `date` truncated to `YYYY-MM`.
- *Rate.* The all-time weighted average per platform is `Σ amount of expenses whose platform maps to it and coins > 0` divided by `Σ those coins`. It is retrospective, not snapshotted (Ref §3.2, kept on purpose so imported history matches the old numbers). A rate of 0 when nothing was bought.
- *Used / remaining.*
  - Used is the all-time sum of live `coin_usage.coins` per platform across **all teams**, read through `coin_platform_totals()`, because RLS hides other teams.
  - Remaining = bought − used; it is red when < 0.
- *Costs.*
  - Team cost per month = Σ over that team's live rows in the month of `coins × rate[platform]`, including manual rows and refunds.
  - Story cost per month = the same over rows with that `story_id` (Ref §4.3).
- *Income.*
  - Only for `stories` (recurring). Amount ≠ 0. One live row per `(story_id, month)`, enforced by a partial unique index `where deleted_at is null`.
  - `team_id` is the story's team at first entry and is never changed (Ref §1.3).
  - Setting blank or 0 soft-deletes the row. Income rows never appear in the trash.
- *Expense month.* `date` is optional. The month key is `date[0..7]` or `'ไม่ระบุ'` (Ref §2.6). A new expense defaults to the Bangkok today.
- *Chart (override of Ref §8.9).* The last 12 dated months. The bar height is relative to the max of the **12 shown**, with a minimum of 3%.
- *Reimbursed by month (ruling).* The month button appears only when the user can edit every row of that month: admin, or every row is theirs. Row ticks follow the update policy.

**Trash (spec §7 "กู้ได้ 30 วัน", §8 "ถังขยะ"; this overrides the phase-3 "กู้คืนไม่ได้" ruling)**
- `/trash` lists rows soft-deleted within the last 30 days that the user may restore:
  - stories (the existing `TrashList`);
  - new stories and schedule entries (by their existing update policies);
  - expenses (admin or creator);
  - coin usage (admin or a lead of the team).
- Restore sets `deleted_at = null`. The code claims stay valid, because a deleted row keeps its keys in its own chain.
- The hard-delete job is **not** in this phase. It needs `pg_cron` on production, which is a persistent prod change, so it is deferred to phase 5 and asked about there.
- New delete copy:
  - new story: `ลบเรื่องนี้? กู้คืนได้ในถังขยะภายใน 30 วัน · รหัสนี้ยังถูกจองไว้ (ถ้าพิมพ์ผิด ให้กดแก้ไขแทน)`
  - schedule: `ลบกำหนดการนี้? กู้คืนได้ในถังขยะภายใน 30 วัน · รหัสนี้ยังถูกจองไว้ (ถ้าพิมพ์ผิด ให้กดแก้ไขแทน)`
  - expense: Ref §2.4 verbatim.
  - The phase-3 toast `ดูได้ในประวัติ` stays for new stories.

**Excel (spec §8.2, Ref §4.5–4.6; overrides marked)**
- Export: the rows as rendered.
  - File name `รายได้-{teamName|ทุกทีม}-{YYYY-MM}.xlsx`; sheet name `รายได้ {YYYY-MM}`.
  - Header row in bold: `เดือน | รหัส | เรื่อง | ทีม | รายได้ | ค่าเหรียญ | กำไร`, column widths `10,14,36,10,12,12,12`.
  - Cells as in Ref §4.5.
- Import: `.xlsx` (first sheet) or `.csv`.
  - Header detection: the first row with a `รหัส` cell and a `รายได้` cell. *Override: an exact (trimmed) match beats a substring match.*
  - Matching is by the current `stories.code` (trimmed, lowercased, exact).
  - Month per row:
    - an Excel serial > 20000 is a date;
    - otherwise the regex `(\d{4})[-/.](\d{1,2})`. *Override: a year > 2400 is Buddhist and gets −543; a month outside 1–12 falls back.*
    - otherwise the page month.
  - Empty, zero or NaN amounts are skipped. A code that is duplicated in stories goes to `dup`.
  - *Override: stories the user cannot lead go to `noAccess` (ข้าม).*
  - The confirm text is Ref §4.6.6 verbatim plus one line `ไม่มีสิทธิ์ (ข้าม) {n}: {first 8}` when any. The whole import is one RPC call (atomic).

**Copy.** Every string comes from Ref unless this plan gives it. The new strings are:
- `ใส่ยอดเดือนให้ถูก` (bad month, from the RPC);
- `ไม่พบเรื่องนี้` (an existing message);
- the trash page title `🗑 ถังขยะ (30 วัน)` with section headings `เรื่องประจำ`, `เรื่องเปิดใหม่`, `กำหนดการ`, `ค่าใช้จ่าย`, `ใช้เหรียญ`, the restore button `↩ กู้คืน` and the empty text `ไม่มีของที่ลบใน 30 วันนี้`;
- the coin settings tab `เหรียญ` and its save toast `บันทึกแล้ว`.

**Supabase row limit.** List queries that can exceed 1000 rows (`expenses`, `coin_usage` for a month, trash lists) use `selectAll`. It pages with `.range()` in steps of 1000 until a short page.

## Review Focus

1. **A member adds a backlog episode to a Ridi story.**
   - A `coin_usage` row appears with the story's team and 300 coins, even though the member cannot read money.
   - The member still cannot select from `coin_usage`.
   - Adding an episode that is already live charges nothing.
   - *Pinned in Task 2 pgTAP.*
2. **"ลบ (เพิ่มผิด)" versus "ทำแล้ว".**
   - Removing a mistaken episode refunds exactly that episode's row: it is soft-deleted, and other episodes of the same add stay.
   - Finishing and undoing do not refund.
   - Re-adding after a removal charges once more.
   - *Pinned in Task 2 pgTAP.*
3. **Two leads type income for the same story and month at once, or an import file repeats a row.**
   - There is exactly one live row; the last write wins.
   - A lead of another team gets `ไม่มีสิทธิ์ในทีมนี้` and nothing changes, because the whole import rolls back.
   - *Pinned in Task 2 pgTAP (sequential double write, duplicate rows in one `import_income` call, a foreign-team row aborting the batch).*
4. **Bangkok month boundary.**
   - Usage added at 00:30 Bangkok on 1 March counts in March even from a UTC−5 browser.
   - The income and expense pages open on the Bangkok current month.
   - *Pinned in Task 2 pgTAP (`date` default) and Task 3 (`bangkokMonthKey` at 23:30 / 00:30 with a mocked clock).*
5. **A messy real-world Excel file.**
   - Title rows above the header.
   - `รายได้สุทธิ` before `รายได้`.
   - Amounts as text `"1,234 ฿"`.
   - A Buddhist year `2569-03`.
   - An Excel date serial.
   - Month `13`.
   - Duplicate story codes.
   - A CSV with a BOM and quoted commas.
   - *Pinned in Task 3 `sheet.test.ts`.*

---

## File Structure

```
supabase/migrations/20261217000100_money_schema.sql   tables, platform rows, helpers, audit, realtime, grants
supabase/migrations/20261217000200_money_rls_rpc.sql  policies, guards, add_backlog/remove_backlog redefined, money RPCs
supabase/tests/008_money_schema.test.sql
supabase/tests/009_money_rls_rpc.test.sql
supabase/seed.sql                          + fabricated expenses / manual usage / income
src/lib/money/format.ts     fmtNum, money, monthLabel, rateLabel, shiftMonth, kLabel
src/lib/money/expenses.ts   expenseMonthKey, summarizeExpenses, isCleared, chartBars, sortExpenses, platformChips
src/lib/money/coins.ts      normPlatform, platformKeyOf, coinStats, teamCoinCost, storyCoinCost
src/lib/money/income.ts     incomeRows, teamIncomeCard
src/lib/money/sheet.ts      parseCsv, cellMonth, findHeader, planIncomeImport, importConfirmText, incomeExportRows
src/features/money/types.ts CoinPlatform, CoinPack, Expense, CoinUse, Income, ExpenseInput
src/features/money/api.ts   keys, selectAll, queries, mutations, RPC wrappers
src/features/expenses/ExpensesPage.tsx (+ ExpenseDialog, ExpenseChart, MonthBanner, CoinBlock, CoinUseDialog)
src/features/income/IncomePage.tsx     (+ IncomeTable, excel.ts)
src/features/admin/coins/CoinSettingsPage.tsx
src/features/trash/TrashPage.tsx
src/features/work/components/StoryDialog.tsx   + recalc prompt after save
src/features/work/realtime.ts                  + money tables
src/lib/permissions.ts                         + 'trash' nav item
src/App.tsx, src/features/admin/AdminLayout.tsx  routes and tabs
```

---

### Task 1: Money schema

**Files:**
- Create: `supabase/migrations/20261217000100_money_schema.sql`, `supabase/tests/008_money_schema.test.sql`

**Interfaces:**
- Produces:
  - `coin_platforms`:
    - columns: key text pk check `key ~ '^[a-z]+$'`, label text not null, host text not null default '', per_ep numeric not null check (per_ep > 0), unit text not null default '', packs jsonb not null default '[]', sort int not null default 0, updated_at;
    - rows: the 4 rows from Ref §2.3, with sort 1–4 in the order ridi, lezhin, toptoon, mrblue.
  - `expenses`: id, platform text not null check (length(btrim(platform)) between 1 and 60), amount numeric not null check (amount > 0), date date null, note text not null default '', coins numeric null check (coins > 0), reimbursed boolean not null default false, created_at, updated_at, created_by uuid default auth.uid(), deleted_at, legacy_id text unique.
  - `coin_usage`:
    - columns: id, team_id uuid not null → teams, platform text not null → coin_platforms(key) on update cascade, coins numeric not null check (coins <> 0), eps text[] not null default '{}', story_id uuid null → stories, backlog_ep_id uuid null unique → backlog_episodes, date date not null default `public.bkk_today()`, note text not null default '', by_person uuid null → people default `public.my_person_id()`, created_at, updated_at, created_by default auth.uid(), deleted_at, legacy_id text unique;
    - indexes on (date), (team_id, date), (story_id).
  - `income`: id, team_id uuid not null → teams, story_id uuid not null → stories, month text not null check `month ~ '^\d{4}-(0[1-9]|1[0-2])$'`, amount numeric not null check (amount <> 0), created_at, updated_at, created_by, deleted_at, legacy_id text unique. Unique index `income_live_uniq (story_id, month) where deleted_at is null`.
  - `public.bkk_today() returns date stable`.
  - `public.link_host(p_link text) returns text immutable`, per the Global Constraints. It returns null for an empty or unparseable link.
  - `public.story_platform(p_link text) returns text stable`: the platform key, or null.
  - `touch_updated_at` triggers; `audit_row` triggers on all 4 tables (`team_id` comes from the row where present); realtime publication for all 4; RLS enabled; `anon` has nothing.

- [ ] **Step 1: Write the failing pgTAP test `008_money_schema.test.sql`.** Assertions:
  - `link_host('https://www.RidiBooks.com/books/1')` = `ridibooks.com`.
  - `link_host('ridibooks.com/x')` = `ridibooks.com`.
  - `link_host('')` is null.
  - `story_platform('https://m.lezhin.com/ko/comic/x')` = `lezhin`.
  - `story_platform('https://notridibooks.com/')` is null.
  - `story_platform('https://page.kakao.com/x')` is null.
  - The 4 platform rows exist, with `per_ep` 300/3/3/300 and 7 Ridi packs whose first is `{"coins":5000,"baht":175,"note":""}`.
  - `bkk_today()` equals `(now() at time zone 'Asia/Bangkok')::date`.
  - Inserting `income` twice for the same (story, month) live raises 23505. After soft-deleting the first, the second insert succeeds.
  - `income.month = '2026-13'` raises a check violation.
  - `expenses.amount = 0` raises; `coin_usage.coins = 0` raises.
  - `has_table` ×4; RLS on; the publication includes the 4 tables; an audit row is written on an expenses insert.
- [ ] **Step 2: Run it and see it fail.** `npx supabase db reset && npx supabase test db`. Expected: 008 fails with missing relations.
- [ ] **Step 3: Write the migration.** Follow the phase-3 schema migration's layout and grant style.
- [ ] **Step 4: Run it and see it pass.** Same command; 001–007 unchanged.
- [ ] **Step 5: Commit.** `feat(db): money schema (platforms, expenses, coin usage, income)`

### Task 2: Money RLS, coin recording and RPCs

**Files:**
- Create: `supabase/migrations/20261217000200_money_rls_rpc.sql`, `supabase/tests/009_money_rls_rpc.test.sql`
- Modify: `src/lib/database.types.ts` (regenerate), `supabase/seed.sql` (a few fabricated expenses with coins, one manual usage row, two income rows, using the existing `@test.local` people and teams)

**Interfaces** (all `security definer`, `set search_path = public`, permission check first, messages from P2):
- Policies and column grants per the Global Constraints. A guard trigger on `expenses` forces `created_by = auth.uid()` on insert and rejects changing `created_by` on update. When there is no JWT (postgres/importer) it is skipped, like the phase-2 guards.
- `add_backlog(p_story uuid, p_eps text[]) returns int`: the same behaviour as before. In addition, for each row actually inserted (`returning id`), it calls `record_coin_use(p_story, v_id, v_ep)`.
- `record_coin_use(p_story uuid, p_ep_id uuid, p_ep text) returns void`: internal, revoked from authenticated; implements the Global Constraints usage rule.
- `remove_backlog(p_ep uuid) returns void`: as before. When the episode was actually removed, it also runs `update coin_usage set deleted_at = now() where backlog_ep_id = p_ep and deleted_at is null`.
- `coin_platform_totals() returns table(platform text, used numeric)`:
  - for admin, any lead or backup; others get `เฉพาะหัวหน้าทีม`;
  - sums live rows per platform across all teams.
- `recalc_story_coins(p_story uuid, p_apply boolean) returns jsonb`:
  - Returns `{rows, eps, before, after}` over the story's live auto rows (`backlog_ep_id is not null`) whose coins ≠ per × cardinality(eps).
  - When `p_apply` is set, it updates them.
  - Requires `can_lead_story(p_story)` or admin; otherwise `เฉพาะหัวหน้าทีม`.
  - per = the current effective per (Global Constraints). If per is null or the platform is null, it returns zeros.
- `set_income(p_story uuid, p_month text, p_amount numeric) returns void`:
  - Validates the month (`ใส่ยอดเดือนให้ถูก`) and that the story is live (`ไม่พบเรื่องนี้`).
  - Takes `pg_advisory_xact_lock(hashtext('income:'||p_story||p_month))`.
  - With an existing live row: requires admin or `is_lead_of(row.team_id)`. A null or 0 amount soft-deletes the row; a different amount updates it.
  - With no row: requires admin or `is_lead_of(story.team_id)`. It inserts with the story's team, unless the amount is null or 0.
  - Raises `ไม่มีสิทธิ์ในทีมนี้` otherwise.
- `import_income(p_rows jsonb) returns int`:
  - `p_rows` is `[{story_id, month, amount}]`.
  - Calls `set_income` per element in order, counting rows whose stored amount changed. Any raise aborts the whole call.

- [ ] **Step 1: Write the failing pgTAP test `009_money_rls_rpc.test.sql`.** Reuse `act_as` and the 007 fixtures pattern. Create a story on team 1 with a `https://ridibooks.com/...` link and one with a `toptoon.com` link and `coins_per_ep = 2`. Assertions:
  - As member1: `add_backlog(ridi, '{24,25}')` returns 2. As postgres: 2 live usage rows, coins 300 each, team 1, `eps` `{24}`/`{25}`, `date = bkk_today()`.
  - As member1: `select count(*) from coin_usage` = 0.
  - Re-adding `{24}` returns 0 and leaves the row count unchanged.
  - The toptoon story gets 2 coins per episode.
  - A story with no link: no row.
  - `remove_backlog(ep 24)` → that row is soft-deleted and the ep 25 row is untouched.
  - `finish_backlog(ep 25)` then `unfinish_backlog` → the ep 25 row is still live.
  - `add_backlog(ridi, '{24}')` again → a new live row (2 rows ever for ep '24', 1 live).
  - `missed_to_backlog` records usage too.
  - `coin_platform_totals()` as lead2 includes team 1's usage. As member1 it raises `เฉพาะหัวหน้าทีม`.
  - `recalc_story_coins(ridi, false)` after `update stories set coins_per_ep = 200` returns `{"rows":…, "before":…, "after":…}` with the right numbers. With `true` the rows become 200. As member1 it raises.
  - Expenses:
    - lead1 inserts with `created_by` forged to lead2's id → the stored `created_by` is lead1;
    - lead2 updates lead1's expense → 0 rows;
    - admin updates it → 1 row;
    - lead1 soft-deletes their own;
    - member1 cannot select;
    - backup selects but cannot insert;
    - a delete statement is not permitted.
  - Coin usage, manual:
    - lead1 inserts for team 1 → ok;
    - for team 2 → RLS error;
    - with `backlog_ep_id` set → error;
    - lead1 updates `coins` → permission denied (column grant);
    - lead1 sets `deleted_at` → ok.
  - Income:
    - `set_income(s, '2026-03', 500)` by lead1 creates a row; a second call with 700 updates it (1 live row); a call with 0 soft-deletes it;
    - lead2 → `ไม่มีสิทธิ์ในทีมนี้`;
    - `'2026-3'` → `ใส่ยอดเดือนให้ถูก`;
    - after the story moves to team 2, the existing row keeps team 1;
    - `import_income` with two elements for the same (story, month) ends with the second amount;
    - a batch containing a team-2 story run by lead1 raises, and the first element is not saved.
  - Direct `insert into income` as lead1 → permission denied.
- [ ] **Step 2: Run it and see it fail.** `npx supabase test db`.
- [ ] **Step 3: Write the migration, regenerate the types (`npx supabase gen types typescript --local > src/lib/database.types.ts`), and extend the seed.**
- [ ] **Step 4: Run it and see it pass.** `npx supabase db reset && npx supabase test db && npm run typecheck`. Expected: 001–009 all pass.
- [ ] **Step 5: Commit.** `feat(db): money RLS, per-episode coin usage with refund, income RPCs`

### Task 3: Pure money rules

**Files:**
- Create: `src/lib/money/{format,expenses,coins,income,sheet}.ts`, each with `*.test.ts`.

**Interfaces** (all types imported from `@/features/money/types`, this task creates `src/features/money/types.ts` with the types listed in Task 4's Interfaces):
- `format.ts`:
  - `fmtNum(n: number): string`: `toLocaleString('th-TH', { maximumFractionDigits: 3 })`.
  - `money(n: number): string`: per Ref conventions (rounded, `฿`, U+2212 minus).
  - `monthLabel(key: string): string`: `'2026-03'` → `มี.ค. 69`, `'ไม่ระบุ'` → `ไม่ระบุเดือน`.
  - `rateLabel(rate: number): string`: `฿` + 4 decimals when < 1, else 2.
  - `shiftMonth(key: string, d: number): string`.
  - `kLabel(n: number): string`: `1.5k` / `900`.
- `expenses.ts`:
  - `expenseMonthKey(e: Pick<Expense,'date'>): string`.
  - `summarizeExpenses(list: Expense[]): ExpenseSummary`, where `ExpenseSummary = { grandTotal; reimbursedTotal; byMonth: Record<string,{ total: number; reimbursed: number }>; datedMonths: string[] /* asc */; outstandingMonths: number; avgPerMonth: number }`. The rules are Ref §2.1/§2.6.
  - `isCleared(m: { total: number; reimbursed: number }): boolean`.
  - `chartBars(s: ExpenseSummary, selected: string): { month: string; total: number; cleared: boolean; heightPct: number; label: string; active: boolean }[]`.
  - `sortExpenses(list: Expense[]): Expense[]`.
  - `platformChips(list: Expense[]): { platform: string; total: number }[]`.
- `coins.ts`:
  - `normPlatform(t: string): string`.
  - `platformKeyOf(text: string, platforms: CoinPlatform[]): string | null`.
  - `coinStats(expenses: Expense[], used: Record<string, number>, platforms: CoinPlatform[]): Record<string, { baht: number; bought: number; used: number; rate: number; remaining: number }>`.
  - `teamCoinCost(rows: CoinUse[], stats: ReturnType<typeof coinStats>, teamId: string): { baht: number; coinsByPlatform: Record<string, number> }`.
  - `storyCoinCost(rows: CoinUse[], stats): Map<string, { baht: number; coins: number; teamId: string }>`. The team is the first row's (Ref §4.3).
- `income.ts`:
  - `incomeRows(a: { stories: Story[]; income: Income[]; cost: Map<…>; teamOk: (teamId: string) => boolean; showAll: boolean }): { rows: IncomeRow[]; orphans: Income[] }`, where `IncomeRow = { story: Story; teamId: string; amount: number; cost: number; coins: number; profit: number }`. Ref §4.4 selection and sort. A deleted story's income becomes an orphan.
  - `teamIncomeCard(income: Income[], usage: CoinUse[], stats, teamId: string): { income: number; cost: number; net: number }`.
- `sheet.ts`:
  - `parseCsv(text: string): string[][]`.
  - `cellMonth(v: unknown, fallback: string): string`.
  - `findHeader(rows: unknown[][]): { row: number; code: number; amount: number; month: number | null } | null`.
  - `planIncomeImport(rows: unknown[][], a: { stories: Pick<Story,'id'|'code'|'teamId'>[]; canLead: (teamId: string) => boolean; existing: Income[]; fallbackMonth: string }): ImportPlan | { error: 'noHeader' }`, where `ImportPlan = { items: { storyId: string; code: string; month: string; amount: number; changed: boolean }[]; notFound: string[]; dup: string[]; noAccess: string[]; months: string[]; total: number }`.
  - `importConfirmText(plan: ImportPlan, fileName: string): string`.
  - `incomeExportRows(rows: IncomeRow[], month: string, teamName: (id: string) => string): (string | number | null)[][]`. It includes the header row.

- [ ] **Step 1: Write the failing tests.** Key cases (exact values):
  - `money(-1234.6)` = `'−฿1,235'`; `money(0)` = `'฿0'`.
  - `monthLabel('2026-03')` = `'มี.ค. 69'`.
  - `rateLabel(0.035)` = `'฿0.0350'`; `rateLabel(35.25)` = `'฿35.25'`.
  - `shiftMonth('2026-01', -1)` = `'2025-12'`.
  - `kLabel(1500)` = `'1.5k'`; `kLabel(900)` = `'900'`.
  - `summarizeExpenses`: for `[{2026-01-05,100,reimb},{2026-01-20,50},{2026-02-01,300,reimb},{null,40}]` the result is `grandTotal 490`, `reimbursedTotal 400`, `outstandingMonths 2` (Jan and ไม่ระบุ), `avgPerMonth 225`, `datedMonths ['2026-01','2026-02']`.
  - `chartBars` with 14 dated months returns the last 12, and the largest shown bar gets 100.
  - `sortExpenses`: dated rows descending, then undated rows.
  - `platformKeyOf('Mr.Blue')` = `'mrblue'`; `platformKeyOf('RIDI ')` = `'ridi'`; `platformKeyOf('เติมพ้อยท์')` = null.
  - `coinStats`: two Ridi top-ups (3500/100000 and 175/5000) give `rate` 0.035, `bought` 105000, `used` 900 → `remaining` 104100. A platform with no top-up has rate 0.
  - `teamCoinCost` includes a −300 manual row.
  - `storyCoinCost` ignores rows without a `story_id`.
  - `incomeRows`: a dropped story with no backlog is hidden unless `showAll` is set or it has income. Rows are sorted by code with Thai numeric collation (`18-9` before `18-10`).
  - `parseCsv('﻿รหัส,รายได้\n"18-1","1,234"\r\n')` = `[['รหัส','รายได้'],['18-1','1,234']]`.
  - `cellMonth`: `45717` → `'2025-03'`; `'2569-03'` → `'2026-03'`; `'2026/3'` → `'2026-03'`; `'2026-13'` → the fallback; `''` → the fallback.
  - `findHeader` skips 2 title rows and prefers the exact `รายได้` cell over an earlier `รายได้สุทธิ`.
  - `planIncomeImport`:
    - `'1,234 ฿'` parses as 1234;
    - a zero row is skipped;
    - an unknown code goes to `notFound`;
    - two stories with code `18-5` put `18-5` in `dup`;
    - a story in a team the user cannot lead goes to `noAccess`;
    - `changed` is false when the existing amount is equal.
  - `importConfirmText` matches Ref §4.6.6 for a fixture, including the `ไม่มีสิทธิ์ (ข้าม)` line.
  - `incomeExportRows` header row is exactly `['เดือน','รหัส','เรื่อง','ทีม','รายได้','ค่าเหรียญ','กำไร']`, and a zero amount gives a null cell.
  - Bangkok month: with `vi.setSystemTime('2026-02-28T17:30:00Z')` (00:30 on 1 March in Bangkok), `bangkokMonthKey()` = `'2026-03'`.
- [ ] **Step 2: Run it and see it fail.** `npx vitest run src/lib/money`.
- [ ] **Step 3: Implement.** Reuse `TH_MON` and `bangkokMonthKey` from `@/lib/work/time` and `displayName` / `isEffectivelyDropped` from `@/lib/work/stories`.
- [ ] **Step 4: Run it and see it pass.** `npx vitest run src/lib/money && npm run typecheck`.
- [ ] **Step 5: Commit.** `feat(money): pure money rules (format, expenses, coins, income, sheet)`

### Task 4: Money data layer and wiring

**Files:**
- Create: `src/features/money/api.ts`, `src/features/money/api.test.ts`. Complete `src/features/money/types.ts`.
- Modify: `src/features/work/realtime.ts`, `src/features/work/components/StoryDialog.tsx` (+ its test)

**Interfaces:**
- Types:
  - `CoinPack { coins: number; baht: number | null; note: string }`
  - `CoinPlatform { key; label; host; perEp: number; unit; packs: CoinPack[]; sort: number }`
  - `Expense { id; platform; amount: number; date: string | null; note; coins: number | null; reimbursed: boolean; createdBy: string | null; deletedAt: string | null }`
  - `ExpenseInput = Pick<Expense,'platform'|'amount'|'date'|'note'|'coins'>`
  - `CoinUse { id; teamId; platform; coins: number; eps: string[]; storyId: string | null; backlogEpId: string | null; date: string; note; createdBy: string | null; byName: string | null /* embedded people.name via by_person */; createdAt: string; deletedAt: string | null }`
  - `Income { id; teamId; storyId; month: string; amount: number }`
- `moneyKeys = { platforms: ['coinPlatforms'], expenses: ['expenses'], usage: (month: string) => ['coinUsage', month], totals: ['coinUsage', 'totals'], income: (month: string) => ['income', month] }`
- `selectAll<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: PostgrestError | null }>): Promise<T[]>`
- Queries:
  - `useCoinPlatforms()`
  - `useExpenses()` (live rows)
  - `useCoinUsage(month: string)` (live rows with `date` in the month)
  - `useCoinTotals(): UseQueryResult<Record<string, number>>`
  - `useIncome(month: string)` (live rows)
- Mutations. Each returns `Promise<boolean>` (or the shown type), toasts errors through the existing `fail`, and invalidates its keys:
  - `createExpense(i: ExpenseInput)`, `updateExpense(id, patch: Partial<ExpenseInput>)`, `deleteExpense(id)`, `restoreExpense(id)`
  - `setReimbursed(ids: string[], val: boolean)`
  - `addCoinUse(i: { teamId; platform; coins; note })`, `deleteCoinUse(id)`, `restoreCoinUse(id)`
  - `setIncome(storyId, month, amount: number | null)`
  - `importIncome(items: { storyId; month; amount }[]): Promise<number | null>`
  - `recalcStoryCoins(storyId, apply: boolean): Promise<{ rows: number; eps: number; before: number; after: number } | null>`
  - `saveCoinPlatform(p: CoinPlatform)` (upsert)
- `REALTIME_TABLES` gains:
  - `expenses: 'expenses'`
  - `coin_usage: 'coinUsage'`
  - `income: 'income'`
  - `coin_platforms: 'coinPlatforms'`
  - `backlog_episodes` becomes `['stories','coinUsage']`

- [ ] **Step 1: Write the failing tests.**
  - `api.test.ts` with the mocked supabase pattern of `newstory/api.test.ts`:
    - row → type mapping for each table (numeric strings become numbers);
    - `selectAll` concatenates 1000 + 1000 + 3 rows over 3 calls and stops;
    - `useCoinUsage('2026-03')` filters `date` between `2026-03-01` and `2026-03-31`;
    - `importIncome` sends `p_rows` as `[{story_id, month, amount}]`.
  - `StoryDialog.test.tsx`:
    - When a lead saves an edit that changes `coinsPerEp`, the dialog calls `recalcStoryCoins(id,false)`. When the result has rows > 0 and before ≠ after, it shows the Ref §3.7 confirm with the exact text, and **ตกลง** calls `recalcStoryCoins(id,true)`.
    - No prompt when rows = 0, for a member, or when neither `coinsPerEp` nor `link` changed.
- [ ] **Step 2: Run it and see it fail.** `npx vitest run src/features/money src/features/work/components/StoryDialog`.
- [ ] **Step 3: Implement.** The confirm uses the existing `useConfirm` with the title `คิดใหม่`. Log nothing client-side, because the audit trigger covers it.
- [ ] **Step 4: Run it and see it pass.** Run the same tests, then `npm test && npm run typecheck`.
- [ ] **Step 5: Commit.** `feat(money): data layer, realtime, coins-per-episode recalc prompt`

### Task 5: Expenses page

**Files:**
- Create: `src/features/expenses/{ExpensesPage,ExpenseDialog,ExpenseChart,MonthBanner}.tsx`, `ExpensesPage.test.tsx`
- Modify: `src/App.tsx` (route `expenses`, guarded: when `!canSeeMoney(me)`, `<Navigate to="/" replace />`)

**Interfaces:**
- Consumes: Task 3 `expenses.ts` and `format.ts`; Task 4 expense queries and mutations; `useCoinPlatforms`.
- Produces: `<ExpensesPage />`. It renders `<CoinBlock month={…} />` from Task 6 in the Ref §2.1 position. Until Task 6 lands, the slot is empty; Task 6 fills it.

Layout, strings and behaviour are Ref §2.1–2.8, with these rules:
- The month filter state lives in the URL query `?m=` (`all` default). The chart bar click and the select both set it.
- The row checkbox is disabled (with the tooltip `บริษัทเคลียร์คืนแล้ว` kept) when the user cannot edit the row. `canEditExpense(me, e) = me.isAdmin || e.createdBy === me.userId`, added to `permissions.ts`.
- ✎ and ✕ are shown only when `canEditExpense`. Delete uses `useConfirm` with the Ref §2.4 message and title, soft-deletes, and toasts `บันทึกแล้ว`.
- `ExpenseDialog`:
  - Ref §2.2 fields and placeholders. The datalist options are the platform labels.
  - Pack buttons come from `platformKeyOf(platform)` and show `{fmtNum(coins)} {unit}` plus a small line: `฿{fmtNum(baht)}` when `baht` is set, otherwise `note`.
  - Validation toasts are Ref §2.4.
- The month banner shows only when the user may edit every row of that month (Global Constraints). It calls `setReimbursed(ids, val)` and then shows one toast (the month message only; Ref §8.16 fixed).

- [ ] **Step 1: Write the failing page test** (mock `@/features/money/api`). Cases:
  - The dashboard cards show `฿490`, `฿90`, `ค้าง 2 เดือน`, `฿400` and `฿225` for the Task 3 fixture.
  - Choosing `ม.ค. 69` in the select shows only January rows, the banner `⏳ ค้างเบิก ฿50 (จาก ฿150)` and the chip `รวมเดือนนี้`.
  - Clicking `✅ ติ๊กเคลียร์ทั้งเดือน` calls `setReimbursed([jan ids], true)`.
  - The banner button is hidden for a lead when one January row belongs to someone else.
  - Typing `ridi` in แพลตฟอร์ม shows 7 pack buttons. Clicking `5,000 캐시` fills coins 5000 and amount 175. Typing `lezhin` and clicking the first pack fills coins 25 and leaves amount unchanged.
  - Saving with an empty platform toasts `กรุณาใส่ชื่อแพลตฟอร์ม`. Saving with amount 0 toasts `กรุณาใส่จำนวนเงินที่ถูกต้อง`.
  - ✕ confirms with `ลบรายการนี้? (ย้ายไปถังขยะ กู้คืนได้)` and calls `deleteExpense`.
  - Another lead's row has no ✎/✕ and a disabled checkbox.
  - The empty state is the Ref text.
- [ ] **Step 2: Run it and see it fail.** `npx vitest run src/features/expenses`.
- [ ] **Step 3: Implement.** The chart is plain divs (no chart library): 160 px high, horizontally scrollable, with the Ref title and legend.
- [ ] **Step 4: Run it and see it pass.** Same command plus `npm run typecheck`.
- [ ] **Step 5: Commit.** `feat(expenses): expenses page with packs, reimbursed ticks and monthly chart`

### Task 6: Coin block and manual usage

**Files:**
- Create: `src/features/expenses/{CoinBlock,CoinUseDialog}.tsx`, `CoinBlock.test.tsx`
- Modify: `src/features/expenses/ExpensesPage.tsx` (mount `<CoinBlock month={filter === 'all' ? bangkokMonthKey() : filter} />`)

**Interfaces:**
- Consumes: Task 3 `coins.ts`; Task 4 `useCoinUsage`, `useCoinTotals`, `useExpenses`, `useCoinPlatforms`, `addCoinUse`, `deleteCoinUse`; `useTeams`.
- Produces: `CoinBlock({ month }: { month: string })`.

Layout and strings are Ref §3.4–3.5, with these rules:
- Team cards are shown for the teams the user can see: admin sees all; a lead sees the teams they lead. A team that appears only in the usage rows shows as `ทีม?`.
- The platform table appears when some platform has bought or used ≠ 0. The note under it is Ref §3.4 verbatim.
- Log rows are sorted by `createdAt` descending. The `เรื่อง / ตอน` cell is the story code (looked up from `useStories(null)`, or `—`) + ` · {eps}` + ` · {note}`. The `โดย` cell is `byName`, or `—`.
- ✕ is shown when the user is admin or leads the row's team. It confirms with the Ref §3.5 text and title, then soft-deletes. The toast is `ลบแล้ว — กู้คืนได้ในถังขยะ` (new string; the legacy deleted for good).
- `CoinUseDialog`:
  - The team select lists the teams the user leads (admin: all). The default is the first.
  - The platform select lists the platforms.
  - Ref §3.5 fields, validation and placeholders; a negative number is a refund.

- [ ] **Step 1: Write the failing test.** Cases:
  - With the Task 3 coinStats fixture, the table row for Ridi shows `฿0.0350`, `105,000`, `900` and `104,100 캐시`.
  - A platform with `used` > `bought` shows the remaining in red (`coin-warn`-style class `text-destructive`).
  - A platform with no top-up shows `ยังไม่มียอดเติมที่ใส่เหรียญ`.
  - The team card shows `≈ ฿32` for 900 Ridi coins at 0.035 and the sub-line `Ridi 900`.
  - `▼ รายการใช้ (3)` toggles the log.
  - Saving the manual dialog with coins `-300` calls `addCoinUse({teamId, platform:'ridi', coins:-300, note})`. Coins empty toasts `ใส่จำนวนเหรียญ`.
  - A lead of team 1 does not see ✕ on a team-2 row (admin fixture versus lead fixture).
- [ ] **Step 2: Run it and see it fail.** `npx vitest run src/features/expenses/CoinBlock`.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run it and see it pass.** `npx vitest run src/features/expenses && npm run typecheck`.
- [ ] **Step 5: Commit.** `feat(coins): coin block with average rate, team cost, usage log and manual entries`

### Task 7: Income page and Excel

**Files:**
- Create: `src/features/income/{IncomePage,IncomeTable}.tsx`, `src/features/income/excel.ts`, `IncomePage.test.tsx`
- Modify: `package.json` (add `exceljs`), `src/App.tsx` (route `income`, guarded like `expenses`)

**Interfaces:**
- Consumes: Task 3 `income.ts`, `sheet.ts` and `coins.ts`; Task 4 `useIncome`, `useCoinUsage`, `useCoinTotals`, `useExpenses`, `useCoinPlatforms`, `setIncome`, `importIncome`; `useStories(null)`; `useTeams`.
- Produces:
  - `readSheet(file: File): Promise<unknown[][]>`: `.csv` (case-insensitive) → `parseCsv(await file.text())`; otherwise exceljs `workbook.xlsx.load(await file.arrayBuffer())`, first worksheet, values with rich text and formula results flattened to their text or result. Errors become `อ่านไฟล์ไม่ได้ — {message}`.
  - `downloadXlsx(fileName: string, sheetName: string, rows: (string | number | null)[][], widths: number[]): Promise<void>`.

Layout and strings are Ref §4.1–4.7, with these rules:
- The month comes from the URL query `?m=` (default `bangkokMonthKey()`). ◀/▶ use `shiftMonth`.
- The team filter is a select: `ทุกทีม` plus the teams the user can see. It replaces the old global `viewTeam`. Admin sees all teams; a lead sees the teams they lead. The team cards follow the same set. Stories are limited to `isLeadOf(me, story.teamId)`.
- The income input saves on blur or Enter through `setIncome`. A blank input sends null. Focus then moves to the next input, using a ref list rather than a re-query.
- Export follows the team filter, names the file after the team (`ทุกทีม` when none) and uses `downloadXlsx`.
- Import uses a hidden `<input type=file accept=".xlsx,.csv">` → `readSheet` → `planIncomeImport`:
  - with an error, `ไม่พบหัวตาราง — ต้องมีคอลัมน์ "รหัส" และ "รายได้"`;
  - with no items, `ไม่มีแถวที่ใส่ได้` plus the missing codes;
  - otherwise a confirm with `importConfirmText` and the title `นำเข้ารายได้`.
  - On OK it calls `importIncome(changed items)` and toasts `นำเข้าแล้ว {n} เรื่อง`. When exactly one month was touched it jumps to that month.

- [ ] **Step 1: Write the failing page test** (mock the api and `./excel`). Cases:
  - The fixture month shows rows sorted `18-9`, `18-10`.
  - The footer reads `รวม 2 เรื่อง` with sums.
  - A negative profit is red.
  - The team card text is `รายได้ ฿1,000 − ค่าเหรียญ ฿32`.
  - Typing 1500 and blurring calls `setIncome(id,'2026-03',1500)`; clearing calls it with null.
  - ◀ moves to `2026-02`.
  - `รวมเรื่องดรอป/จบ` reveals the dropped story.
  - An orphan row shows `(ลบจากงานประจำแล้ว)`.
  - Import with a mocked `readSheet` of 3 rows shows a confirm containing `ใส่ได้ 2 เรื่อง`, and OK calls `importIncome` with the changed items.
  - Export calls `downloadXlsx` with `'รายได้-ทุกทีม-2026-03.xlsx'`, `'รายได้ 2026-03'` and rows starting with the header.
- [ ] **Step 2: Run it and see it fail.** `npx vitest run src/features/income`.
- [ ] **Step 3: Implement.** `npm install exceljs`. Import it dynamically (`const ExcelJS = (await import('exceljs')).default`) inside `excel.ts` only. Check that `npm run build` still emits a separate chunk for it.
- [ ] **Step 4: Run it and see it pass.** `npx vitest run src/features/income && npm run typecheck && npm run build`.
- [ ] **Step 5: Commit.** `feat(income): income page with profit, team cards and Excel import/export`

### Task 8: Coin settings (back office)

**Files:**
- Create: `src/features/admin/coins/CoinSettingsPage.tsx`, `CoinSettingsPage.test.tsx`
- Modify: `src/features/admin/AdminLayout.tsx` (tab `เหรียญ` → `/admin/coins`, admin only), `src/App.tsx` (route)

**Interfaces:**
- Consumes: `useCoinPlatforms`, `saveCoinPlatform`.
- Produces: `<CoinSettingsPage />`. One card per platform in `sort` order. A non-admin is redirected to `/admin/teams`.

Behaviour:
- Per card, editable fields: `ชื่อที่แสดง` (label), `เว็บ (host)`, `เหรียญต่อตอน` (number > 0), `หน่วย`.
- A packs table with rows `เหรียญ | ราคา (บาท) | หมายเหตุ`, `+ เพิ่มแพ็ก` and a ✕ per row.
- `บันทึก` per card toasts `บันทึกแล้ว`.
- `+ เพิ่มเว็บ` adds a card with an empty `key` input (`a-z` only, required, unique) that is locked after the first save.
- Validation messages:
  - `ใส่ชื่อเว็บ`;
  - `เหรียญต่อตอนต้องมากกว่า 0`;
  - `คีย์ใช้ได้เฉพาะ a-z`;
  - for a pack, `แพ็กต้องมีจำนวนเหรียญ`.

- [ ] **Step 1: Write the failing test.** Cases:
  - An admin sees 4 cards with Ridi `per_ep` 300.
  - Changing it to 250 and saving calls `saveCoinPlatform` with `perEp: 250` and unchanged packs.
  - Deleting a pack row and saving sends 6 Ridi packs.
  - A new card with key `Kakao` shows `คีย์ใช้ได้เฉพาะ a-z` and does not save.
  - A lead is redirected.
- [ ] **Step 2: Run it and see it fail.** `npx vitest run src/features/admin/coins`.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run it and see it pass.** Same command plus `npm run typecheck`.
- [ ] **Step 5: Commit.** `feat(admin): per-platform coin settings`

### Task 9: Trash page and restorable deletes

**Files:**
- Create: `src/features/trash/TrashPage.tsx`, `TrashPage.test.tsx`
- Modify:
  - `src/lib/permissions.ts` (+ `'trash'` NavKey, item `🗑 ถังขยะ` `/trash` in the `work` group, shown when `canSeeMoney(me)`; + `canEditExpense`, if Task 5 has not already added it);
  - `src/lib/permissions.test.ts`;
  - `src/App.tsx`;
  - `src/features/newstory/NewStoriesPage.tsx` and `src/features/schedule/SchedulePage.tsx` (delete copy, per Global Constraints) and their tests;
  - `src/features/newstory/api.ts`: add `useDeletedNewStories()`, `useDeletedSchedule()`, `restoreNewStory(id)`, `restoreSchedule(id)`, each covering 30 days, newest deletion first;
  - `src/features/money/api.ts`: add `useDeletedExpenses()`, `useDeletedCoinUse()`.

**Interfaces:**
- Consumes: the existing `TrashList` (stories); the restore functions above; `restoreExpense` and `restoreCoinUse` from Task 4; `canWriteSchedule`, `isLeadOf`, `canEditExpense`.
- Produces: `<TrashPage />`, which shows the title and the 5 sections from the Global Constraints copy. Each row shows `{code or platform} · {name or amount}` and `ลบเมื่อ {fmtShortDate(deletedAt)}`. `↩ กู้คืน` appears only when the user may restore the row, and toasts `กู้คืนแล้ว`. A section with no rows is hidden; when every section is empty, the page shows `ไม่มีของที่ลบใน 30 วันนี้`.

- [ ] **Step 1: Write the failing tests.**
  - `TrashPage.test.tsx`:
    - a lead of team 1 sees a deleted team-1 new story with `↩ กู้คืน`, and clicking it calls `restoreNewStory(id)`;
    - a deleted team-2 new story shows no button;
    - a deleted expense created by someone else shows no button for the lead, but does for an admin;
    - a coin-usage row of team 1 is restorable by the lead;
    - all empty → `ไม่มีของที่ลบใน 30 วันนี้`.
  - `permissions.test.ts`: `trash` is in `navItems` for a lead and an admin, not for a member or backup.
  - The NewStoriesPage and SchedulePage tests assert the new delete copy.
  - New pgTAP file `supabase/tests/010_restore.test.sql`:
    - a lead of team 1 restores a soft-deleted new story with `update … set deleted_at = null` → 1 row, no raise from the claim trigger;
    - while a schedule entry `18-60` is soft-deleted, inserting a new-chain `18-60` still raises 23505;
    - the same lead restores it → 1 row.
- [ ] **Step 2: Run it and see it fail.** `npx vitest run src/features/trash src/lib/permissions src/features/newstory src/features/schedule && npx supabase test db`.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run it and see it pass.** `npm test && npm run typecheck && npx supabase test db`.
- [ ] **Step 5: Commit.** `feat(trash): role-scoped trash page with 30-day restore`
