# Phase 5 legacy data shape (for the importer author)

Scope: the exact shape of the old app's stored data and how it maps onto the new schema. Behavior of the old UI is in `phase2/3/4-legacy-behaviors.md`; blockers about code-key claims are in `phase5-import-notes.md`. This file does not repeat those, it adds the data-level facts.

Rules for this document:
- **No real values.** Every example is fabricated (`<person-A>`, `r_ex1`, `18-101-sample`). Counts in section 6 come from one real export taken on 2026-12-14 (read for structure only).
- Cites are `file:line` relative to the old repo's `src/js/app/` (e.g. `20:3` = `20-storage.js` line 3), or `shim:` = `src/js/supabase-shim.js`, `stg:` = `src/js/staging.js`, `tools:` = `tools/backup/`.
- Old repo is read-only. The importer must not write to it or to the live `app_kv`.

Real-export facts used below: the file is an app **export** (section 7 explains the 2 file formats), not a raw `app_kv` dump. It has `data` keys for 12 collections but **no `trash` and no `activity`**, and none of the `split_next*`, `schedule_note`, `last_reset_week` rows (only `resetWeek` in the header). Those rows are only visible by reading `app_kv` itself. Whatever is said about them below comes from source, not from the sample file.

---

## 1. `app_kv` rows

Table (`supabase-setup.sql:9-15`): `app_kv(scope text, key text, value text, updated_at timestamptz, pk(scope,key))`. `value` is always **text**; JSON values are stringified JSON. RLS: select/insert/update for `scope='global'` or `scope='u:<auth uid>'`; no delete policy (`supabase-setup.sql:34-52`). A trigger copies `appdata` / `stg_appdata` into `app_kv_history` at most every 30 min, keeps 7 days (`supabase-setup.sql:99-124`); history is not an import source.

Access wrapper (`shim:` `window.storage.get/set(key, value, shared)`): `shared=true` -> scope `global`; `shared=false` -> scope `u:<uid>` (`shim` `scopeOf`). `setIfUnchanged` = optimistic write guarded by `updated_at`.

### 1.1 Global rows (scope `global`) the importer cares about

| key | value type | writer / reader | notes |
|---|---|---|---|
| `appdata` | JSON object (stringified) | read `20:63`, `20:151`; write `20:179` (guarded) and `24:106` (restore, plain set) | The whole data set, see section 2. Top-level keys = `DATA_KEYS` (`20:3`). Unknown extra top-level keys are preserved by the saver (`20:161`), so a newer client may have added keys the importer has never seen: iterate keys, do not hardcode. |
| `split_next` | integer as decimal string, e.g. `"2"` | read `11:20`; write `11:151`; key built by `11:15` | Next-first-person index for **team id 1**. Parsed with `parseInt`, normalised `((n % len)+len)%len` where `len = rotate.length || 1` (`11:21-22`). Absent = 0. |
| `split_next_<teamId>` | same | same | One row per team whose id != 1, e.g. `split_next_2`. |
| `schedule_note` | plain text (not JSON) | read `08:169`; write `08:186` | One shared free-text note, trailing whitespace trimmed on save. Absent = UI shows a built-in default (not stored). The default is code, not data: do not import it. |
| `last_reset_week` | `YYYY-MM-DD` Monday, plain text | read `18:77`, `22:43`; write `18:85`, `22:48`, `24:72` | The week the stored statuses belong to (section 4). Written by whichever client first notices a new week; also forced to the current week by a restore. |
| `backup_status` | JSON `{"at":"<ISO>","counts":{...}}` | write `tools:backup.mjs` last block; read `23:7` | Section 7. Not data. |
| `<anything else>` | | | Keys with prefix `stg_` belong to the **staging** site (`stg:2-8` wraps every key as `stg_<key>`; `stg_appdata`, `stg_split_next`, `stg_schedule_note`, `stg_last_reset_week`, `stg_backup_status`). The staging data is a separate test copy. Importer must read the **unprefixed** keys and must refuse a run that picks `stg_` keys by mistake. |

Old pre-`appdata` layout (`20:68-80`): if `appdata` is missing the client assembles it from one row per `DATA_KEYS` entry. Treat as a dead fallback; flag it if `appdata` is absent but `recurring_stories` etc. rows exist.

### 1.2 Per-user rows (scope `u:<uid>`) -> `user_prefs`

Only readable by that user (RLS), so an admin-key importer cannot see them unless it uses SQL/service-side access. Optional.

