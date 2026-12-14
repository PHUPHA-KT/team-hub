# Phase 3 legacy behavior reference (old app: เรื่องเปิดใหม่ / กำหนดการเปิดเรื่อง / เลขรัน)

Source: `C:/Users/tanap/Desktop/เว็บทีมรอง/index.html` (single built file). Cites are `L<line>` in that file. Companion to `phase2-legacy-behaviors.md` (time model §0, team helpers, undo/trash are defined there or recapped here). All example values are fabricated. No real names/titles are copied; the default team-1 rotation seed (`L2562`) is 3 rotating names + 1 fixed last name, shown here as `A,B,C` + `Z`.

Data lives in the one `appdata` blob (`DATA_KEYS`, `L3149`): `new_stories`, `schedule_entries`, `new_story_history`, `trash`, `activity`, `teams`. Three values live in their own shared keys outside the blob: `schedule_note`, `split_next`, `split_next_<teamId>` (via `window.storage.get/set(key, value, true)`; the `true` = shared across users).

---------------------------------------------------------------------------
## 1. New stories - data model (`new_stories`, `new_story_history`)

### 1.1 `new_stories[]` item (create `L4858`, edit `L4853`, toggle `L4794`, split `L2225`)
```json
{
  "id": "n1k2m3ab",           // uid('n') = 'n'+Date.now().toString(36)+4 rand chars (L2862)
  "code": "18-27",            // string, required, free text (see §6). Shown as the card title. Searchable.
  "name": "",                 // ALWAYS '' on create, no UI to set it; kept only so displayName/search work (L4858)
  "link": "https://...",      // trimmed string, '' ok
  "gdrive": "https://drive.google.com/...", // trimmed string, '' ok
  "days": ["จันทร์"],         // string[]|absent (key dropped when none ticked). Thai day names, same enum as recurring. Optional "planned day" used only at promote time
  "monthDates": [8,18,28],    // int[]|absent. only when days includes 'ตามวันที่'
  "team": 2,                  // int|absent. absent = team 1 (setTeam deletes key when 1, L2566)
  "createdAt": "2026-10-03T03:00:00.000Z", // ISO UTC. absent on very old cards
  "contrib": {"A":false,"B":true}, // {memberName: bool}. initialised with the team's members at create time, all false
  "contribAt": {"B":"2026-10-04T05:00:00.000Z"}, // {memberName: ISO}|absent. set on tick, key deleted on untick (L4802)
  "split": {"from":1,"to":21,"order":["B","C","A","Z"],"at":"ISO","by":"userName"}, // absent until ✂ saved (L2225)
  "promotedId": "r...",       // recurring id|absent; set when promoted but card kept waiting for ticks (L4611)
  "fromScheduleId": "s..."    // schedule id|absent; set when created via → เรื่องเปิดใหม่ (L4862)
}
```
- Team of an item = `teamOf(item)` = `Number(item.team) > 0 ? it : 1` (`L2565`). Members of the card = CURRENT `teamMembers(team)` (`L2569`), not the keys of `contrib`.
- Edit uses `Object.assign(item, data)` then `setTeam` (`L4855`): keeps `contrib`/`contribAt`/`split`/`createdAt`/`promotedId`/`fromScheduleId`.
- Seed is empty (`SEED_NEW = []`, `L1232`); load: `app.new_stories` array else seed (`L2979`, `L2995`).

