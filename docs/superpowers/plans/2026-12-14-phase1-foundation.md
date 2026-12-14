# Phase 1 — Foundation (auth, roles, back office) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A deployed Vite+React app where existing Supabase accounts log in, see a role-based shell (theme B), and admins/leads manage teams, people, membership and account links in a back office, with every permission enforced by Postgres RLS.

**Architecture:** Static SPA (HashRouter) on GitHub Pages talking directly to the existing Supabase project. Schema lives in `supabase/migrations/*.sql`, developed and tested against a local Supabase stack (Docker) with pgTAP; the same migrations are later pushed to the production project. Frontend is split by feature (`src/features/*`) with shared `src/lib/*`.

**Tech Stack:** Vite, React 19, TypeScript (strict), React Router (HashRouter), TanStack Query v5, Tailwind CSS v4 (`@tailwindcss/vite`), shadcn/ui, `@supabase/supabase-js` v2, Vitest + Testing Library, Supabase CLI (`npx supabase`, v3.x) + pgTAP.

**Spec:** `docs/superpowers/specs/2026-12-14-new-team-site-design.md` (§3 constraints, §5 permissions, §6 stack, §7 "คนและทีม" + "ระบบ", §8 back office, §8.3 look, §10 phase 1)

## Global Constraints

- Never modify the old site: repo `C:\Users\tanap\Desktop\เว็บทีมรอง`, its Pages site, or table `app_kv` / `app_kv_history` / function `kv_allowed`. New SQL objects must not reuse those names.
- No `service_role` key anywhere (repo, env, CI). Only the anon key + user sessions. Repo is public: no secrets, no real team data, no real emails.
- Production Supabase project ref `ksidfxawxogrrjlcdgcs` (URL `https://ksidfxawxogrrjlcdgcs.supabase.co`; changed 2026-12-14 from the old site's project `xlmjtnfoacqhypieeitc`, which stays untouched). Nothing touches production until Task 10, and then only via user-run `supabase db push`; the user types any password themselves.
- All new tables in schema `public`, RLS enabled on every table, `revoke all ... from anon`.
- Every table has `id uuid primary key default gen_random_uuid()` (except link tables keyed by composite PK and `profiles`/`user_prefs` keyed by `user_id`), `created_at timestamptz not null default now()`, plus `deleted_at timestamptz` where the spec calls for soft delete (people, teams).
- UI language Thai; font stack `"Sarabun","Noto Sans Thai",system-ui,sans-serif`.
- Theme B tokens (dark, default): bg `#0b0d10`, sidebar `#111418`, card `#151920`, border `#232a33`, text `#e6e9ee`, muted `#8b95a3`, accent `#10b981`, accent-soft `#0f2a22`, warn `#fbbf24`, radius `5px`. A light palette exists and is switchable; preference stored in `user_prefs.theme` (`'dark' | 'light'`).
- Router is `HashRouter` (GitHub Pages). Vite `base` = `/team-hub/`.
- Roles: `profiles.is_admin` (global), `profiles.is_backup` (global read-only), `team_members.role in ('lead','member')` per team.
- Lead powers (spec §5): may create `people`, add a person who is in **no** team to own team as `member`, remove `member` rows from own team, rename own team and edit its split settings. May **not**: take people from other teams, set/remove `lead`, link login accounts, set admin/backup, create/delete teams.
- Leads of other teams: read-only on teams/people/membership. Admin: everything.

## Review Focus

1. A lead trying to escalate (insert/update `team_members` with `role='lead'`, add a person who already belongs to another team, set `people.user_id`, update own `profiles.is_admin`) must be rejected by the database, not just hidden in UI — pgTAP in Task 3.
2. A logged-in account with no linked person (or linked person in no team) must land on a clear "รอแอดมินผูกบัญชีกับชื่อของคุณ" screen, not a blank page or crash — Task 6 test.
3. A member must not be able to read other accounts' emails or the audit log — pgTAP in Tasks 3–4 (`admin_list_accounts` raises for non-admin; `audit_log` select returns 0 rows for member).
4. Removing the last lead of a team or deleting a team that still has members must be blocked with a Thai message — pgTAP in Task 3 + UI error toast in Tasks 7–8.
5. Person names with surrounding spaces or duplicate-after-trim (`" เหนือ "` vs `"เหนือ"`) must not create two people — check constraint + unique on `btrim(name)` in Task 2, UI shows `ชื่อนี้มีอยู่แล้ว` in Task 8.

---

### Task 1: Scaffold the project

**Files:**
- Create: `package.json`, `vite.config.ts`, `tsconfig*.json`, `index.html`, `src/main.tsx`, `src/App.tsx`, `src/index.css`, `src/test/setup.ts`, `.env.example`, `README.md`, `components.json`, `src/components/ui/*` (shadcn: button, input, dialog, select, table, dropdown-menu, sonner, badge, label)
- Create: `supabase/config.toml` (via `npx supabase init`)
- Modify: `.gitignore` (already has `.superpowers/ node_modules/ dist/ .env*`; add `!.env.example`, `supabase/.temp/`)
- Test: `src/App.test.tsx`

**Interfaces:**
- Produces: `npm run dev | build | test | lint | typecheck`; env vars `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`; path alias `@/` → `src/`.

- [ ] **Step 1:** In `C:\Users\tanap\Desktop\team-hub` (existing git repo with `docs/`), run `npm create vite@latest . -- --template react-ts` (keep existing files), then install: `react-router-dom @tanstack/react-query @supabase/supabase-js` and dev `tailwindcss @tailwindcss/vite vitest jsdom @testing-library/react @testing-library/jest-dom @testing-library/user-event supabase`. Init shadcn (`npx shadcn@latest init`, style default, CSS variables on) and add the components listed above. Set `base: '/team-hub/'`, `test: { environment: 'jsdom', setupFiles: 'src/test/setup.ts' }` in `vite.config.ts`; `"strict": true`.
- [ ] **Step 2:** Run `npx supabase init` (creates `supabase/config.toml`). `.env.example` contains the two `VITE_` keys with placeholder values; `.env.local` (gitignored) gets the local stack values in Task 2.
- [ ] **Step 3: Write the failing test** `src/App.test.tsx`: renders `<App />` and expects text `Team Hub`.
- [ ] **Step 4:** Run `npm test -- --run` → FAIL (template text). Replace template `App.tsx` with a placeholder rendering `Team Hub`. Run again → PASS. `npm run build` and `npm run typecheck` (`tsc -b --noEmit`) → exit 0.
- [ ] **Step 5:** README: one section "Dev" (`npx supabase start`, copy keys to `.env.local`, `npm run dev`), one "Tests" (`npm test`, `npx supabase test db`). Commit: `chore: scaffold Vite React app and Supabase project`.

---

### Task 2: Core schema — people, teams, membership, profiles, prefs

**Files:**
- Create: `supabase/migrations/20261214000100_core.sql`
- Create: `supabase/seed.sql` (local only: 4 test auth users + sample teams)
- Test: `supabase/tests/001_core_schema.test.sql`

**Interfaces:**
- Produces tables:
  - `profiles(user_id uuid pk → auth.users on delete cascade, display_name text, is_admin bool not null default false, is_backup bool not null default false, created_at)`
  - `people(id, name text not null, user_id uuid unique null → auth.users on delete set null, legacy_name text, created_at, created_by uuid default auth.uid(), deleted_at)`; `check (name = btrim(name) and name <> '')`; unique index on `name` where `deleted_at is null`
  - `teams(id, name text not null, sort int not null default 0, split_rotate uuid[] not null default '{}', split_last uuid null, split_next int not null default 0, legacy_id text unique, created_at, deleted_at)`; unique `name` where `deleted_at is null`
  - `team_members(team_id uuid → teams on delete cascade, person_id uuid → people on delete cascade, role text not null check (role in ('lead','member')), created_at, primary key(team_id, person_id))`
  - `user_prefs(user_id uuid pk → auth.users on delete cascade, theme text not null default 'dark' check (theme in ('dark','light')), view_team_id uuid null, auto_today bool not null default true)`
- Produces SQL functions (all `stable security definer set search_path = public`, granted to `authenticated`):
  - `is_admin() returns boolean`, `is_backup() returns boolean`
  - `my_person_id() returns uuid` (people where `user_id = auth.uid()` and not deleted)
  - `team_role(p_team uuid) returns text` (`'lead' | 'member' | null` for `my_person_id()`)
  - `is_lead_of(p_team uuid) returns boolean`, `is_in_team(p_team uuid) returns boolean`, `is_lead_anywhere() returns boolean`
- Trigger `on_auth_user_created` (after insert on `auth.users`) inserts `profiles(user_id, display_name = raw_user_meta_data->>'name' / 'full_name' / email prefix)` and `user_prefs(user_id)`. Migration also backfills both tables for every existing `auth.users` row (`on conflict do nothing`).

- [ ] **Step 1:** `npx supabase start` (Docker). Copy printed API URL + anon key into `.env.local`.
- [ ] **Step 2: Write the failing pgTAP test** `001_core_schema.test.sql` (`begin; select plan(N); ... select * from finish(); rollback;`): `has_table` for the 5 tables; `col_is_pk`; inserting `people(name=' เหนือ ')` throws `23514`; inserting a second live `people(name='เหนือ')` throws `23505`; inserting an `auth.users` row creates matching `profiles` and `user_prefs` rows; `team_members.role='boss'` throws `23514`.
- [ ] **Step 3:** `npx supabase test db` → FAIL (tables missing).
- [ ] **Step 4:** Write `20261214000100_core.sql` per Interfaces; `enable row level security` on all 5 tables; `revoke all on <table> from anon`; `grant select, insert, update, delete ... to authenticated` (policies in Task 3 restrict). No policies yet. `seed.sql`: insert 4 `auth.users` (+ `auth.identities`) with emails `admin@test.local`, `lead1@test.local`, `member1@test.local`, `lead2@test.local`, password `test1234` (local test values only); people `แอดมิน`, `หัวหน้าหนึ่ง`, `สมาชิกหนึ่ง`, `หัวหน้าสอง`, `คนว่าง` (no team) linked by `user_id`; teams `ทีม1` (sort 1), `ทีม2` (sort 2); memberships lead1→ทีม1 lead, member1→ทีม1 member, lead2→ทีม2 lead; `profiles.is_admin=true` for admin.
- [ ] **Step 5:** `npx supabase db reset && npx supabase test db` → PASS.
- [ ] **Step 6:** Commit: `feat(db): core people/teams/membership schema with role helpers`.

---

### Task 3: RLS policies and guard triggers

**Files:**
- Create: `supabase/migrations/20261214000200_rls.sql`
- Test: `supabase/tests/002_rls.test.sql`, `supabase/tests/_helpers.sql` (`act_as(email text)` sets `role authenticated` + `request.jwt.claims` with the user's `sub`)

**Interfaces:**
- Consumes: Task 2 helpers.
- Produces policies (summary — `using`/`with check` the same unless noted):
  - `profiles` select: `user_id = auth.uid() or is_admin() or is_backup()`; update: `is_admin()`; no insert/delete policy (trigger only).
  - `user_prefs` all ops: `user_id = auth.uid()`; select also `is_backup()`.
  - `people` select: any authenticated; insert: `is_admin() or is_lead_anywhere()`; update: `is_admin()` or (`is_lead_anywhere()` and person is in a team I lead or in no team); delete: none (soft delete via `deleted_at`, admin only through update).
  - `teams` select: any authenticated; insert/delete: `is_admin()`; update: `is_admin() or is_lead_of(id)`.
  - `team_members` select: any authenticated; insert: `is_admin()` or (`is_lead_of(team_id)` and `role='member'` and person has no membership in any other team); update: `is_admin()`; delete: `is_admin()` or (`is_lead_of(team_id)` and `role='member'`).
- Produces guard triggers (`before update/delete`, raise `P0001` with exact Thai messages):
  - `people`: non-admin changing `user_id` → `เฉพาะแอดมินที่ผูกบัญชีได้`.
  - `profiles`: (policy already blocks non-admin) admin removing own `is_admin` when they are the last admin → `ต้องมีแอดมินอย่างน้อย 1 คน`.
  - `teams`: non-admin changing anything except `name`, `split_rotate`, `split_last`, `split_next`, `sort` → `แก้ได้เฉพาะแอดมิน`; setting `deleted_at` while live members exist → `ทีมนี้ยังมีสมาชิก ย้ายหรือเอาออกก่อน`.
  - `team_members`: deleting or demoting the last `lead` of a team that still has other members → `ทีมต้องมีหัวหน้าอย่างน้อย 1 คน`.

- [ ] **Step 1: Write the failing tests** `002_rls.test.sql` using `act_as(...)`. Assertions (each a `throws_ok`/`lives_ok`/`is`):
  - member1: `select count(*) from profiles` = 1; `update profiles set is_admin=true where user_id=auth.uid()` affects 0 rows; `insert into team_members` → throws `42501`.
  - lead1: insert `people('ใหม่')` lives; add `คนว่าง` to ทีม1 as member lives; add `หัวหน้าสอง`'s person to ทีม1 → throws `42501`; insert role `lead` → throws `42501`; update `people set user_id=...` → throws `เฉพาะแอดมินที่ผูกบัญชีได้`; update `teams set name='x'` where ทีม2 → 0 rows; update ทีม1 `split_rotate` lives; delete own lead row while ทีม1 has members → throws `ทีมต้องมีหัวหน้าอย่างน้อย 1 คน`.
  - admin: soft-delete ทีม1 → throws `ทีมนี้ยังมีสมาชิก ย้ายหรือเอาออกก่อน`; insert role `lead` lives; set `people.user_id` lives; unset own `is_admin` as sole admin → throws `ต้องมีแอดมินอย่างน้อย 1 คน`.
  - anon (`set role anon`): `select from people` → throws `42501`.
- [ ] **Step 2:** `npx supabase test db` → FAIL.
- [ ] **Step 3:** Write `20261214000200_rls.sql`.
- [ ] **Step 4:** `npx supabase db reset && npx supabase test db` → all PASS.
- [ ] **Step 5:** Commit: `feat(db): role-based RLS and guard triggers`.

---

### Task 4: Audit log and admin account RPCs

**Files:**
- Create: `supabase/migrations/20261214000300_audit_admin_rpc.sql`
- Test: `supabase/tests/003_audit_rpc.test.sql`

**Interfaces:**
- Produces `audit_log(id bigint identity pk, at timestamptz default now(), user_id uuid default auth.uid(), table_name text, row_id text, team_id uuid null, action text check in ('insert','update','delete'), diff jsonb)`; RLS select: `is_admin() or is_backup() or (team_id is not null and is_lead_of(team_id))`; no insert/update/delete policies.
- Produces `audit_row()` trigger function (security definer): `diff` = changed keys only (`{key: [old, new]}`) for update, full row for insert/delete; `team_id` = `NEW/OLD.team_id` when the table has that column, else null. Attached to `people`, `teams`, `team_members`, `profiles`. Later phases attach it to every new table.
- Produces RPCs (security definer, raise `เฉพาะแอดมิน` unless `is_admin()`):
  - `admin_list_accounts() returns table(user_id uuid, email text, display_name text, is_admin bool, is_backup bool, person_id uuid, person_name text, last_sign_in_at timestamptz)`
  - `admin_link_account(p_user uuid, p_person uuid) returns void` (clears any other person holding `p_user` first; `p_person` null = unlink)

- [ ] **Step 1: Write the failing test**: as admin, `update teams set name='ทีมหนึ่ง'` → `audit_log` has a row with `table_name='teams'`, `action='update'`, `diff->'name' = '["ทีม1","ทีมหนึ่ง"]'`; `admin_list_accounts()` returns 4 rows incl. `member1@test.local`; as member1 `select admin_list_accounts()` → throws `เฉพาะแอดมิน`, `select count(*) from audit_log` = 0; as lead1, audit rows for `team_members` of ทีม1 visible, of ทีม2 not; `admin_link_account(member1_uid, <คนว่าง id>)` moves the link (old person `user_id` null).
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** `npx supabase db reset && npx supabase test db` → PASS.
- [ ] **Step 5:** Generate types: `npx supabase gen types typescript --local > src/lib/database.types.ts`. Commit: `feat(db): audit log and admin account RPCs`.

---

### Task 5: Frontend data layer — client, session, `useMe`, permissions

**Files:**
- Create: `src/lib/supabase.ts`, `src/lib/queryClient.ts`, `src/features/auth/AuthProvider.tsx`, `src/features/auth/useMe.ts`, `src/lib/permissions.ts`
- Test: `src/lib/permissions.test.ts`

**Interfaces:**
- Consumes: `database.types.ts` (Task 4).
- Produces:
  ```ts
  export const supabase: SupabaseClient<Database>          // src/lib/supabase.ts
  export type Role = 'lead' | 'member'
  export interface Me {
    userId: string; email: string; isAdmin: boolean; isBackup: boolean
    person: { id: string; name: string } | null
    teams: { teamId: string; teamName: string; sort: number; role: Role }[]   // sorted by sort
  }
  export function useSession(): { session: Session | null; loading: boolean }   // AuthProvider context
  export function useMe(): UseQueryResult<Me>              // queryKey ['me', userId]
  // src/lib/permissions.ts — pure functions
  export function isLeadOf(me: Me, teamId: string): boolean        // admin => true
  export function canSeeMoney(me: Me): boolean                     // admin or lead of any team
  export function canSeeBackOffice(me: Me): boolean                // admin or lead of any team
  export function canEditTeam(me: Me, teamId: string): boolean     // = isLeadOf
  export function needsLink(me: Me): boolean                       // !isAdmin && (person null || teams empty)
  export type NavKey = 'today'|'recurring'|'calendar'|'new'|'schedule'|'all'|'expenses'|'income'|'reports'|'admin'
  export function navItems(me: Me): { key: NavKey; label: string; icon: string; path: string; group: 'work'|'money'|'admin' }[]
  ```
  Labels/icons (exact): today `🏠 วันนี้ของฉัน` `/`, recurring `📋 งานประจำ` `/recurring`, calendar `🗓 ปฏิทิน` `/calendar`, new `✨ เรื่องใหม่` `/new`, schedule `⏳ กำหนดการ` `/schedule`, all `🔎 ทุกเรื่อง` `/all`, expenses `💸 ค่าใช้จ่าย` `/expenses`, income `📈 รายได้` `/income`, reports `📊 รายงาน` `/reports`, admin `⚙ หลังบ้าน` `/admin`. `money` group only when `canSeeMoney`; `admin` only when `canSeeBackOffice`.

- [ ] **Step 1: Write failing tests** `permissions.test.ts` with fixtures `adminMe`, `lead1Me` (lead ทีม1), `memberMe` (member ทีม1), `multiMe` (lead ทีม2 + member ทีม1), `unlinkedMe` (person null): `navItems(memberMe).map(i=>i.key)` equals the 6 work keys; `navItems(lead1Me)` has all 10; `isLeadOf(multiMe,'t1')` false, `isLeadOf(multiMe,'t2')` true; `canSeeMoney(multiMe)` true; `needsLink(unlinkedMe)` true; `needsLink(adminMe with person null)` false.
- [ ] **Step 2:** `npm test -- --run` → FAIL. **Step 3:** Implement. `useMe` loads `profiles` (own row), `people` where `user_id = uid`, `team_members` join `teams` for that person, email from session. **Step 4:** → PASS.
- [ ] **Step 5:** Commit: `feat: supabase client, session and permission helpers`.

---

### Task 6: Login, app shell (theme B), unlinked screen

**Files:**
- Create: `src/features/auth/LoginPage.tsx`, `src/features/shell/AppShell.tsx`, `src/features/shell/Sidebar.tsx`, `src/features/shell/TopBar.tsx`, `src/features/shell/UnlinkedPage.tsx`, `src/features/shell/usePrefs.ts`, `src/features/today/TodayPage.tsx` (placeholder), `src/styles/theme.css`
- Modify: `src/App.tsx` (providers + `HashRouter` routes), `src/index.css`
- Test: `src/features/shell/AppShell.test.tsx`, `src/features/auth/LoginPage.test.tsx`

**Interfaces:**
- Consumes: `useSession`, `useMe`, `navItems`, `needsLink` (Task 5).
- Produces: `usePrefs(): { prefs: { theme: 'dark'|'light'; viewTeamId: string|null; autoToday: boolean }; setPrefs(p: Partial<...>): Promise<void> }` (reads/writes `user_prefs`); `<html data-theme>` drives CSS variables in `theme.css` (dark = Global Constraints tokens; light = builder's matching palette); routes: `/login`, `/` (Today placeholder), `/admin/*` (Task 7–9), others render `ยังไม่เปิดใช้ — มาในช่วงถัดไป`.
- Copy (exact): login title `Team Hub`, button `เข้าสู่ระบบ`, wrong password `อีเมลหรือรหัสผ่านไม่ถูกต้อง`; unlinked screen `รอแอดมินผูกบัญชีกับชื่อของคุณ` + the user's email + logout button; account menu items `โหมดสว่าง`/`โหมดมืด`, `ออกจากระบบ`.
- TopBar team switcher lists `me.teams` (admin: all teams + `ทุกทีม`), saves `viewTeamId`; search box rendered disabled with placeholder `ค้นหารหัส / ชื่อเรื่อง…` (wired in phase 2).

- [ ] **Step 1: Write failing tests** (mock `useMe`/`useSession` via a test provider): member → sidebar shows `📋 งานประจำ` and not `💸 ค่าใช้จ่าย`/`⚙ หลังบ้าน`; lead → shows both; unlinked → renders `รอแอดมินผูกบัญชีกับชื่อของคุณ` and no sidebar; no session → `/` redirects to login showing `เข้าสู่ระบบ`; login error from mocked `signInWithPassword` shows `อีเมลหรือรหัสผ่านไม่ถูกต้อง`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5: Manual check** against local stack: `npm run dev`, log in as `member1@test.local` / `test1234` → sidebar has 6 work items, theme toggle persists after reload; log in as a fresh signup-less unlinked user (insert via Studio) → unlinked screen. Screenshot for the user.
- [ ] **Step 6:** Commit: `feat: login, role-based shell with theme B, unlinked screen`.

---

### Task 7: Back office — Teams

**Files:**
- Create: `src/features/admin/AdminLayout.tsx` (tabs: `ทีม`, `คน`, `บัญชี` — last only for admin), `src/features/admin/teams/TeamsPage.tsx`, `src/features/admin/teams/api.ts`
- Test: `src/features/admin/teams/TeamsPage.test.tsx`

**Interfaces:**
- Produces in `api.ts`: `useTeams(): UseQueryResult<Team[]>` (live only, by `sort`), `createTeam(name: string)`, `updateTeam(id: string, patch: { name?: string; sort?: number; split_rotate?: string[]; split_last?: string | null })`, `softDeleteTeam(id: string)`; all mutations invalidate `['teams']` and `['me']`; Postgres errors are surfaced via `toast.error(err.message)` (the Thai guard messages pass through as-is).
- UI: table of teams (name, member count, leads); admin sees `+ เพิ่มทีม` and delete; lead sees edit only on own teams (`canEditTeam`); split-order editor = ordered list of team members with up/down + "คนสุดท้ายคงที่" select (`split_last`).

- [ ] **Step 1: Failing tests** (mocked api): lead1 sees `แก้ไข` for ทีม1 only and no `+ เพิ่มทีม`; admin sees `+ เพิ่มทีม`; delete error `ทีมนี้ยังมีสมาชิก ย้ายหรือเอาออกก่อน` is shown as a toast.
- [ ] **Step 2–4:** Run FAIL → implement → PASS.
- [ ] **Step 5: Manual check** on local stack as lead1 and admin (rename, reorder split, try delete ทีม1 → Thai error). Commit: `feat(admin): teams page`.

---

### Task 8: Back office — People and membership

**Files:**
- Create: `src/features/admin/people/PeoplePage.tsx`, `src/features/admin/people/api.ts`
- Test: `src/features/admin/people/PeoplePage.test.tsx`

**Interfaces:**
- Produces in `api.ts`: `usePeople(): UseQueryResult<PersonRow[]>` where `PersonRow = { id; name; userLinked: boolean; teams: { teamId; teamName; role: Role }[] }`; `createPerson(name: string)` (trims; maps `23505` → `ชื่อนี้มีอยู่แล้ว`); `renamePerson(id, name)`; `addMember(teamId, personId, role: Role)`; `removeMember(teamId, personId)`; `setRole(teamId, personId, role)` (admin only).
- UI: filter by team; rows show name, teams with role badges (`หัวหน้า` / `สมาชิก`), linked-account dot. Lead: `+ เพิ่มคน`, "เพิ่มเข้าทีม" picker lists only people in no team, remove member. Admin additionally: any person → any team, role select, soft-delete person (only when in no team). Moving a person between teams is remove+add in phase 1 (story move RPC comes in phase 2 — show note `ย้ายทีมแบบพาเรื่องไปด้วยจะมาในช่วงถัดไป`).

- [ ] **Step 1: Failing tests:** creating `" เหนือ "` calls `createPerson('เหนือ')`; duplicate error displays `ชื่อนี้มีอยู่แล้ว`; lead's add-to-team picker excludes people already in a team; member role select hidden for lead.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Manual check** on local stack (lead1 adds `คนว่าง` to ทีม1; lead1 cannot see role select; admin promotes to lead). Commit: `feat(admin): people and team membership page`.

---

### Task 9: Back office — Accounts (admin only)

**Files:**
- Create: `src/features/admin/accounts/AccountsPage.tsx`, `src/features/admin/accounts/api.ts`
- Test: `src/features/admin/accounts/AccountsPage.test.tsx`

**Interfaces:**
- Consumes: `admin_list_accounts`, `admin_link_account` (Task 4).
- Produces: `useAccounts()`, `linkAccount(userId: string, personId: string | null)`, `setAccountFlags(userId, { is_admin?: boolean; is_backup?: boolean })` (updates `profiles`).
- UI: table email / display name / linked person (select of people, `— ไม่ผูก —`) / admin toggle / backup toggle / last sign-in. Route guarded: non-admin navigating to `/admin/accounts` sees `เฉพาะแอดมิน`. Header note: `เพิ่มบัญชีใหม่: เชิญจาก Supabase Dashboard → Authentication แล้วกลับมาผูกชื่อที่นี่`.

- [ ] **Step 1: Failing tests:** admin sees rows from mocked RPC and changing the select calls `linkAccount`; lead routed to page sees `เฉพาะแอดมิน`; error `ต้องมีแอดมินอย่างน้อย 1 คน` shown as toast.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5:** Manual check on local stack. Commit: `feat(admin): accounts linking page`.

---

### Task 10: Deploy — GitHub repo, Pages, production migration, first admin

**Files:**
- Create: `.github/workflows/deploy.yml`, `docs/ops/production-setup.md`
- Modify: `README.md`

**Interfaces:**
- Workflow: on push to `main` → `npm ci`, `npm run typecheck`, `npm test -- --run`, `npm run build` with env from **repo variables** `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` → `actions/upload-pages-artifact` (`dist`) → `actions/deploy-pages`.

- [ ] **Step 1: Ask the user** before creating anything on GitHub: "สร้าง repo public `PHUPHA-KT/team-hub` แล้ว push + เปิด Pages ไหม". Only on yes: `gh repo create PHUPHA-KT/team-hub --public --source . --push`, set Pages source = GitHub Actions, set the two repo variables (anon key copied from the old site's `src/js/supabase-shim.js` — public by design).
- [ ] **Step 2:** Push workflow; `gh run watch --exit-status` → success; `curl -s https://phupha-kt.github.io/team-hub/ | grep -c "Team Hub"` ≥ 1.
- [ ] **Step 3:** Write `docs/ops/production-setup.md` (user-run, in order): (1) `npx supabase login`, (2) `npx supabase link --project-ref ksidfxawxogrrjlcdgcs` (user types DB password), (3) `npx supabase db push --dry-run` and confirm the list is exactly the 3 phase-1 migrations and touches no `app_kv` objects, (4) `npx supabase db push`, (5) in Dashboard SQL editor run `update profiles set is_admin = true where user_id = (select id from auth.users where email = '<your email>');` (email typed by the user, never committed). Walk the user through it; do not run push or the SQL for them.
- [ ] **Step 4: Smoke test on production** with the user logged in (user signs in themselves): admin sees `⚙ หลังบ้าน` → `บัญชี` lists real accounts; old site `https://phupha-kt.github.io/WEB_teamSec/` still loads and works (no change). Create real teams/people now or leave for phase 5 migration — ask the user.
- [ ] **Step 5:** Commit: `ci: deploy to GitHub Pages; docs: production setup`.