| key | value | writer | new target |
|---|---|---|---|
| `theme` | `'dark'` or `'light'` (default light when absent) | `17:12`, read `17:17` | `user_prefs.theme` (check ('dark','light')) |
| `view_team` | team id as string; `'0'` = all teams | `16:48`, `25:92`, `27:12`; read `16:40` | `user_prefs.view_team_id` (needs team uuid via `teams.legacy_id`; `0` -> null) |
| `auto_today` | `'1'` / `'0'` (absent = on) | `26:123`; read `18:103` | `user_prefs.auto_today` |
| `me` | a person name (the user's "who am I") | `27:8`, `18:99`; read `18:92` | No column. Useful hint to link `people.user_id` later (name -> account) |

---

## 2. The `appdata` blob

One JSON object. All 14 `DATA_KEYS` are arrays of objects (`20:3`). Each collection is merged by `id` (or `trashId` for trash) when two clients write at once (`19:1-71`).

Id format: `uid(prefix)` = prefix + `Date.now().toString(36)` + 4 random base36 chars (`16:305`), i.e. short lowercase alphanumerics like `r_ex1k2m3ab` (the 1st char(s) are the prefix, see below). Never UUIDs. Seed-era ids can be shorter or have other prefixes. Ids are the only handle across collections (`storyId`, `promotedId`, `fromScheduleId`). Prefix per collection:

| collection | prefix | where |
|---|---|---|
| `recurring_stories` | `r` | `30:173` |
| `new_stories` | `n` | `31:226` |
| `schedule_entries` | `s` | `35:151` |
| `expenses` | `e` | `31:415` |
| `coin_usage` | `cu` | `38:37`, `38:148` |
| `income` | `in` | `39:112`, `39:184` |
| `day_links` | `dl` | `28:198` |
| `day_links_archive` | `dla` | `28:105` |
| `activity` | `a` | `28:38` |
| `trash` entries | `t` (key `trashId`) | `21:22` |
| `team2_members` | `t2` | `16:171` (saveTeams) |
| `ledger` | `lg_*`, `lb`, `ls`, `lx`, `lp` | `41:` (not imported) |

Ids are only unique within a collection; do not assume cross-collection uniqueness (restored items can get a regenerated id, `21:` restore).

### 2.1 `recurring_stories[]` -> `stories` (+ `story_status`, `backlog_episodes`)

Created by `30:173` as `{id, ...data, chapter:'', status:'pending', pendingSinceDate:null, pendingEpisodes:[]}`; `data` comes from the edit form (`30:149-163`). `Object.assign` on edit, so absent optional keys simply stay absent.

| field | type | optional? | meaning / notes |
|---|---|---|---|
| `id` | string | no | `legacy_id` |
| `code` | string | no (may be `''`) | free text, convention `[วัน-]<series>-<serial>[-name]`, series `18` and `11` (`34:9`); other shapes exist. Real export: no empty, no surrounding whitespace. |
| `name` | string | no, may be `''` | translated title |
| `origName` | string | no key-wise in the sample (always present), may be `''` | original-language title. Load migration moves a CJK-only `name` into `origName` (`18:56`). |
| `day` | string | no | first day; always `days[0]` (`03:` normalizeDays). Date-type stories have `day='ตามวันที่'`. |
| `days` | string[] | **absent for single-day and for date-type** | only written when >1 day. 5 items in the sample. |
| `statusByDay` | `{day:status}` | only with `days` | may be `{}`; missing key = pending (`03:14-27`). |
| `status` | `'pending'\|'done'\|'skipped'\|'delayed'` | no | single-day: the real status. Multi-day: derived summary (all days done -> `done`, else `pending`), ignore it. Date-type: mirrors the latest occurrence, ignore it. Legacy `done` boolean was migrated at load (`18:60`). |
| `monthDates` | int[] | only date-type | 1..31 sorted unique |
| `monthDatesSince` | `YYYY-MM-DD` | only date-type | first time it became date-type |
| `dateStatus` | `{YYYY-MM-DD: status}` | only date-type | per-occurrence status, newest 6 keys kept (`03:25-27`) |
| `person` | string | no, `''` = unassigned | one team-member name |
| `team` | int | **absent = team 1** (`16:8-9`) | team id, int |
| `link`, `gdrive` | string | no, may be `''` | |
| `chapter` | string | no | always `''`, no UI. Drop. |
| `pendingEpisodes` | `(number\|string)[]` | no | backlog, see 2.1.2 |
| `pendingOwners` | `{epKey: personName}` | absent unless a foreign backlog exists | see 2.1.2 |
| `pendingSinceDate` | `YYYY-MM-DD\|null` | **sometimes absent** (12 of 106 in sample) | vestigial (`phase2` ref s0/§262): not displayed. Drop. |
| `lastEp` | number\|string | absent when unset | last finished episode. Numbers incl. decimals (`9.5`); strings possible (`พิเศษ`-style). |
| `dropped` | `'ended'\|'lc'\|'hiatus'\|'finished'` | absent when active | key is `delete`d on un-drop (`29:77-78`), never null. Treat null/empty as none anyway. |
| `pauseUntil` | `YYYY-MM-DD` | absent when not paused | expired values stay in data (8 of 10 in the sample are in the past) |
| `lcCheck` | `{at:ISO, by:string, found?:true}` | absent until first check | `by` = **login display name**, not necessarily a team member (`05:66`, `28:20`). |
| `seasonCheckedAt` / `seasonCheckedBy` | ISO / string | absent | `07:45-46`; `By` deleted when unknown |
| `coinsPerEp` | number > 0 | absent when unset (key deleted `30:169`) | |

Sample keys not produced by current source: `pendingOwner` (singular string) on 1 story, see section 6.

#### 2.1.1 Statuses and days
See section 4. Day vocabulary (`01:12`): 7 weekday names + `ตามวันที่`, `ไม่ระบุวัน`, `จบแล้ว`. `DAY_EXCLUSIVE` rule: the last three cannot be combined with another day (`03:63`).

#### 2.1.2 Backlog (`pendingEpisodes`, `pendingOwners`)
- Elements are **numbers or strings**, never both forms of the same value (`epKey`, `01:61`: number -> `n:<value>`, string -> `s:<trimmed lowercased>`). Parser `parseEpisodeInput` (`01:74-86`) stores numeric text as numbers (> 0 only) and other text (<= 30 chars) as strings. So numeric-looking strings should not occur, but an old value could still exist.
- `pendingOwners` (`02:1-7`): key = `epKey` (`n:12`, `n:9.5`, `s:xx`), value = the previous owner's name. Absent key = episode belongs to `item.person`. Whole field absent when empty. This is how "owner_person_id" in the new table arises.
- Episode has no timestamps and no author. `added_at/added_by` cannot be recovered.

#### 2.1.3 Relationships
- `person` -> a name that should equal a `teams[].members[]` entry (renaming a member in the UI does **not** rewrite stories; removing a member from a team makes their stories "unassigned" in the UI but the string stays in data, hint text of `openTeamsEditor`, `16:`).
- `team` -> `teams[].id`. Story moves team automatically when its person moves team (`16:174`).
- `id` -> referenced by: `new_stories[].promotedId`, `coin_usage[].storyId`, `income[].storyId`.
- `code` -> referenced by: `new_story_history[].promotedCode` (exact string, by code not id).
- Cross-list identity is by **code serial**, not ids: schedule -> new story -> recurring reuse the same `18-N` / `11-N` on purpose (`10:1-3`, `34:`). Same-number detection regex: `(?:^|-)<series>-(\d+)(?!\d)` (`10:10-12`, `34:9-12`), the same as SQL `code_keys()`.

### 2.2 `new_stories[]` -> `new_stories` (+ `new_story_ticks`)

Created `31:226`: `{id, ...{code,link,gdrive,days?,monthDates?}, name:'', createdAt:<ISO>, contrib:{<member>:false,...}}` then `setTeam`. Edit via `Object.assign` (`saveNewStory`, `31:204`).

| field | type | optional? | notes |
|---|---|---|---|
| `id` | string | no | `legacy_id` |
| `code` | string | no, required in UI | card title |
| `name` | string | no | always `''`, no UI. Drop. |
| `link`, `gdrive` | string | no | |
| `days` | string[] | absent when none chosen | planned day(s), same vocab minus `จบแล้ว`; no `statusByDay` here |
| `monthDates` | int[] | only with `ตามวันที่` | |
| `team` | int | absent = 1 | |
| `createdAt` | ISO | **absent on old cards** (9 of 17 in sample) | |
| `contrib` | `{<name>: bool}` | no | initialised for all current team members with `false`; a tick sets true; **keys are names at creation time**, not necessarily current members |
| `contribAt` | `{<name>: ISO}` | absent until first timed tick | key removed on untick (`31:170`). Old ticks (before this field existed) have `contrib` true but no `contribAt` entry (56 of 66 true ticks in sample). |
| `split` | `{from:int,to:int,order:string[],at:ISO,by:string}` | absent until first split | `order` = person names, first = gets most episodes (`11:141`). `by` = login display name (`28:20`), often not a team member. |
| `promotedId` | string (recurring id) | absent unless promoted while ticks still missing (`30:184`) | **0 present in the sample**; promoted cards with all ticks are moved to trash instead (`30:188`) |
| `fromScheduleId` | string (schedule id) | absent unless created from a schedule entry (`31:230`) | |

Relations: `fromScheduleId` -> `schedule_entries[].id`; `promotedId` -> `recurring_stories[].id`; `new_story_history[].id` = this card's `id`. Members of a card = the team's **current** members, not `contrib` keys (`16:19`, `31:12`).

### 2.3 `new_story_history[]` -> (no table; enrichment only)

One record per card, same `id` as the card, snapshot-maintained by `syncNewStoryHistory` (`15:4-70`); never pruned. Shape: `{id, code, link, createdAt:ISO|'', split:{from,to,order}|null, contribAt:{name:ISO}, doneAt:ISO|'', promotedCode:string, removedAt:ISO|'', updatedAt:ISO, team?:int}`.
Use for the importer:
- It is the only place that keeps **cards that no longer exist** in `new_stories` (promoted + fully ticked, or removed). Sample: 31 records, 17 match live cards, 14 are history-only (all done, all carry a `promotedCode` that matches exactly one recurring `code`).
- `doneAt` is the best source for `new_stories.done_at` and for the tick time of old ticks that lack `contribAt` (all 56 such ticks in the sample belong to cards with a non-empty `doneAt`).
- `promotedCode` -> `stories.legacy_id` via exact `code` match gives `promoted_story_id`.
- Spec §7 says history needs no table; the question of whether to materialise history-only records as `new_stories` rows is in section 8.

### 2.4 `schedule_entries[]` -> `schedule_entries`

Created `35:151`; shape `{id, date, firstDate, title, person, status, link, note, sentToNew?}`.

| field | type | notes |
|---|---|---|
| `id` | string | `legacy_id` |
| `title` | string | **this is the code** (no separate code field), may hold a title; required |
| `date` | `YYYY-MM-DD` or `''` | open date |
| `firstDate` | `YYYY-MM-DD` or `''` | first-episode date; key present with `''` on 35 of 55 in sample |
| `person` | string or `''` | any member of any team |
| `status` | `'planned'\|'preparing'\|'firstout'\|'opened'` | missing/unknown renders as `planned` |
| `link`, `note` | string | |
| `sentToNew` | bool | absent = false; set `true` when a new story was created from it (`31:230`). Never cleared when the card is later deleted: 30 of 34 `true` rows in sample have no live new story. |

No team field, no timestamps.

### 2.5 `teams[]` and `team2_members[]`

`teams = [{id:int, name, members:string[], splitRotate?:string[], splitLast?:string}]` (`16:2`). `members` order = display order and (if `splitRotate` is shorter) the order used to append unlisted members to the rotation (`11:9-14`). Names must be unique across teams (`16:148`). Team 1 default (`16:5`) is created at first load (`16:23`).
`team2_members = [{id:'t2…', name}]`: old pre-`teams` list of team 2, kept as a compat mirror (`16:` saveTeams). Ignore unless `teams` is empty/stale.

### 2.6 `expenses[]` -> `expenses`
`{id, platform, amount, date, note, coins?, reimbursed?}` (`31:415`). `platform` free text (case as typed), `amount` number > 0, `date` `YYYY-MM-DD` or `''`, `note` string, `coins` number > 0, key **deleted** when unset, `reimbursed` bool, **key absent until first tick**. No team, no timestamps.

### 2.7 `coin_usage[]` -> `coin_usage`
`{id, at:ISO, date:'YYYY-MM-DD', team:int, platform:'ridi'|'lezhin'|'toptoon'|'mrblue', coins:number, eps:string[], code:string, storyId?:string, note?:string, by:string}` (`38:36-38`, `38:148`). Auto rows: `eps` non-empty, `storyId` set, no `note`. Manual rows: `eps` `[]`, no `storyId`, `note`; `coins` may be negative (refund). `by` = `myPerson || login name || ''`. `team` is an int (never absent on these rows). Sample: empty.

### 2.8 `income[]` -> `income`
`{id, month:'YYYY-MM', storyId, code, team:int, amount, at:ISO, by}` (`39:2`). One row per `(storyId, month)` is a convention only, not enforced. Sample: empty.

### 2.9 `day_links[]` -> `day_links`; `day_links_archive[]` -> `day_links_archive`
- Link: `{id, day, url, label}` (`28:198`). `day` = one of the 7 weekday names. `label` may be `''`. **Order = array order** (no sort field). Team-wide, no team.
- Archive snapshot: `{id, savedAt:ISO, by:string, links:[{day,url,label}]}` (`28:105-110`), at most 52 kept. `by` = `myPerson || 'ไม่ระบุ'` (placeholder literal when nobody set "who am I").

### 2.10 `trash[]`, `activity[]`, `ledger[]` (not imported, spec §9; shapes for reference)
- `trash`: `{trashId, coll:'recurring'|'newstories'|'expenses'|'schedule', deletedAt:ISO, label, item:<full old object>}` (`21:21-28`). Pruned to 30 days / 200 entries (`21:10-18`). `item` can hold any of the person-name fields above.
- `activity`: `{id, who, text, at}` (`28:37-43`), 30 days / 1500 max (`28:28`). `who` is a login display name.
- `ledger`: mixed rows split by `kind` (`cfg`, `member`, `site`, `story`, `bal`, `exp`, `fixed`, `pay`, `sync`); has its own member and payer names; no target table, spec says it stays in the Google Sheet. Do not import, but ignore silently, do not crash on it.

---

## 3. People: everywhere a person name appears

The `people` table needs one row per distinct person. All places (old field -> what kind of string):

| location | name kind | target use |
|---|---|---|
| `teams[].members[]` | team member (canonical) | `people` + `team_members` |
| `teams[].splitRotate[]`, `teams[].splitLast` | team member | `teams.split_rotate`, `teams.split_last` |
| `team2_members[].name` | old team-2 list | fallback only |
| `recurring_stories[].person` | team member (or `''`) | `stories.person_id` |
| `recurring_stories[].pendingOwners{}` values | team member (previous owner) | `backlog_episodes.owner_person_id` |
| `recurring_stories[].lcCheck.by` | login display name (may be an email local-part) | `lc_checked_by` (nullable) |
| `recurring_stories[].seasonCheckedBy` | team member (`myPerson`) | `season_checked_by` |
| `new_stories[].contrib{}` keys | member **at creation time** | `new_story_ticks.person_id` |
| `new_stories[].contribAt{}` keys | same | tick time |
| `new_stories[].split.order[]` | members at split time | `split.order` (uuid[]) |
| `new_stories[].split.by` | login display name | `split.by` (person uuid or drop) |
| `new_story_history[].contribAt{}` keys, `.split.order[]` | as above | enrichment |
| `schedule_entries[].person` | team member of any team (or `''`) | `schedule_entries.person_id` |
| `day_links_archive[].by` | `myPerson` or placeholder literal | `saved_by_name` (text, keep raw) |
| `coin_usage[].by`, `income[].by` | `myPerson` or login name | `coin_usage.by_person` (nullable); `income` has no column |
| `activity[].who`, `trash[].item.*` | login name / any of the above | not imported |
| `ledger` members/payer/pay | ledger-only names | not imported |
| per-user `me` | member name | hint for `people.user_id` |
| `auth.users.raw_user_meta_data.name` | account display name; `supabase-setup.sql:81-84` documents that it must equal a member name exactly | linking `people.user_id` later |

How to build `people` (matches spec §9): (1) every name in `teams[].members`, (2) then every other name found in the **entity** fields above (person, owners, contrib keys, split order, schedule person) - these are real work-people even if removed from a team, (3) **do not** auto-create people from "by"-style fields (`lcCheck.by`, `split.by`, `archive.by`, `activity.who`): those are login names or the placeholder literal. Match those against existing people by exact (trimmed) name; unmatched -> null / raw text and report them. Set `people.legacy_name` = the original string. Names have no case/whitespace variants in the sample (checked), but trim/NFC-compare anyway since `people_name_check` requires `name = btrim(name)`.

Team 2 and former members: old data keeps names of people who are in no current team (sample: a card of a team that no longer exists). They still need a `people` row if you keep their ticks (FK `new_story_ticks.person_id`).

---

## 4. Weekly status -> `story_status`

### 4.1 How the old app stores "this week"
- There is **no week key per status**. Statuses are plain fields on the stories (single-day: `status`; multi-day: `statusByDay`; date-type: `dateStatus`), valid for the week named in `app_kv.last_reset_week` (global key, `YYYY-MM-DD` of a Monday).
- Week definition: work-day rolls at 20:00 Bangkok, so the week starts Monday 20:00 (`16:248-253`, `01:23-28`). `resetNonPendingToPending` (`16:256-271`) clears every non-pending single-day/multi-day status and ignores date-type stories; it runs once per new week, by whichever client loads/polls first (`18:77-86`, `22:39-52`), or on the manual reset button.
- A restore writes `last_reset_week = current week` (`24:72`) even if the file's statuses are older. The export header carries the file's own `resetWeek` (`24:7`), not the DB value.
- **Staleness caveat:** if nobody opened the app since last Monday 20:00, the stored statuses still belong to the *previous* `last_reset_week`. The importer must use the stored `last_reset_week` as `week_start`, not "today's" week, and should warn when it differs from the current week. In the sample the header `resetWeek` is a Monday and equals the work-week of the export time.

### 4.2 New table (`20261215000100_work_schema.sql:49-59`)
`story_status(story_id uuid, week_start date, day text, status text check in ('done','skipped','delayed'), set_by uuid default auth.uid(), set_at timestamptz default now(), pk(story_id, week_start, day))`. **`pending` = no row.** `day` = weekday name, or `ไม่ระบุวัน` / `จบแล้ว`, or a `YYYY-MM-DD` for date-type stories. `week_start` = Monday date. RPC computes `week_start` as the Monday of the **work-day** for normal stories and as the Monday of the **occurrence date** for date-type (`20261215000200_work_rls_rpc.sql` `v_week := v_date - (isodow-1)` vs `v_today.week_start`).

### 4.3 Mapping rules
| old shape | new rows |
|---|---|
| single-day (`days` absent, `day` a weekday/`ไม่ระบุวัน`/`จบแล้ว`) and `status` in done/skipped/delayed | 1 row: `day = item.day`, `week_start = last_reset_week`, `status = item.status` |
| multi-day (`days` present) | one row per `statusByDay[d]` that is not `pending`: `day = d`; ignore `item.status` |
| date-type (`day='ตามวันที่'`) | one row per `dateStatus[ymd]` that is not pending: `day = ymd`, `week_start = Monday of ymd` (**not** `last_reset_week`) |
| `pending` anywhere | no row |

Status vocabulary maps 1:1: `done`->`done`, `skipped`->`skipped`, `delayed`->`delayed`, `pending`->(no row). No other value was seen; reject unknown values with a report line.

Notes:
- Date-type `dateStatus` keeps up to 6 occurrences, so it holds history from earlier weeks. Sample: 15 occurrence entries, 1 in the current work-week, 14 in earlier weeks, all non-pending. Spec §9 says "current week only"; whether to import the 14 older entries is open (section 8). If imported they keep their own Monday as `week_start`.
- Date-type `status` field mirrors the newest occurrence; do not read it.
- Dropped stories can still carry a non-pending status (1 in sample); import it (harmless) or skip it (it is invisible), pick one and say which.
- `set_by` / `set_at`: unknown in old data. Leave `set_by` null; `set_at` = import time (or `last_reset_week` + nothing better).
- Expected volume in the sample: 55 rows for the current week = 45 single-day (43 done + 2 skipped) + 9 multi-day entries (8 done + 1 skipped, on 4 stories) + 1 date-type occurrence; plus 14 optional historical date-type rows (69 in total).

---

## 5. Field-by-field mapping, old -> new

Legend: **=** direct; **conv** conversion; **derive** computed; **drop** no target; **?** ambiguous (see section 8). All inserts are done as `postgres` (no JWT: guards skip, `created_by` stays null) per `phase5-import-notes.md`. Set `legacy_id` on tables that have it.

### 5.1 `people`, `teams`, `team_members`
| old | new | rule |
|---|---|---|
| distinct names (section 3) | `people.name`, `legacy_name` | = trimmed; `created_by` null; unique among live rows |
| `teams[].id` (int) | `teams.legacy_id` (text) | conv `String(id)` |
| `teams[].name` | `teams.name` | = (unique among live) |
| array index | `teams.sort` | derive (index or id) ? |
| `teams[].members[]` | `team_members(team_id, person_id, role)` | role **`'member'` for everyone**: old data has no lead concept (`?` who is lead, admin decides) |
| `members[]` order | `team_members.created_at` | **derive**: new `split_rotation()` orders unlisted members by `created_at, name, id` (`20261216000200_newstory_rls_rpc.sql:51-80`). Insert with strictly increasing `created_at` in old array order, otherwise a same-transaction timestamp makes ties fall back to name order and changes the rotation. |
| `splitRotate[]` | `teams.split_rotate uuid[]` | conv names -> person ids, keep order, drop names that are not members |
| `splitLast` | `teams.split_last uuid` | conv name -> id (`null` if absent) |
| `app_kv.split_next` / `split_next_<id>` | `teams.split_next int` | conv `parseInt`; same meaning (0-based index into the rotation, `11:21` vs RPC `save_split`). Normalise mod rotation length, absent -> 0. |
| `team2_members[]` | - | drop (compat mirror) |

### 5.2 `stories`
| old | new | rule |
|---|---|---|
| `id` | `legacy_id` | = |
| `team` (absent = 1) | `team_id` | conv via `teams.legacy_id`; **not null**: an unknown team id has no target (`?`, section 8) |
| `person` | `person_id` | conv name -> person; `''` -> null |
| `code` | `code` | = (store raw, as is); see unique index below |
| `name` | `name` | = |
| `origName` | `orig_name` | = |
| `link`, `gdrive` | `link`, `gdrive` | = (`''` stays `''`, columns are not null) |
| `days` / `day` | `days text[]` | derive: `item.days` if present else `[item.day]`; fall back `['ไม่ระบุวัน']`. Same 10-value vocabulary as `stories_days_valid`. Exclusivity of `ตามวันที่/ไม่ระบุวัน/จบแล้ว` must hold or the insert fails. |
| `monthDates` | `month_dates int[]` | = (empty `{}` if absent) |
| `monthDatesSince` | `month_dates_since date` | = |
| `lastEp` | `last_ep text` | conv `String(v)`; numbers lose trailing zeros (`12.0`->`12`, as `norm_ep`); take the raw JSON token for decimals to avoid float noise; `''`/null -> null |
| `coinsPerEp` | `coins_per_ep numeric` | = (check `> 0`) |
| `dropped` | `dropped` | = enum values identical (`ended`,`lc`,`hiatus`,`finished`); null/`''` -> null. Old "effectively dropped" (dropped AND no backlog) is computed, not stored; stories with `dropped` and open backlog keep both. |
| `pauseUntil` | `pause_until date` | = (past dates are harmless; may null them, `?`) |
| `lcCheck.at` | `lc_checked_at` | conv ISO -> timestamptz |
| `lcCheck.by` | `lc_checked_by` | conv login name -> person, else null (report) |
| `lcCheck.found` | `lc_found` | conv `!!found` |
| `seasonCheckedAt` / `By` | `season_checked_at` / `_by` | conv as above (none in sample) |
| `status`, `statusByDay`, `dateStatus` | `story_status` | section 4 |
| `pendingEpisodes`, `pendingOwners` | `backlog_episodes` | 5.3 |
| `pendingSinceDate` | - | drop (vestigial, no column; spec §7 lists `pending_since` but the migration does not create it) |
| `chapter` | - | drop |
| `pendingOwner` (singular, unknown key) | - | drop, report (`?`) |
| (no created/updated) | `created_at`, `updated_at` | default now() (old data has no timestamps) |
| `chain_id`, `code_keys` | | **derive chains**: group by shared code key across stories/new stories/schedule and `fromScheduleId`/`promotedId`/history `promotedCode`; set `app.chain_ok='on'` and the same `chain_id` per group (see `phase5-import-notes.md`) |

**Unique-index hazard:** `stories_code_live_uniq` is a unique index on `lower(btrim(code))` for live non-empty codes. Old data allows exact duplicates ("save anyway"). The sample has 3 exact-duplicate groups (6 stories) inside `recurring_stories`; they must be resolved before insert (rename, soft-delete one, or skip), and each has at least one `dropped` member. See section 6.

### 5.3 `backlog_episodes`
| old | new | rule |
|---|---|---|
| each `pendingEpisodes[i]` | row | `story_id` via `stories.legacy_id` |
| value | `ep text` | conv `String(v)`, trim, length 1..30 (strings > 30 cannot occur via UI) |
| (computed) | `ep_key` | trigger sets it (`n:` normalised numeric / `s:` lower text); do not set. Live unique per `(story_id, ep_key)`: de-duplicate equal keys first (none in sample). |
| `pendingOwners[epKey(ep)]` | `owner_person_id` | conv name -> person; **null when absent or equal to the story's person** (null = current owner) |
| - | `added_at` / `added_by` | unknown; default now() / null |
| - | `done_at`, `deleted_at` | null (only open backlog exists in old data) |

### 5.4 `story_status`: section 4.

### 5.5 `schedule_entries`
| old | new | rule |
|---|---|---|
| `id` | `legacy_id` | = |
| `title` | `code` | = |
| `date` | `open_date` | conv `''` -> null |
| `firstDate` | `first_date` | conv `''` -> null (absent -> null) |
| `person` | `person_id` | conv name -> person; `''` -> null |
| `link`, `note` | `link`, `note` | = |
| `status` | `status` enum | = for the 4 values `planned,preparing,firstout,opened`; missing/other -> `planned` |
| `sentToNew` | `sent_to_new` | conv absent -> false |
| - | `team_id` | null (nullable; old has no team). Could derive from the person's team (`?`) |
| `chain_id` | | derive (5.2) |

### 5.6 `new_stories`, `new_story_ticks`
| old | new | rule |
|---|---|---|
| `id` | `legacy_id` | = |
| `team` (absent=1) | `team_id` | conv, **not null** (dangling id: `?`) |
| `code`, `link`, `gdrive` | same | = |
| `days` | `days` | = if present and non-empty, else column default `{ไม่ระบุวัน}` (old "not chosen") |
| `monthDates` | `month_dates` | = |
| `name` | - | drop (always `''`) |
| `createdAt` | `created_at` | conv ISO; absent -> import time or earliest known time from history `createdAt`/`doneAt` (`?`) |
| `split.from/to` | `split.from/to` | = ints |
| `split.order[]` | `split.order` | conv names -> person uuid[] (names with no person row: reject/ report) |
| `split.at` | `split.at` | = ISO string (new RPC stores `now()` as timestamptz, JSON string either way) |
| `split.by` | `split.by` | conv login name -> person uuid, else null/omit (new schema stores a person id) |
| `promotedId` | `promoted_story_id` | conv via `stories.legacy_id`; if absent, derive from history `promotedCode` -> story by exact code (only for rows that exist, see section 8) |
| `fromScheduleId` | `from_schedule_id` | conv via `schedule_entries.legacy_id` (all 4 in sample resolve) |
| `contrib{name:true}` | `new_story_ticks` row | per true value; `person_id` from name; `ticked_at` = `contribAt[name]` else history `contribAt[name]` else history `doneAt` else card `createdAt` else import time |
| `contrib{name:false}` | - | no row |
| (history) `doneAt` | `done_at` | derive: `doneAt` from the matching history record, else max tick time if **all current members** ticked, else null. The new schema recomputes it only on a tick (`phase5-import-notes.md`) |
| `chain_id` | | derive (5.2) |

### 5.7 `team_notes`
`app_kv.schedule_note` (single global text) -> `team_notes(team_id, text)`: **which team?** `?` (section 8). Absent row -> no import (do not import the UI default).

### 5.8 `day_links`, `day_links_archive`
| old | new | rule |
|---|---|---|
| `day`, `url`, `label` | same | = (day must be one of 7 weekdays or the check fails; sample all OK) |
| array position | `day_links.sort` | derive: index as double (global order is enough, per-day order preserved) |
| `id` | - | no `legacy_id` column on these tables: re-runs cannot upsert, they must delete+reload |
| `savedAt` | `day_links_archive.saved_at` | conv ISO |
| `by` | `saved_by_name` | = raw string (placeholder literal included); `saved_by` null |
| `links[]` | `links jsonb` | = (`{day,url,label}`; fill missing `label` with `''`) |

### 5.9 `expenses`
| old | new | rule |
|---|---|---|
| `id` | `legacy_id` | = |
| `platform` | `platform` | = raw text (1..60 chars). Coin matching is derived by lower-casing and keeping only `a-z` (`38:` `coinPlatformKey`), do not normalise the stored text |
| `amount` | `amount numeric` | = (> 0) |
| `date` | `date` | conv `''` -> null |
| `note` | `note` | = |
| `coins` | `coins` | = (null if absent) |
| `reimbursed` | `reimbursed` | conv absent -> false |

### 5.10 `coin_usage`, `income` (empty in the sample; mapping for the live data)
`coin_usage`: `id`->`legacy_id`; `team` (int) -> `team_id`; `platform` = key (must exist in `coin_platforms`; 4 keys); `coins` = (non-zero; negatives kept); `eps` = text[]; `storyId` -> `story_id` via legacy_id (**orphan if the story was deleted** -> null, `?`); `date` = date; `note` = ; `by` -> `by_person` (name -> person, else null); `at` -> `created_at`; `code` drop (derivable from story); `backlog_ep_id` stays null (old rows never linked). The old `coinsPerEp` recalculation prompt has no data trace.
`income`: `id`->`legacy_id`; `team`->`team_id`; `storyId` -> `story_id` **not null FK** (orphan rows cannot be imported, `?`); `month` = (`^\d{4}-(0[1-9]|1[0-2])$`); `amount` = (non-zero); `at` -> `created_at`; `code`, `by` drop; live-unique `(story_id, month)`: pick one row on duplicates.

### 5.11 Not imported
`trash`, `activity`, `ledger`, `team2_members`, `new_story_history` (except as enrichment), `app_kv_history`, `backup_status`, all `stg_*` keys, `chapter`, `pendingSinceDate`, `name` on new stories, per-user `me`.

Enum mapping summary (all identity, listed so the importer can assert):
- day names: 10 Thai strings identical in old and new (`stories_days_valid`).
- drop reasons: `ended|lc|hiatus|finished` identical.
- schedule status: `planned|preparing|firstout|opened` identical (new = PG enum `schedule_status`).
- story status: `pending` (no row) / `done|skipped|delayed`.
- role: new `team_members.role` has no old counterpart (see 5.1).

---

## 6. Anomalies in the real backup (counts only)

Export taken 2026-12-14; export format version 3. All numbers are from that file.

Collections: `recurring_stories` 106, `new_stories` 17, `new_story_history` 31, `schedule_entries` 55, `expenses` 43, `day_links` 8, `day_links_archive` 14 snapshots (177 links), `teams` 1 (4 members, 3 in `splitRotate`, `splitLast` not in the rotate list), `team2_members` 0, `coin_usage` 0, `income` 0, `ledger` 0, `trash` and `activity` not in the file.

Codes and duplicates
- Exact duplicate codes (case/trim-insensitive) **within** `recurring_stories`: 3 groups, 6 stories. In those groups: both `ended`; `ended` + active; `ended` + `finished`. Names differ in 2 groups, owners differ in 1, link identical in all. All duplicates have non-series codes (`c:` keys), so they would also trip `stories_code_live_uniq`.
- Within `new_stories`: 0. Within `new_story_history`: 0. Within `schedule_entries`: 1 group of 2 (same date, links differ, same chain is fine, no unique index there).
- Series-key (`18-N`/`11-N`) groups sharing a key within one list: 0.
- Exact code equal across lists: new vs recurring 0; schedule vs recurring 0; schedule vs new 4 (title = new code).
- By shared code key across lists: 58 keys appear in more than one list (R+N 7, R+S 46, N+S 11, all three 3). Connected components over (R, N, S, `fromScheduleId`): 113 chains = R only 53, R+S 43, N+S 8, N+R 4, N+R+S 3, N only 2. Size distribution: 52 singles, 57 pairs, 4 triples. So grouping by shared key reproduces the "same number reused on purpose" structure with no extra merges (no code has 2 series keys).
- Codes: 79 stories have a series key (`s:`), 27 have only `c:` keys (shape `#-#`). All 55 schedule titles have a series key.
- Code with leading/trailing whitespace: 0. Empty code: 0.

Teams and people
- Stories with a `team` key: 0 (all team 1). New stories with a `team` key: 1 (team id 2). History records with `team`: 1 (same card). **Team 2 does not exist in `teams`** (dangling reference). That card's `contrib` has 3 keys, none of them a current member; 2 are ticked.
- Stories with empty `person`: 12; person not in any team: 0.
- Schedule entries with `person`: 0 (all `''`), not in team: 0.
- Names not in any team: 6 distinct strings in total across `contrib`, `contribAt`, `lcCheck.by`, `split.by`, `day_links_archive.by`: 3 are the dangling-team card's tick keys (also present in its history `contribAt`, 2 of them), 1 is `lcCheck.by` (ASCII, looks like an account name), 1 is `split.by` (ASCII, on 5 of 6 splits; the 6th `split.by` is a team member), 1 is the placeholder default used for **all 14** archive snapshots' `by`.
- `split.order` names not in the team: 0 (all 6 splits list exactly the 4 members). History `split.order` not in team: 0.

Episodes
- `pendingEpisodes`: 9 stories have any, 15 episodes in total, all JSON **numbers (integers)**; strings 0, decimals 0, duplicate epKeys 0, > 30 chars 0.
- `lastEp`: present on 76 stories: 71 integers, 5 decimals (non-integer floats), 0 strings, 0 empty/null, 0 <= 0.
- `pendingOwners` (plural): 0 stories. `pendingOwner` (singular, unknown to the source): 1 story, value is a current member, that story has no backlog.

Status / days
- `status`: pending 56, done 48, skipped 2, delayed 0.
- `dropped`: 22 (ended 12, lc 5, finished 5, hiatus 0). `dropped` stories with backlog: 0.
- `day`: weekdays 85 (Mon 17, Tue 9, Wed 13, Thu 12, Fri 13, Sat 9, Sun 12; multi-day stories counted under their first day), `ไม่ระบุวัน` 6, `จบแล้ว` 11, `ตามวันที่` 4. `days` key on 5 (lengths 2,2,2,3,6). `statusByDay` on those 5: 9 entries (8 done, 1 skipped); on 4 of 5 stories some of their days have no entry (= pending).
- Date-type: 4 stories, `days` key absent (only `day`), `monthDates` 12 entries all 1..31, `dateStatus` 15 entries, all non-pending, 1 in the current work-week, 14 earlier, none in the future; every `dateStatus` key's day-of-month is in the story's `monthDates`.
- `pauseUntil` 10 (8 in the past at export time, 2 future). `pendingSinceDate`: missing on 12, `null` on 60, a date string on 34 (all 34 are on `pending` stories).
- `lcCheck` on 1 story (`found:true`, that story is `dropped:'lc'`); 5 stories are `dropped:'lc'`.
- Empty strings: `name` empty on 1 story (its `origName` is set, so `stories_name_present` holds); `origName` empty 0; `chapter` empty on all 106; `link`/`gdrive` empty 0 on stories; new stories `name` empty on all 17, `link` empty 10, `gdrive` empty 2; schedule `link` empty 2, `note` non-empty 4, `date` empty 0, `firstDate` key present on 35 with `''` on all 35.
- `coinsPerEp`, `seasonChecked*`: 0.

New stories and history
- Live cards 17: all-tick complete 16 (the 17th is the dangling-team card). `promotedId` present: 0. `fromScheduleId`: 4, all resolve to a schedule entry, no schedule entry targeted twice.
- `createdAt`: present on 8 of 17 live cards. History `createdAt` non-empty 22 of 31 (the 9 empty ones are live cards).
- Ticks: 67 `contrib` values (66 true), 56 true ticks have **no** timestamp in the card; history does not have them either; all 56 sit on cards whose history `doneAt` is set. 2 true ticks are by names not in any team.
- `split` on 6 live cards: all keys `{from,to,order,at,by}`; ints; `to >= from`; `from` can be 0. History split (no `at`/`by`) on 20 of 31 (6 live + 14 history-only).
- History: 31 records, 17 live, 14 history-only. `doneAt` non-empty 30; the 1 empty one is the live dangling-team card. `removedAt` non-empty 0. `promotedCode` non-empty 14 and each matches exactly one recurring `code`; none ambiguous; none of the promoted stories is dropped. Every history-only record's code shares a key with its promoted story, and with a schedule entry.
- History records live in both collections with identical code/link and identical split.

Schedule
- 55 entries: `status` all `opened`; `sentToNew` true 34, absent 21, never explicit `false`. `sentToNew=true` with no live new story pointing at it: 30. All dates are valid `YYYY-MM-DD`.

Expenses / links
- 43 expenses: amounts all integers > 0, `date` empty on 14, `coins` absent on all, `reimbursed` true on all 43, 4 distinct platform strings and all 43 normalise to a known coin platform key, no surrounding whitespace, `note` empty on all.
- 8 day links, all weekday days (no `จบแล้ว`/etc.), `url`/`label` non-empty. Archive: link counts per snapshot 9..18, every link `{day,url,label}`, all days weekdays.

IDs: no duplicate ids in any collection; recurring id prefixes are `r…` plus a variety of legacy shapes (`rm…`), so do not assume a fixed length.

---

## 7. The old backup tool

**What it does** (`tools:backup/backup.mjs`, README in the same folder): logs in to Supabase Auth with email+password (`POST /auth/v1/token?grant_type=password` using the anon key), reads **every row of `app_kv` with scope `global`** through the REST API (plain RLS, no service-role), parses each `value` as JSON when possible, refuses to write if there are no rows or if `appdata.recurring_stories` is not an array, then writes files and updates the status row.

**Where it runs**
- Designed for GitHub Actions in a separate private repo: `tools:backup.yml` -> `.github/workflows/backup.yml`, cron `0 20 * * *` UTC = 03:00 Bangkok, `workflow_dispatch`, commits `backups/` every day (even if unchanged) to keep the schedule alive; secrets `BACKUP_EMAIL`/`BACKUP_PASSWORD`, variables `SUPABASE_URL`/`SUPABASE_ANON_KEY`.
- **Currently** (README "ตอนนี้รันจากเครื่อง"): the Actions workflow is disabled by a billing hold; a Windows Task Scheduler job runs `tools:run-backup.ps1` daily at 12:00 (a missed run executes at next boot). The script reads credentials from a gitignored `backup.env` beside it, runs `node backup.mjs`, then `git add/commit/pull --rebase/push` best-effort, appends results to `backup.log`, and shows a Windows balloon notification on failure. The Task Scheduler job's name and the repo location are in the README; the machine itself is the user's PC (when it is off, no backup and no status update).

**Auth**: a dedicated normal Supabase user (not admin) with "Auto Confirm"; the account has no extra privileges; it can read and write `global` rows because that is what the app's RLS allows. README claims "read only" but the script does perform one write: the status row below.

**Output format** (two different JSON shapes, do not confuse them):
1. `backups/latest.json` (and `backups/history/YYYY/YYYY-MM-DD.json`, same content): `{"backed_up_at":"<ISO>","scope":"global","keys":{"<key>":{"updated_at":"<ts>","value":<parsed JSON or raw string>}}}` - every global key (so it includes `split_next*`, `schedule_note`, `last_reset_week`, `backup_status`, `appdata` with trash and activity). **This is the file closest to a raw `app_kv` dump.**
2. `backups/latest-importable.json`: the app's export format, `{app, version:3, exportedAt, source:'github-actions-backup', resetWeek?, data:{recurring_stories,new_stories,expenses,schedule_entries,day_links,day_links_archive,new_story_history,team2_members,teams?,coin_usage?,income?,ledger?}}`. Same as the in-app export button (`24:2-22`): **no trash, no activity, no split_next, no schedule_note**; `resetWeek` = the `last_reset_week` row value (backup tool) or the current week at export time (app button). Optional collections are omitted when not arrays.
3. `backups/last-run.txt`: `<ISO> changed|unchanged`.
The sample file given for this task is format 2 (in-app export).

**How it reports status** (`tools:backup.mjs` last block): upserts (`on_conflict=scope,key`, merge-duplicates) two global rows `backup_status` and `stg_backup_status`, value `{"at":"<ISO now>","counts":{"recurring":n,"new_stories":n,"expenses":n,"schedule":n,"trash":n,"activity":n}}`. Failure to write is a warning only and does not fail the run. Local run: a note in `backup.log` (`OK`, `OK-LOCAL`, `FAIL`).

**What the app's "backup older than 36h" warning reads**: `window.storage.get('backup_status', true)` -> `JSON.parse(value).at` -> `Date.parse` (`23:7-10`). If `now - at >= BACKUP_STALE_HOURS (36)` (`23:2`, `23:14-18`) the stats bar shows a red chip `backup ล่าสุด <N ชม./N วัน>ก่อน`; if the row is missing, unreadable, or `at` is not a date, **no warning** (`23:12`, comment "ไม่อยากให้เตือนผิดตอนเน็ตหลุด"). Re-checked at load and at most every 30 min inside the poll (`23:23`). The staging build reads `stg_backup_status` (`stg:` prefix).

Implication for the importer / cutover: after cutover the old app is not edited (spec §9), so a stopped backup job will make the old site's chip turn red 36h later; harmless, but note it in the cutover checklist. The new backup (spec §9) is a separate tool with its own `is_backup` account.

---

## 8. Open questions for the importer author

1. **Dangling team id.** One live new story and its history record reference a team id that is not in `teams`. `new_stories.team_id` is not null. Assign to team 1, drop the card, or create a placeholder team? Its tick keys are names that belong to no current team. The old UI renders such a card with no members.
2. **Exact duplicate codes** (3 groups, 6 stories). `stories_code_live_uniq` rejects them. Options: keep the active one and soft-delete the `ended` twin(s), rename with a suffix, or import one set `deleted_at`. Need a user decision per group; the importer should list them rather than choose silently.
3. **History-only new stories (14).** Spec §7 says no history table, but the cards no longer exist in `new_stories`. Do we insert them as finished `new_stories` rows (soft-deleted or live with `done_at`, `promoted_story_id` from `promotedCode`, ticks from `contribAt`) so the "history = query" idea and chain linking have data? Counts: 14 records, 22 ticks with times.
4. **Chains.** Grouping by connected code-keys (+ `fromScheduleId`/`promotedId`/`promotedCode`) gives 113 chains with no extra merges in the sample. Confirm that rule, and the treatment of the 3 duplicate-code story groups (same chain, but the unique index still blocks them).
5. **`week_start` for statuses.** Use the stored `last_reset_week` (needed because it may lag), warn when it is not the current work-week? And whether to import the 14 older date-type occurrences (spec says current week only).
6. **Tick timestamps.** 56 ticks have no time. Using history `doneAt` for all of them makes every card look "finished at the same moment"; alternatives are `createdAt` or the import time. Also: ticks by people no longer in any team (2) - keep (needs `people` rows not in `team_members`) or drop.
7. **Roles.** Old data has no lead/member distinction; who is `lead` per team?
8. **`schedule_note` target.** One global note vs `team_notes` per team: copy to every team, only team 1, or let the admin pick? Also whether `schedule_note` exists at all in live data (cannot be told from an export).
9. **Login-name fields** (`lcCheck.by`, `split.by`, archive `by`, `activity.who`) hold account display names or an email local-part, not member names. Map through `auth.users.raw_user_meta_data.name` (documented in `supabase-setup.sql`) to people, or null them? Count in sample: 1 + 1 distinct (+ placeholder) unmatched.
10. **`pendingOwner` (singular) key** on 1 story is not produced by the current source, no backlog on that story. Confirm it is safe to drop.
11. **`story_status` for dropped stories and expired pauses.** Import both as-is or clean (skip statuses of dropped stories, null past `pause_until`)?
12. **Orphans in money data** (cannot be checked in the sample, both empty): `coin_usage.storyId` and `income.storyId` pointing to deleted stories. `income.story_id` is not null (skip + report) and `coin_usage.story_id` is nullable (null + keep code in `note`?).
13. **Money-row side tables:** `coin_usage.code` and `income.code` have no column; if a story was deleted the code is the only trace.
14. **Idempotency.** `day_links`, `day_links_archive`, `backlog_episodes`, `story_status`, `new_story_ticks`, `team_notes` have no `legacy_id`; re-runs must delete+reload those (spec: "ล้างตารางใหม่แล้วย้ายใหม่ทั้งชุด"). `people` has `legacy_name`, `teams`/`stories`/etc. have `legacy_id`.
15. **`created_at` / `updated_at`** for stories, schedule, expenses: no old source; `now()` for all rows collapses history. Accept, or backdate from history where known (`createdAt`).
16. **Reading `u:` rows** (`theme`, `view_team`, `auto_today`, `me`) needs service/SQL access (RLS hides other users). Skip, or read via SQL in the same transaction as the cutover?
17. **Live vs export.** The export lacks trash/activity/`split_next*`/`schedule_note`/`last_reset_week`; the importer must read `app_kv` itself for those. Not verified here (no DB access): whether `appdata` still contains collections absent from the export or a `teams` list that differs from the export's.