### 1.2 `new_story_history[]` record (`L2439-2503`)
One record per card (SAME `id` as the card). Never auto-pruned; survives trash purge ("เก็บถาวร ไม่ขึ้นกับถังขยะ").
```json
{
  "id": "n1k2m3ab",            // = card id
  "code": "18-27",             // string, '' if none; refreshed from the card on every sync
  "link": "",                  // string
  "createdAt": "ISO|''",       // card.createdAt || old.createdAt || ''
  "split": {"from":1,"to":21,"order":["B","C","A","Z"]}|null, // card.split (without at/by) else previous record's else null
  "contribAt": {"B":"ISO"},    // merged: old record's entries + card's contribAt, then entries of members whose contrib is now false are DELETED
  "doneAt": "ISO|''",          // see rules
  "promotedCode": "7-18-44",   // code of the recurring story (looked up via card.promotedId) else old value else ''
  "removedAt": "ISO|''",       // '' while the card is live
  "team": 2,                   // only written when team != 1
  "updatedAt": "ISO"           // set only when the record changed
}
```
How it is written (`syncNewStoryHistory`, `L2442`). It is NOT written at the moment of each action; it is a snapshot-sync run:
- Called at the top of every `persistDataNow` (`L3287`, i.e. before each save of the whole blob) and on opening the history modal (`L2511`). Not on load.
- Step 1, every live card -> rebuild record from the card. If the rebuilt record (+ old `updatedAt`) is byte-identical (`JSON.stringify`) to the old one, nothing changes; else `updatedAt = now`.
- `doneAt` rule: if `newStoryAllDone(card)` (current team has >=1 member and every member's `contrib` true, `L2577`) -> `old.doneAt || latest contribAt || now`; else `''` (untick of anyone clears `doneAt`).
- `removedAt` is forced `''` for live cards (a card restored from trash revives its record).
- Step 2, trash back-fill: any `trash` entry with `coll==='newstories'` whose id is not live and not yet in history -> create a record from the trashed card. `doneAt = deletedAt` if all done else `''`; `removedAt = deletedAt` if NOT all done else `''`.
- Step 3, vanished cards: a record not live, with neither `doneAt` nor `removedAt`: look up the trashed card; if all ticked -> `doneAt = latest contribAt || deletedAt || now` and merge contribAt + `promotedCode`; else `removedAt = deletedAt || now`. If the card is in neither list (trash was purged) -> `removedAt = now`.
- Result: `done` = finished normally or promoted-and-fully-ticked; `removed` = deleted before everyone ticked; else "กำลังทำ".

### 1.3 History modal (`L2510-2556`, button `📜 ประวัติ` `L4683`)
- Title `📜 ประวัติเรื่องเปิดใหม่`; search placeholder `ค้นหารหัส...` (matches `code` only, case-insens.); close `ปิด`; empty `ยังไม่มีประวัติ`.
- Sort: `createdAt || updatedAt` desc (string compare). Columns: `เรื่อง` | `มาเมื่อ` | `ใครได้ตอนไหน · เสร็จวันไหน` | `เสร็จครบ`.
- Column 1: bold code; sub `แบ่งตอน {from}–{to}`; sub `→ งานประจำ {promotedCode}`.
- Column 3: people = `split.order` if split else `teamMembers(record.team||1)`; per person: bold name, ` ตอน 0, 4, 8` (or `—` if none; only when split), then `✓ {fmtShortDate}` (green) or `ยังไม่เสร็จ`.
- Column 4 badge: `✓ {date}` if doneAt; `ลบ {date}` if removedAt; else `กำลังทำ`.
- `fmtShortDate(iso)` = `D <TH_MON> <BE year last 2 digits>` e.g. `4 ต.ค. 69`; `—` for empty/invalid (`L2504`). `TH_MON` = `ม.ค. ก.พ. มี.ค. เม.ย. พ.ค. มิ.ย. ก.ค. ส.ค. ก.ย. ต.ค. พ.ย. ธ.ค.` (`L5101`). Month/day are browser-local.

### Quirks
- `name` is dead weight (always `''`); trash label of a new story therefore ends `(ไม่มีชื่อ)` (`L3356`) and the delete log uses `name||code`.
- History is written lazily; a card created and deleted inside one save window still gets a record via the trash back-fill.
- History `code` is NOT in the duplicate-code check but IS in the next-number max (§8).
- Ticking all then un-ticking one -> `doneAt` cleared; re-ticking sets `doneAt = old.doneAt || latest contribAt` (can be an older timestamp).
- A member added to the team later makes finished cards "not done" again; a member removed shrinks `total` and can make a card "done" with fewer ticks.

---------------------------------------------------------------------------
## 2. New stories page - layout (`renderNewStories`, `L4671-4767`)

Tab button `เรื่องเปิดใหม่` (`L641`, `data-tab="newstories"`). Tab order in bar: `งานประจำ`, `ตารางปฏิทิน`, `เรื่องเปิดใหม่`, `ค่าใช้จ่าย`, `กำหนดการเปิดเรื่อง`, `รายได้`, `บัญชีทีม`, `ทุกเรื่อง` (`L639-646`).
- Toolbar: search box (id `searchBox2`, placeholder `ค้นหา...`, with ✕ clear), primary `+ เพิ่มเรื่องเปิดใหม่`, ghost `📜 ประวัติ` (tooltip `เรื่องเปิดใหม่ทั้งหมด: มาเมื่อ / ใครได้ตอนไหน / เสร็จวันไหน`).
- Chip row: one chip `⭐ ที่ฉันยังไม่ติ๊ก (<myPerson>)` (toggle `newMineOnly`, active style). If `myPerson` unset: dimmed chip `⭐ ที่ฉันยังไม่ติ๊ก — ตั้งชื่อก่อน` which calls `promptSetMe()`.
- Team scope: global `viewTeam` (0 = all teams). Items filtered by `inView(item)` = `!viewTeam || teamOf(item)===viewTeam` (`L2573`). When viewing all teams and `multiTeam()` (>1 team), each card's tick grid starts with a `contrib-team` tag showing the team name. Top stats chip `<N> เรื่องเปิดใหม่` counts `newStories.filter(inView)` (`L3800`).
- Filters (AND): team scope; search = case-insensitive substring in `code` OR `name` (`L4691`; `name` is always empty so effectively code only); mine-only = hide card if `contrib[myPerson]` is true OR `myPerson` is not a member of the card's team (`L4692`). No status filter, no person filter.
- Search text var `searchText` is shared with the recurring tab and cleared on tab switch (`L3766`). Typing is debounced 150 ms (`L2083`).
- Grouping by `newStoryProgress(item)` = `{done: members-missing, total: members, missing:[names without tick]}` (`L4644`):
  - `done === total` -> group done. NOTE: a team with 0 members has `0===0`, so the card counts as done.
  - `done > 0` -> group progress; else -> group none.
- Each group sorted by `createdAt` desc (string compare; cards without `createdAt` sort last) (`L4704`).
- Section order and headings (`sched-section-head` with count in `<small>`): `🔧 กำลังทำ`, `⬜ ยังไม่เริ่ม`, then `✅ เสร็จแล้ว` (collapsed; toggle button `ดู` / `ซ่อน`, state `newShowDone`, count shown even when collapsed, list empty until expanded).
- If both progress and none are empty but done non-empty: `ไม่มีเรื่องที่ค้างอยู่ 🎉` (`L4753`).
- Empty states: no data at all -> `ยังไม่มีเรื่องเปิดใหม่ — กดปุ่ม "+ เพิ่มเรื่องเปิดใหม่"`; data exists but filters hide all -> `ไม่มีเรื่องที่ตรงตัวกรอง`.
- Card (`L4718-4743`):
  - Title = `code` (+ days pill, see below). Under it: `🔗 ลิงก์` (blue, `target=_blank`, `safeUrl`) if `link`; `📁 Drive` (green) if `gdrive`; meta line `sched-meta`.
  - Meta bits joined with ` · `: `เหลือ: A, B` (only when progress>0, not all done, and not promoted) ; age label.
  - Age label `agoLabel(createdAt)` (`L4654`): days = `floor((Date.now()-createdAt)/86400000)`; `เพิ่มวันนี้` (0), `เพิ่มเมื่อวาน` (1), `เพิ่มเมื่อ N วันก่อน` (<30), else `เพิ่มเมื่อ N เดือนก่อน` (`floor(d/30)`). Empty if no createdAt, NaN, or negative. Uses real UTC-based elapsed time, NOT the 20:00 rollover.
  - Days pill `newDaysBadgeHtml` (`L2340`): shown only if `days` non-empty; text = `วันที่ 8·18·28` when days includes `ตามวันที่`, else days joined by ` · `; coloured via `dayPillStyle(days[0])`.
  - Status badge (`status-badge`): `เสร็จแล้ว` (class `status-done`) / `กำลังทำ {done}/{total}` (`status-progress`) / `ยังไม่เริ่ม` (`status-none`).
  - Promoted badge (instead of the promote button) when `promotedTarget(item)` exists: `✓ อยู่ในงานประจำแล้ว` + ` · รอ: A, B` if anyone still missing; tooltip `เข้างานประจำแล้ว การ์ดนี้จะหายเองเมื่อทุกคนติ๊กครบ`.
  - Promote button `→ งานประจำ` (tooltip `ย้ายไปเป็นงานประจำรายสัปดาห์ (ไม่ต้องรอติ๊กครบ)`; extra class `sched-act-ok` when card is done).
  - Split button `✂ แบ่งตอน` or, if split saved, `✂ ตอน {from}–{to}` (tooltip `แบ่งตอนให้สมาชิกทีม`).
  - `✎` (tooltip `แก้ไข`) and `✕` (delete, no tooltip).
  - Tick grid: one `<label class="contrib-item [on]">` + checkbox per CURRENT team member, text = member name + (if split) small `split-eps` listing that person's episodes joined `, ` (`L4740`, `L2123`).
- No copy buttons and no row menu on these cards (see §9).

### Quirks
- A 0-member team = card is `done` and has no checkboxes (nothing can be ticked).
- `promotedTarget` treats a deleted recurring target as "not promoted" but `promotedId` stays on the card; the card then shows the promote button again and `promoteNewToRecurring` can run again (`L4651`).
- `agoLabel` ignores the 20:00 day rollover, so "เพิ่มวันนี้" flips at 24h elapsed, not at 20:00.

---------------------------------------------------------------------------
## 3. Ticking (`toggleContrib`, `L4794-4814`)

- Who: ANYONE can tick/untick ANY member's box (no permission check, no confirm). Ticking for someone other than `myPerson` is allowed; the activity log marks it `(แทน)` when `myPerson` is set and differs from the ticked person (`L4804`). Comment: "กดผิดใช้ปุ่มย้อนกลับได้".
- Meaning of a tick: that member has finished their share of this new story (all of their assigned episodes, if split). Card status is derived: all members ticked = `เสร็จแล้ว`. It is a per-person flag, NOT per-episode.
- Tick: `contrib[p]=true`, `contribAt[p]=now ISO`. Untick: `contrib[p]=false`, `delete contribAt[p]`. Same handler (checkbox toggle).
- Per-person unticked state: `newStoryProgress.missing` -> shown in card meta `เหลือ: A, B`, promoted badge `รอ: A, B`, and the `⭐ ที่ฉันยังไม่ติ๊ก (<me>)` filter (cards where I am a member and not yet ticked).
- Undo: snapshot before change, `offerUndo(label, [snap])` toast with button `เลิกทำ`, 5 s (`UNDO_MS=5000`, `L1857`). Label: `ติ๊ก {person} "{code}"` or `เอาติ๊กออก {person} "{code}"`. Undo restores the whole item from the JSON snapshot, removes any trash entry for that id, logs `เลิกทำ: <label>`, toast `เลิกทำแล้ว` (`L1884-1902`). Only the latest action is undoable (a new offer replaces the old).
- Activity: `ติ๊ก "{code}" ช่อง {person}` / `เอาติ๊กออก "{code}" ช่อง {person}` (+ ` (แทน)`).
- Auto-remove: if the card has a live `promotedId` target and after this tick nobody is missing -> `moveToTrash('newstories', item)`, remove from list, log `"{code}" ติ๊กครบแล้ว — เอาออกจากเรื่องเปิดใหม่ (อยู่ในงานประจำแล้ว)`, toast `ติ๊กครบแล้ว — การ์ดย้ายลงถังขยะ (เรื่องอยู่ในงานประจำแล้ว)`.
- Save: `persistNew(false)` (no "บันทึกแล้ว" toast).

### Quirks
- Un-ticking after auto-trash: undo restores the card and pulls it out of trash (the reason `runUndo` filters trash).
- No tick for non-members; a removed member's old `contrib` key is ignored.

---------------------------------------------------------------------------
## 4. Split / แบ่งตอน with person rotation (`L2085-2238`)

### 4.1 Config and persisted state
- `teams[i].splitRotate?: string[]` (ordered rotation pool) and `teams[i].splitLast?: string` (fixed last person). Default team 1 seed: `splitRotate=[A,B,C]`, `splitLast=Z`, `members=[A,B,C,Z]` (`L2562`).
- No UI edits these. `saveTeams` only copies existing `splitRotate`/`splitLast` forward onto the rebuilt team (`L2722-2723`); a newly created team never has them.
- `app_kv` rotation pointer (shared key): `split_next` for team 1, `split_next_<teamId>` for others (`splitNextKey`, `L2099`). Value = decimal string of an integer index into the team's rotate list.
- `splitConf(teamId)` (`L2093`):
  - `last` = `team.splitLast` if it is a current member else `''`.
  - `base` = `splitRotate` filtered to current members and `!== last`.
  - `rotate` = `base` + every other current member (not `last`, not already in base) in member order. So departed people vanish and new members append at the end of the rotation.
- `loadSplitNext(teamId)` (`L2100`): `n0 = rotate.length || 1`; `splitNext = 0`; read key, `n = parseInt(value)`; `splitNext = isNaN(n) ? 0 : ((n % n0)+n0) % n0`. Read errors silently leave 0.

### 4.2 Choosing who goes first (the "next person")
- On opening the modal for a card WITHOUT a saved split: if team has neither rotate nor last -> toast `{teamName} ยังไม่มีสมาชิก — เพิ่มที่ ⚙️ จัดการทีม` and stop (`L2140`). Else `loadSplitNext` (fresh read so a colleague's recent split counts), draft `from=1`, `to=''`, `order = splitOrderFrom(splitNext, rotate, last)`.
- `splitOrderFrom(first, rotate, last)` (`L2110`): `n = rotate.length||1`; `i = ((first%n)+n)%n`; result = `rotate[i..] + rotate[..i) + [last]` (last appended only if non-empty).
- Meaning: `order[0]` = gets the MOST episodes; the fixed `last` person gets the fewest (or equal). Only ONE person is the "next first"; the rest follow in rotate order, wrapping.
- Existing split: draft = saved `{from,to,order}` (order copied verbatim, NOT re-filtered against current members), no pointer load, focus on `ตอนแรก` instead of `ถึงตอน`.
- Manual change in modal: drag a row (`⠿`, HTML5 drag), `▲`/`▼` buttons, or `↻ สลับ`. `rotateSplitOrder` (`L2204`): take `order` minus `last`, move its first element to the end, re-append `last` if it was present. Does NOT write the pointer.

### 4.3 Dividing the episode range (`computeSplit`, `L2115`)
```
out = {p: [] for p in order}
if !(to >= from): return out
for ep=from, i=0; ep<=to; ep++, i++: out[ order[i % order.length] ].push(ep)
```
- Pure round-robin by position: ep `from` -> order[0], `from+1` -> order[1], ... wrapping. Episodes are integers. Example `from=0,to=9`, order `[B,C,A,Z]`: B 0,4,8; C 1,5,9; A 2,6; Z 3,7.
- Range validity `readSplitRange` (`L2169`): both `parseInt` not NaN, `to >= from`, `from >= 0`, `to - from < 2000`. Inputs `type=number min=0`; `to` placeholder `เช่น 21`; `from` default `1`.
- Preview table updates live on input: columns `` (grip) | `#` | `รายชื่อ` | `เลขตอนที่ได้` | `จำนวน` | `` (move). Cell `ตอนที่ 0, 4, 8` or `—`; count `N ตอน`; before range valid: `ใส่ช่วงตอน`. Row buttons aria `ขึ้น` / `ลง`; first/last disabled.

### 4.4 Save (`saveSplit`, `L2219`)
- Invalid range -> toast `ใส่ตอนแรกและถึงตอนให้ถูก (ถึงตอน ≥ ตอนแรก)`.
- `item.split = {from, to, order:[...draft], at:nowISO, by:currentUserName()}`. Log `แบ่งตอน "{code}" ตอน {from}–{to} ({order[0]} ได้เยอะสุด)`. Close, re-render, `persistNew(false)`.
- Rotation advance ONLY on first-time split (`firstTime = !item.split`): `rot = splitConf(team).rotate`, `n = rot.length||1`, `used = rot.indexOf(order[0])`, `splitNext = ((used<0 ? splitNext : used) + 1) % n`, write `String(splitNext)` to the team's key (errors swallowed). So the NEXT card starts with the person after whoever was actually first, even if the user reordered. Re-splitting an existing card never advances. If `order[0]` is the fixed `last` (not in rotate) the pointer is advanced from the previously loaded value.
- Toast `บันทึกการแบ่งตอนแล้ว`.
- No re-split side effects on ticks.

### 4.5 Copy (`copySplit`/`splitText`, `L2212`, `L2128`)
- Invalid range -> toast `ใส่ช่วงตอนให้ครบก่อน`. Clipboard text (newline-joined):
```
{code}[ {displayName}] (ตอน {from}–{to})
{person}: ตอนที่ {eps joined ', ' or —} ({n} ตอน)
...one line per person in order
```
- Success toast `คัดลอกแล้ว — วางในแชทได้เลย`; failure `คัดลอกไม่ได้ (เบราว์เซอร์ไม่อนุญาต)`.

### 4.6 UI copy
- Modal title `✂ แบ่งตอน — {code}`; field labels `ตอนแรก`, `ถึงตอน`; hint `คนแรกได้เยอะสุด · ลาก ⠿ หรือกด ▲▼ เพื่อสลับ`; button `↻ สลับ` (tooltip `ให้คนถัดไปเป็นคนได้เยอะ`); footer `ยกเลิก`, `📋 คัดลอก`, `บันทึก`; grip tooltip `ลากเพื่อสลับลำดับ`. Backdrop click closes; modal max-width 480.
- Per-person episode label on tick grid (`split-eps`) and history (`ตอน …`).

### 4.7 Edge cases
- Empty rotation but `last` exists: `rotate=[]`, `n=1`, order = `[last]` (one person gets every episode). Both empty -> toast above, no modal.
- Rotation shorter after a member leaves: pointer is taken modulo the CURRENT rotate length at read time, so it silently re-maps.
- Person who left AFTER a split was saved: stays in `split.order`; the tick grid only lists current members, so their episodes are not shown on the card, but remain in the history modal, copy text and in `split.order`; their share is orphaned (not reassigned). Reopening the modal shows them still in the order.
- Person added after a split: not in `split.order`, gets no episodes (no label).
- Team with split but members moved to another team: same orphaning.

### Quirks
- `splitNext` is a global shared across cards in a session; `loadSplitNext` is called only when opening a card without a split, so two people splitting at the same moment can pick the same first person.
- Pointer write happens after the item save and its failure is silent.
- `used<0` branch (first person is the fixed last) advances relative to stale pointer.

---------------------------------------------------------------------------
## 5. Promote: new story -> recurring story (`L4770-4792`, `L4599-4621`)

### 5.1 Trigger
- Button `→ งานประจำ` on a card; or drag/click-place from the calendar tray (§5.4). Guard: already promoted (live target) -> toast `เรื่องนี้อยู่ในงานประจำแล้ว`.
- It opens the normal recurring add modal (`openRecurringModal()`) prefilled; the story is created only when the user presses `บันทึก` there (`saveNewRecurring`). Cancel = nothing happens.

### 5.2 Prefill (what carries over)
- `splitCodeName(code)` (`L4664`): regex `^((?:\d+-)*\d+)-(.*[^\d-].*)$` -> numeric dash prefix becomes `rCode`, the remainder becomes a candidate original name; if no such match the whole string is the code and no name. Example `3-18-30-<korean title>` -> code `3-18-30`, name part = title; `18-25` -> code `18-25`, no name.
- `rCode` = code part. `rName` = `item.name || ''` (always empty in practice). `rOrigName` = the name part from `splitCodeName` (only when it differs from the code). So the user still types the Thai translated name.
- `rLink` = `item.link`, `rDrive` = `item.gdrive`.
- Days: if `item.days` non-empty -> `setDayChecks(item.days)`, `rMonthDates` = `monthDates.join(', ')`, sync the month-dates field. Otherwise days stay at the add-modal default (user must choose).
- Person/team: `schedulePersonFor(item)` (`L2072`) = person of the schedule entry `fromScheduleId`; if that has no person, the first schedule entry with a person whose 18-series serial equals the card's 18-serial (`codeSerial`, 18 only); only accepted if still a current member of some team, else `''`. Then `setPersonField(teamOfPerson(person) || teamOf(item), person)` (team select = the person's team, else the card's team).
- Modal title: `ย้ายเข้างานประจำ — เลือกวัน` + (person found ? ` (คนทำจากกำหนดการ: {person})` : `และคนทำ`).
- Not carried: `contrib`, `split`, `createdAt`, `coinsPerEp`, `chapter`, episodes. The recurring story is created by the standard path: status `pending`, `chapter:''`, `pendingSinceDate:null`, `pendingEpisodes:[]` (`L4600`), team from the team select, log `เพิ่มเรื่องประจำ "{name||code}"`.
- Recurring validations apply (name or origName required: `กรุณาใส่ชื่อเรื่อง (ชื่อแปลหรือต้นฉบับอย่างน้อย 1 ช่อง)`; month dates required for `ตามวันที่`; code-duplicate confirm against recurring, only when the code changed).

### 5.3 What happens to the new story (after saving the recurring story)
- Not tied to any "done" flag; decided by ticks (`newStoryProgress(src).missing`):
  - Someone still missing: card STAYS, gets `promotedId = <new recurring id>`; log `ย้าย "{code}" เข้างานประจำ (เรื่องเปิดใหม่ยังรอ {A, B})`; toast `ย้ายเข้างานประจำแล้ว — การ์ดเรื่องเปิดใหม่รอ {A, B} ติ๊ก แล้วหายเอง`. Card then shows the promoted badge (§2). When the last person ticks it goes to trash automatically (§3).
  - Nobody missing: `moveToTrash('newstories', src)` (recoverable, 30 days / 200 max), remove from `newStories`; log `ย้าย "{code}" จากเรื่องเปิดใหม่เข้างานประจำ`; toast `ย้ายเข้างานประจำแล้ว — เรื่องเปิดใหม่ตัวเดิมอยู่ในถังขยะ`.
- History: no explicit write. The next sync sets `promotedCode` (via `promotedId` lookup) and `doneAt`/`removedAt` per §1.2 (fully ticked trashed card = `doneAt`).
- After save: if active tab is not recurring/calendar and it was an add -> `switchTab('recurring')`, else re-render; `persistRecurring()` (toast `บันทึกแล้ว`).
- Days/person set: whatever the user leaves in the modal; person defaults per 5.2, days default per 5.2. The modal does not force a day or person.

### 5.4 Calendar tray + drag-promote (`calNewTrayHtml` `L5473`, `placeNewStory` `L5492`)
- Tray head: `🆕 เรื่องเปิดใหม่` (+ ` · ❔ ยังไม่ระบุคนทำ` when unowned recurring stories exist) and small `ลากไปวางช่องคน × วัน เพื่อย้ายเข้างานประจำ · ดับเบิลคลิกเพื่อแก้`. Hidden when both lists are empty.
- New-story list = cards where: not promoted (`promotedTarget`), NOT already matched in recurring by any `CODE_SERIES` serial, code does NOT start with `0-` (= ended), and `hasCode`: code split by `-` has >=2 parts and the first two are all digits (so `18-28`, `7-18-53` ok; plain titles/notes are excluded). Not filtered by `viewTeam` (all teams shown; chip gets a `cal-chip-tag` with the team name when `multiTeam() && viewTeam` and the card's team differs).
- Chip text = `code` or `(ไม่มีรหัส)`; tooltip `ลากไปวางช่องคน × วัน`. Unowned recurring chips are also in the tray (`❔ {code-}{name}`).
- Interaction: mouse drag / touch long-press 0.3 s / click chip then click a cell (`calSelectChip`); double-click a new chip = `openNewModal(id)`.
- Drop on cell (person, day): day `จบแล้ว` is rejected with toast `วางในช่อง "จบแล้ว" ไม่ได้ — เลือกวันที่ลง`. Otherwise runs `promoteNewToRecurring` then overrides: person+team select by cell person (`teamOfPerson(person) || teamOf(card)`), days = `[day]`, title `ย้ายเข้างานประจำ — {person} · {CAL_DAY_LABEL[day]}` (e.g. `วันจันทร์`); focus `rMonthDates` for `ตามวันที่` else `rName`. Still needs `บันทึก`.

### Quirks
- Partial-tick promote leaves a "ghost" card; deleting the recurring story before the last tick resurrects the promote button but keeps `promotedId`.
- Tray hides new stories whose 18/11 serial already exists in recurring even if the card was never promoted (data from before `promotedId`).
- `splitCodeName` only splits when the text after the numeric prefix contains a non-digit, non-dash char.

---------------------------------------------------------------------------
## 6. New-story create/edit/delete form (`L682-699`, `L4824-4869`)

### 6.1 Fields (modal `modalNew`)
| Label | id | Placeholder | Notes |
|---|---|---|---|
| `ทีม` (select) | `nTeam` | - | row hidden unless `multiTeam()`; default = `defaultTeam()` = `viewTeam || teamOfPerson(myPerson) || 1`; edit = card's team |
| `รหัส/ชื่อเรื่อง` | `nCode` | `เช่น 18-27 หรือ ชื่อเรื่อง` | REQUIRED |
| `ลิงก์ต้นทาง (ไม่บังคับ)` | `nLink` | `https://` | |
| `ลิงก์ Google Drive (ไม่บังคับ)` | `nDrive` | `https://drive.google.com/...` | |
| `วันที่ลง (ไม่บังคับ — ใช้ตอนย้ายเข้างานประจำ)` | `nDays` pills | - | day pills Mon..Sun + `ตามวันที่` + `ไม่ระบุวัน` (NO `จบแล้ว`, `L2309`); multi-select; `ตามวันที่`/`ไม่ระบุวัน` exclusive with each other and with weekdays (`DAY_EXCLUSIVE`) |
| month dates | `nMonthDates` | `วันที่ของเดือน เช่น 8, 18, 28` | shown only when `ตามวันที่` ticked; parsed by splitting on non-digits, 1..31, unique, sorted |
- Title: `เพิ่มเรื่องเปิดใหม่` / `แก้ไขเรื่องเปิดใหม่` / `เพิ่มเรื่องเปิดใหม่ (จากกำหนดการ)`. Buttons `ยกเลิก`, `บันทึก`.
- Validation order on save:
  1. empty trimmed code -> toast `กรุณาใส่รหัสหรือชื่อเรื่อง`.
  2. duplicate-code confirm (below) when new, or when code changed on edit.
  3. `ตามวันที่` chosen but no valid dates -> toast `ใส่วันที่ของเดือน เช่น 8, 18, 28` + focus field.
  4. Edit of a card deleted meanwhile -> toast `เรื่องนี้ถูกลบไปแล้ว` and close.
- Create: `{id:uid('n'), code, link, gdrive, days, monthDates, name:'', createdAt:now, contrib:{member:false...}}` + `setTeam`; log `เพิ่มเรื่องเปิดใหม่ "{code}"`; if opened via schedule: mark source `sentToNew=true`, card `fromScheduleId` (§7.6). Save `persistNew()` (toast `บันทึกแล้ว`). Edit logs nothing.

### 6.2 Code format
Free text. Convention: `[prefix-]<series>-<n>[-title]` e.g. `18-27`, `7-18-44`, `3-18-30-<title>`. Details and meaning in §8. Codes starting `0-` mean "ended" (hidden from the calendar tray).

### 6.3 Duplicate-code check (`codeConflicts`/`confirmCodeUnique`, `L2044-2070`)
- Run on save of recurring (`coll='recurring'`), new story (`'newstories'`), schedule entry (`'schedule'`), each only against ITS OWN list (comment: different lists may share a number on purpose: schedule -> new -> recurring). Candidate lists: recurring `code`, new `code`, schedule `title`. History NOT checked.
- A hit = other item (excluded by id) where the trimmed lowercase codes are equal OR for any series in `CODE_SERIES=['18','11']` both codes have the same serial for that series (`codeSerialOf`, so `7-18-44` conflicts with `3-18-44-xyz`).
- Empty code -> no check.
- If hits: `uiConfirm(msg, 'รหัสซ้ำ')` where msg =
```
{เลข 18-27 | รหัส "{code}"} มีอยู่แล้วใน{งานประจำ|เรื่องเปิดใหม่|กำหนดการ}:
• {label}        (up to 5; recurring label = code · displayName; others = code/title)
• …อีก {n-5}     (if more than 5)

บันทึกต่อไหม?
```
  Buttons `ยกเลิก` / `ตกลง` (`ตกลง` = save anyway). The `เลข X-N` wording uses the FIRST series that matched on the typed code; if the typed code has no series the `รหัส "{code}"` wording is used.
- Skipped when editing and the code is unchanged.

### 6.4 Delete (`deleteNewStory`, `L4815`)
- Confirm (title `ลบเรื่อง`): `ลบเรื่องนี้? (ย้ายไปถังขยะ กู้คืนได้)`. Then `moveToTrash('newstories', item)`, log `ลบเรื่องเปิดใหม่ "{name||code}"`, remove, save `persistNew()`. No undo toast (restore from trash tab: `กู้คืนแล้ว: {label}`; id collision gets a fresh id, `L3391`). History record gets `removedAt` (or `doneAt` if all ticked) on next sync.

### Quirks
- Create via `nTeam` hidden in single-team mode, so team = `defaultTeam()`.
- `contrib` only seeded for members at creation; later members are `undefined` (falsy) until ticked.
- `days: undefined` / `monthDates: undefined` are assigned on edit; they vanish at JSON serialisation (clearing days works only because of that).
- Opening the modal always resets `scheduleSourceForNew`, so the "from schedule" link is lost if the user closes and reopens manually.

---------------------------------------------------------------------------
## 7. Schedule page - กำหนดการเปิดเรื่อง (`L5065-5434`)

### 7.1 Entry (`schedule_entries[]`, create `L5419`)
```json
{
  "id": "s1k2m3ab",            // uid('s')
  "date": "2026-10-20",        // YYYY-MM-DD|'' : วันที่จะเปิด (remaining episodes / whole story). '' allowed
  "firstDate": "2026-10-13",   // YYYY-MM-DD|'' : วันตอนแรกออก (optional, only for stories whose first episode comes earlier)
  "title": "18-28-ชื่อ",       // string, required; the code lives here (no separate code field)
  "person": "A",               // string|'' (any member of any team; '' = ยังไม่ระบุ)
  "status": "planned",         // enum below
  "link": "",                  // trimmed string
  "note": "",                  // trimmed string, single line
  "sentToNew": true            // bool|absent: set when sent to new stories
}
```
Edit = `Object.assign(entry, data)` (keeps `sentToNew`). No `createdAt`, no team field.

### 7.2 Status enum (`SCHEDULE_STATUS`, `L5065`; modal `<select id=sStatus>` `L907-914`)
| value | label | bg | fg |
|---|---|---|---|
| `planned` (default) | `วางแผนไว้` | `#eaf2fd` | `#1c6fd1` |
| `preparing` | `กำลังเตรียม` | `#fdf3e3` | `#b9791b` |
| `firstout` | `ตอนแรกออกแล้ว` | `#f1ecfa` | `#6a3fb3` |
| `opened` | `เปิดแล้ว` | `#e6f7ee` | `#1a9c6b` |
Unknown/missing status renders as `planned`.
Transitions (no state machine; any value can be chosen in the edit modal):
- `planned`/`preparing` set only via the modal select (no row button).
- `✓ ตอนแรกออก` (`markScheduleFirstOut`, `L5357`): shown when `firstDate` is set and status != `firstout` (and entry not opened): status `firstout`; `firstDate` defaults to `todayDateStr()` if empty; log `ตอนแรก "{title}" ออกแล้ว`; toast `✓ {title} — ตอนแรกออกแล้ว · กด → เรื่องเปิดใหม่ ให้ทีมเริ่มทำ`.
- `✓ เปิดแล้ว` (`markScheduleOpened`, `L5345`): status `opened`; if `date` empty -> `date = todayDateStr()`; log `เปิดเรื่อง "{title}" แล้ว`; toast `✓ {title} — เปิดแล้ว`. One click, no confirm, no undo.
- There is no way to reopen except editing status in the modal.

### 7.3 Row action buttons (`scheduleActionsHtml`, `L5221`)
- opened: `→ เรื่องเปิดใหม่` (or sent badge) only.
- not opened and `firstDate` set and status != `firstout`: `✓ ตอนแรกออก` (class `sched-act-first`, tooltip `ตอนแรกออกแล้ว — เริ่มทำได้`) ONLY (no open button yet).
- else: (status `firstout` -> `→ เรื่องเปิดใหม่` / sent badge) + `✓ เปิดแล้ว` (class `sched-act-ok`, tooltip `ตอนที่เหลือออกแล้ว / เปิดครบ`).
- Always: `✎` (tooltip `แก้ไข`) and `✕` (tooltip `ลบ`).
- `→ เรื่องเปิดใหม่` tooltip `สร้างเรื่องเปิดใหม่จากกำหนดการนี้`; once `sentToNew`: `✓ อยู่ในเรื่องเปิดใหม่` (tooltip `ส่งเข้าเรื่องเปิดใหม่แล้ว`).
- Note: a plain (no firstDate) `planned`/`preparing` entry shows ONLY `✓ เปิดแล้ว` (no send-to-new button), so send-to-new is only offered for `firstout` or `opened`.

### 7.4 Countdown (`daysUntil`/`countdownLabel`, `L5073-5089`)
- Day maths: `target = new Date(dateStr+'T00:00:00')` and `now = new Date(todayDateStr()+'T00:00:00')` both in browser-local time; `d = Math.round((target-now)/86400000)`. `todayDateStr()` is the RAW local calendar date (`L1263`), NOT the 20:00-rollover `effectiveNow` used elsewhere. Port: compute in Asia/Bangkok, plain calendar date, no 20h shift.
- Target date = `scheduleNextDate(e)`: `firstDate` if set and status is not `firstout`/`opened`, else `date`.
- Prefix `pre`: only when `firstDate` set: `ตอนแรก ` if target is the firstDate, else `ที่เหลือ `.
- Output (`opened` -> empty; no date -> empty):
  - `d < 0`: red badge (`overdue-badge`, bg `#e0403a`) `{pre}เลยมา {-d} วัน`
  - `d === 0`: badge bg `#e07a29` `{pre}วันนี้`
  - `1 <= d <= 3`: badge bg `#b9791b` `{pre}อีก {d} วัน`
  - `d >= 4`: plain grey 12px text `{pre}อีก {d} วัน`
- Top stat chip `<N> เรื่องจะเปิดเร็วๆนี้` = entries with status != opened, `date` set and `daysUntil(date) >= 0` (uses `date`, not next date; shown only if N>0) (`L3795`).

### 7.5 Page layout and sort (`renderSchedule`, `L5275-5343`)
- Toolbar: `+ เพิ่มกำหนดการ` + the running-number bar (§8). Empty (no entries at all): `ยังไม่มีกำหนดการเปิดเรื่อง — กดปุ่ม "+ เพิ่มกำหนดการ" เพื่อวางแผนล่วงหน้า` (page ends there).
- Sections: `📅 กำลังจะเปิด` (all status != opened) then `✅ เปิดแล้ว`. If no upcoming: `ไม่มีเรื่องที่รอเปิด`.
- Upcoming sort: by `scheduleNextDate` ascending (string compare), entries with no date last (`byNextAsc`). No team/person/status filter, no search on this page.
- Opened sort: by `date` desc via `byDateAsc(b,a)`; undated entries sort FIRST (the helper's no-date rule is reversed with the arguments). Only entries with `date >= now-14d` (`SCHEDULE_OPENED_KEEP_DAYS=14`, compared as `Date.parse(date+'T00:00:00') >= Date.now()-14d`) or no date are shown; hidden count button `ดูทั้งหมด (+N)` (sets `showAllOpened=true`); when expanded and any opened exists: `ซ่อนที่เก่ากว่า 14 วัน`. Section appears if any opened entry exists.
- Desktop table columns: `วันที่เปิด` | `นับถอยหลัง` | `เรื่อง` | `คนทำ` | `สถานะ` | `หมายเหตุ` | (actions). Date cell: `thaiDateLabel(date)`, or if `firstDate`: two lines `ตอนแรก {d1}` / `ที่เหลือ {d2}`. Title bold + `🔗` link icon if `link`. Empty person/note show `—`. Mobile = card list (`sched-cards`) with meta line `ตอนแรก {d1} · ที่เหลือ {d2} · {person} {countdown}`, note box, same actions.
- `thaiDateLabel('2026-09-12')` = `ส. 12 ก.ย.` (`TH_DOW` = `อา. จ. อ. พ. พฤ. ศ. ส.`), plus ` {BE year last 2}` when the year != current year; `—` when empty (`L5103`).

### 7.6 "→ เรื่องเปิดใหม่" send-to-new (`scheduleToNewStory`, `L5369`)
- Opens the new-story modal prefilled: `nCode = e.title`, `nLink = e.link`, day pill = Thai weekday of `e.date` (`weekdayOfYmd`, plain local `getDay`, `L2335`; skipped when no date), title `เพิ่มเรื่องเปิดใหม่ (จากกำหนดการ)`; team = `defaultTeam()` (NOT derived from `e.person`); `scheduleSourceForNew = e.id`.
- Nothing is created until `บันทึก`. On save (create path only): new card gets `fromScheduleId = e.id`; source entry gets `sentToNew = true` (`L4861`). Standard new-story validations + duplicate check run; the schedule's own title is not in the 'newstories' list so no self-conflict. Schedule status is NOT changed. Person is not copied onto the card (it is read later at promote time through `fromScheduleId`).
- `sentToNew` is never cleared (deleting the new card leaves the schedule showing `✓ อยู่ในเรื่องเปิดใหม่`).

### 7.7 Add/edit modal (`L897-922`, `openScheduleModal` `L5380`)
- Title `เพิ่มกำหนดการเปิดเรื่อง` / `แก้ไขกำหนดการ`. Fields in order:
  - note box slot (add mode only, see 7.8)
  - `วันตอนแรกออก (ไม่บังคับ — เรื่องที่ตอนแรกมาก่อน)` date + button `วันนี้`
  - `วันที่จะเปิด (ตอนที่เหลือ / ทั้งเรื่อง)` date + `วันนี้` (`setDateToday` = local `todayDateStr()`)
  - `รหัส/ชื่อเรื่อง` placeholder `เช่น 18-28 หรือ ชื่อเรื่อง` (required)
  - `คนทำ (ไม่บังคับ)` select, default `— ยังไม่ระบุ —`; options = all members of all teams (grouped by `<optgroup>` team name when `multiTeam()`); an existing value that is no longer a member stays selectable (`fillPersonSelect`, `L2643`)
  - `สถานะ` select (4 statuses, default `planned`)
  - `ลิงก์ (ไม่บังคับ)` placeholder `https://`
  - `หมายเหตุ (ไม่บังคับ)`
  - buttons `ยกเลิก`, `บันทึก`
- Save validation: empty title -> toast `กรุณาใส่รหัสหรือชื่อเรื่อง`; duplicate check vs schedule list when new or title changed (§6.3). No date validation (date may be empty or any order vs firstDate). Edit of vanished entry -> toast `รายการนี้ถูกลบไปแล้ว`. New: log `เพิ่มกำหนดการ "{title}"`; edit: no log. `persistSchedule()` (toast `บันทึกแล้ว`).
- Delete: confirm title `ลบกำหนดการ`, msg `ลบกำหนดการนี้? (ย้ายไปถังขยะ กู้คืนได้)`; `moveToTrash('schedule', item)`, log `ลบกำหนดการ "{title}"`. Trash label = `title || (ไม่มีชื่อ)`.
- `openScheduleWithCode(code)` (from the "next number" button) opens the add modal with `sTitle = "{code}-"` and the cursor at the end (focus after 50 ms).

### 7.8 Team note `schedule_note` (`L1925-1977`)
- Shared plain-text key `schedule_note` (outside `appdata`; last write wins; no merge). Default text when never saved: `ridi 0\nlezhin -1\nmr.blue 0\ntoptoon 0` (`L1926`; this is a platform counter scratchpad; keep as default or drop, product call).
- Shown ONLY inside the add-schedule modal (not on edit, not on the page). Box title `📝 โน้ต`; `✎` button (tooltip/aria `แก้ไขโน้ต`) or double-click the body (tooltip `ดับเบิลคลิกเพื่อแก้ไข`) to edit. Empty note shows `(ว่าง — กด ✎ เพื่อเขียน)`.
- Edit mode: textarea 8 rows, buttons `ยกเลิก` (discard draft, reload remote) / `บันทึก`. Draft survives redraws (`scheduleNoteDraft`).
- Save: trailing whitespace trimmed (`replace(/\s+$/, '')`); success -> log `แก้โน้ตกำหนดการ`, toast `บันทึกโน้ตแล้ว`; failure -> toast `บันทึกโน้ตไม่สำเร็จ — ลองใหม่`.
- Loaded each time the add modal opens (`loadScheduleNote`), skipped while editing; a value that differs from the cached one redraws the box.

### Quirks
- Opened-section sort: undated opened entries appear at the TOP (reversed no-date rule); `markScheduleOpened` back-fills `date`, so it only happens when status is set to opened through the modal with no date.
- Modal status select can set `firstout`/`opened` without touching dates; setting `opened` via modal does NOT back-fill `date` (only the button does).
- `firstout` entries without `firstDate` (set via modal) get no `ตอนแรก` prefix; countdown then targets `date`.
- Countdown uses the raw calendar date while the rest of the app uses the 20:00 rollover, so at 20:00-23:59 the schedule says "วันนี้" for a date the recurring tabs already consider "tomorrow".
- Stat chip counts by `date` while the row countdown uses `scheduleNextDate`.
- Schedule links open with `target=_blank` and no `rel=noopener`.

---------------------------------------------------------------------------
## 8. Running number / next code - เลขรันถัดไป (`L5236-5273`)

### 8.1 Format
- Code text: `[prefix-]<series>-<n>[-title]`. Regex (`codeSerialOf`, `L5245`): `(?:^|-)<series>-(\d+)(?!\d)`; `<series>` in `CODE_SERIES = ['18','11']` (`L5244`, "add new series only here"). `n` = the running serial. Examples: `18-27` -> series 18 serial 27; `7-18-44` and `3-18-30-<title>` -> serial 44 / 30 (leading `7-`, `3-` is a prefix; source comment calls it the day); `11-5` -> series 11 serial 5.
- Unrelated shapes are ignored: `7-3`, `5-11-1` was ignored historically (older comment `L5238`) but is now counted for series 11 because the regex is unanchored after a dash.
- Meaning of the series number (18 / 11): not documented in code; they are two independent counters (likely source/team batches). Treat as opaque ids. Meaning of the leading prefix: only the comment `[วัน-]` ("day"); nothing in code parses it except `splitCodeName`/`hasCode` (>=2 numeric parts) and `0-` = ended.
- A separate legacy function `codeSerial(str)` (18 only, `L5239`) is still used by `schedulePersonFor` (`L2075-2076`).

### 8.2 Computation (`codeSerialBarHtml`, `L5249`)
- Sources pooled: schedule `title` (ALL statuses incl. opened), new stories `code`, recurring `code` (INCLUDING dropped/ended), AND `new_story_history[].code` (so deleted/finished new stories still reserve their number). Trash is not read directly (history covers trashed new stories; trashed schedule/recurring entries do NOT count).
- Per series: `all` = serials from the pool; skip the series row entirely if empty. `max = Math.max(...all)`; next = `max+1` (gaps are never filled).
- Scope: GLOBAL across teams (no team filter, `viewTeam` ignored). Recomputed on every render of the schedule tab; nothing persisted.
- "Reserved" list: unique serials (ascending) of schedule entries whose status != `opened` for that series.

### 8.3 UI (bar in the schedule toolbar, one row per series that has data)
- `รหัสล่าสุด <b>{series}-{max}</b>` · `เลขถัดไป` + button `{series}-{max+1} ＋` (tooltip `เพิ่มกำหนดการด้วยรหัสนี้`, calls `openScheduleWithCode`) · if any reserved: `จองไว้ยังไม่เปิด: 18-30, 18-31`.
- The next number is NOT written back anywhere and is not reserved until a schedule entry with that code is saved.

### Quirks
- Two people can grab the same next number concurrently; only the duplicate confirm (§6.3) guards it, and only inside one list.
- `max` counts a typo like `18-9999` forever (history never forgets).
- `reserved` includes `firstout` entries (status != opened), so a half-open story still shows as "จอง".
- Series 11 serials are mixed into the same pool test as `5-11-1`-style codes; a code like `11-3-18-5` yields both series.

---------------------------------------------------------------------------
## 9. Cross-feature behavior

- Global search: NONE for these tables. Each tab has its own search: new stories = `code`/`name` (§2, placeholder `ค้นหา...`); history modal = `code` only; schedule tab has no search; recurring tab `ค้นหารหัสหรือชื่อเรื่อง...`; "ทุกเรื่อง" tab searches recurring only (`L5170`). `searchText` is shared by recurring + new-story tabs and reset on tab switch/render (`L3766`, `L5438`).
- Copy/open buttons:
  - Recurring rows have two copy buttons: `🔗` (title `คัดลอกลิงก์ต้นทาง`, or `ยังไม่มีลิงก์ต้นทาง`) and `📋` (title `คัดลอกรหัส · ชื่อเรื่อง`), toasts `คัดลอกลิงก์แล้ว` / `คัดลอกชื่อแล้ว: {text}` / `เรื่องนี้ยังไม่มีลิงก์ต้นทาง` / `เรื่องนี้ยังไม่มีชื่อ` / `คัดลอกไม่ได้ (เบราว์เซอร์ไม่อนุญาต)`, and a per-week green "copied" memory in localStorage (`L2407-2437`).
  - New-story cards and schedule rows do NOT have these. They only show plain anchors: new story `🔗 ลิงก์` + `📁 Drive`; schedule `🔗` icon (link only, no Drive). The only copy action in these features is `📋 คัดลอก` in the split modal (§4.5).
- Activity log (`logActivity`, who = `currentUserName()`, entries `{id,who,text,at}`, kept 30 days / 1500, flushed after ~8 s, `L4110-4138`). Strings written by these features:
  - `เพิ่มเรื่องเปิดใหม่ "{code}"` ; `ลบเรื่องเปิดใหม่ "{name||code}"`
  - `ติ๊ก "{code}" ช่อง {person}[ (แทน)]` ; `เอาติ๊กออก "{code}" ช่อง {person}[ (แทน)]`
  - `"{code}" ติ๊กครบแล้ว — เอาออกจากเรื่องเปิดใหม่ (อยู่ในงานประจำแล้ว)`
  - `แบ่งตอน "{code}" ตอน {from}–{to} ({first} ได้เยอะสุด)`
  - `ย้าย "{code}" เข้างานประจำ (เรื่องเปิดใหม่ยังรอ {names})` ; `ย้าย "{code}" จากเรื่องเปิดใหม่เข้างานประจำ` (plus `เพิ่มเรื่องประจำ "{name||code}"`)
  - `เพิ่มกำหนดการ "{title}"` ; `ลบกำหนดการ "{title}"` ; `เปิดเรื่อง "{title}" แล้ว` ; `ตอนแรก "{title}" ออกแล้ว` ; `แก้โน้ตกำหนดการ`
  - `เลิกทำ: {label}` ; `กู้คืนจากถังขยะ: {label}`
  - Not logged: editing a new story, editing a schedule entry, `sentToNew` marking.
- Undo: only for ticks (§3, 5 s `เลิกทำ` toast, whole-item snapshot). No undo for delete (use trash), split, promote, schedule status changes, note edit.
- Trash: `newstories` and `schedule` collections (`COLLECTION_LABELS` = `เรื่องเปิดใหม่`, `กำหนดการ`); retention 30 days, max 200 (`L3362`); restore gives a fresh id on collision. Restored schedule/new item re-enters lists; restored new story revives its history record (`removedAt` cleared).
- Backup/export counts text: `งานประจำ N · เรื่องใหม่ N · ค่าใช้จ่าย N · กำหนดการ N` (`L3705`).
- Realtime/merge: whole `appdata` is read-merge-write by 3-way `mergeById` per collection with per-field merge when both sides changed (`L3112`); `new_story_history` and `schedule_entries` merge like the others.

---------------------------------------------------------------------------
## 10. Quirks and bugs - keep or drop (recommendation)

Keep (intentional behavior):
- Tick = per-person completion flag, anyone can tick for anyone, `(แทน)` in log, 5 s undo.
- Card status derived from ticks; 3 groups with collapsed done group; ⭐ mine-only chip.
- Round-robin split with fixed last person; pointer advances only on first-time split; ↻ and manual reorder do not move the pointer; copy text format.
- Promote does not require full ticks; partial-tick leaves a self-removing card; full-tick trashes immediately; history records `promotedCode`.
- History is permanent, independent of trash; number counter includes history so numbers are never reused.
- Duplicate-code confirm (allow override), scoped per list, matching by serial for series 18 and 11.
- Four schedule statuses and `firstDate` two-phase flow; opened entries auto-hide after 14 days.

Drop or fix in the rewrite:
- `new_stories.name` (always empty): drop; fix trash label `(ไม่มีชื่อ)`.
- 0-member team counts a card as done (`0===0`).
- Departed/added members vs `split.order` (orphaned episodes). Suggest: show departed people's episodes in the card or filter order on open.
- `splitRotate`/`splitLast` have no editor; consider adding one (currently only seeded for team 1).
- `splitNext` race between two simultaneous splitters; silent write failure.
- Countdown uses raw calendar date vs 20:00 rollover elsewhere; pick one (recommend Asia/Bangkok calendar date, document).
- Stat chip `เรื่องจะเปิดเร็วๆนี้` counts by `date` not `scheduleNextDate`.
- Send-to-new button not offered for `planned`/`preparing` entries without `firstDate`; `sentToNew` never reset when the new card is deleted.
- Schedule person not copied to the new card (only resolved at promote); team of the card ignores the entry's person.
- Mixed `codeSerial` (18 only) vs `codeSerialOf` (18+11) usage; `5-11-1` now counted as series 11.
- Undated opened entries sorting to the top; modal can set `opened` without back-filling `date`.
- `schedule_note` default text is a platform-counter scratchpad (`ridi 0 / lezhin -1 / mr.blue 0 / toptoon 0`); not in `appdata`, so no merge and no backup.
- No global search; no search/filter on the schedule page.
- `target=_blank` links without `rel=noopener`.
