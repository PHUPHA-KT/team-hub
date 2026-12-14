# Phase 2 legacy behavior reference (old app "ระบบจัดการงานคัดเรื่อง")

Source: `C:/Users/tanap/Desktop/เว็บทีมรอง/src/js/app/*.js` (built into index.html by tools/build.js). Cites are `file:line` relative to that folder (e.g. `01:24` = `01-core.js` line 24). All example values below are fabricated. Old data = one JSON blob (`appdata`) with arrays keyed `recurring_stories`, `day_links`, `day_links_archive`, `activity`, `trash`, `teams`, `coin_usage` ... (`20:3`). Device-local prefs (`me`, `auto_today`, `view_team`, `theme`) are per-browser storage; `last_reset_week` is shared (`18:77`).

---------------------------------------------------------------------------
## 0. Time model (CRITICAL)

- `DAY_ROLLOVER_HOUR = 20` (`01:23`). `effectiveNow()` = `new Date()` minus 20 hours (`01:24-28`), browser LOCAL time (Thai users). Port: do this in Asia/Bangkok explicitly.
- Meaning: the "work day" named D runs from **D 20:00 to D+1 19:59**. Examples: Monday 10:00 -> still "อาทิตย์"; Monday 20:00 -> "จันทร์"; Tuesday 19:59 -> "จันทร์"; Tuesday 20:00 -> "อังคาร".
- `todayWeekdayIndex()` = `(effectiveNow().getDay()+6)%7` -> 0=จันทร์ ... 6=อาทิตย์ (`01:29-32`). `todayThaiDay()` = `WEEKDAY_ONLY[idx]` (`26:116`).
- `effDateOnly()` = date part (local midnight) of effectiveNow (`09:16`); `ymdOf(d)` -> `YYYY-MM-DD` local (`09:15`). Used for pause, by-date occurrences, "today" ymd.
- `todayDateStr()` (`01:33`) is the RAW calendar date (no 20h shift). Used only for: `pendingSinceDate`, coin usage `date`, date-input "today" button.
- `currentWeekMondayStr()` (`16:248`): Monday date (YYYY-MM-DD) of the week containing effectiveNow. Flips at **Monday 20:00**. This is the "week start".
- Weekly reset (`16:258-272 resetNonPendingToPending`, `18:74-89`, `22:39-52 maybeWeeklyReset`): shared key `last_reset_week`; if != currentWeekMondayStr -> every non-date story whose status is done/skipped/delayed (any day, if multi-day: any day non-pending) is set back to pending (`statusByDay = {}`, `status='pending'`, `pendingSinceDate=null`). Stories that are `pending` are NOT touched. Date-type (monthDates) stories skipped (`16:257`). Then writes `last_reset_week`. Toast on rollover (only if a previous value existed on load): `ขึ้นสัปดาห์ใหม่ — รีเซ็ตสถานะที่ทำ/งด/เลื่อนแล้วให้อัตโนมัติ`. Runs on load and on every 12 s poll (`23:116`, `23:26`, once per week per device via `weekCheckedFor`).
- Manual reset button (toolbar `26:12`): `รีเซ็ตสถานะที่ทำ/งด/เลื่อนแล้ว` -> confirm title `รีเซ็ตสถานะ`, msg `รีเซ็ตสถานะเรื่องที่ "ทำแล้ว/งด/เลื่อน" กลับเป็น "ยังไม่ทำ"?\nเรื่องที่ยังค้างอยู่จะไม่ถูกแตะ ตัวนับสัปดาห์ค้างจะยังเดินต่อตามเดิม` (`30:112-117`) - same function, whole team (no view filter), then saves with toast `บันทึกแล้ว`.
- Poll every 12 s (`23:116`): if auto-today on, tab=recurring, `dayFilter !== todayThaiDay()` and `dayFilter === lastAutoDay` (user has not chosen another day) -> move filter to new today (`23:30-37`).

---------------------------------------------------------------------------
## 1. Story (recurring) fields - old JSON shape (exhaustive)

Array `recurring_stories`, one object per story. Fabricated example (multi-day + by-date + backlog + dropped variants merged for illustration):

```json
{
  "id": "r1k2m3ab",            // string, uid('r') = 'r'+Date.now().toString(36)+4 rand chars (16:305)
  "code": "7-18-44",           // string, free text, may be ''. See code format below
  "name": "ชื่อแปลตัวอย่าง",     // string Thai translated name, '' allowed IF origName set
  "origName": "원제 예시",       // string|absent. original name (KO/JP/EN). absent = none
  "day": "จันทร์",              // string, FIRST day; always kept in sync with days[0] (03:47)
  "days": ["จันทร์","พฤหัสบดี"], // string[]|absent. ABSENT when single day. Thai full day names (see enum)
  "statusByDay": {"จันทร์":"done","พฤหัสบดี":"pending"}, // object|absent. only when days.length>1
  "status": "pending",         // 'pending'|'done'|'skipped'|'delayed'. summary for multi-day (done iff all days done else pending)
  "monthDates": [8,18,28],     // int[]|absent. only when days==['ตามวันที่']; 1..31 sorted unique
  "monthDatesSince": "2026-10-03", // YYYY-MM-DD|absent, set first time story becomes by-date (03:43)
  "dateStatus": {"2026-10-18":"done"}, // object|absent; key = occurrence date YYYY-MM-DD, value status; keep last 6 keys (03:26-27)
  "person": "เหนือ",            // string|'' (owner, a team member name; '' = ยังไม่ระบุ)
  "team": 2,                   // int|absent. absent = team 1 (setTeam deletes key when 1) (16:9-10)
  "link": "https://example.com/series/123",   // source URL string ('' or absent)
  "gdrive": "https://drive.google.com/drive/folders/xyz", // string
  "chapter": "",               // legacy string, always '' on create, no UI (30:173, 29:108)
  "pendingEpisodes": [12, 13, 9.5, "พิเศษ"],  // (number|string)[] backlog; always sorted when saved by UI
  "pendingOwners": {"n:12":"บิ๊ก"},   // object|absent; epKey -> person (old owner of that ep). see s5
  "pendingSinceDate": null,    // 'YYYY-MM-DD'|null. VESTIGIAL: set by updateStatus/migration (29:98-102, 18:62-67), reset to null on weekly reset; NOT displayed anywhere (isOverdue/weeksOverdueCount in 01:45-56 unused)
  "lastEp": 24,                // number|string|absent. last done episode (s5)
  "dropped": "ended",          // 'ended'|'lc'|'hiatus'|'finished'|absent (never null after undrop: key deleted 29:77-78)
  "pauseUntil": "2026-11-15",  // YYYY-MM-DD|absent
  "lcCheck": {"at":"2026-11-01T03:00:00.000Z","by":"ชื่อคนเช็ค","found":true}, // object|absent; found only when LC found
  "seasonCheckedAt": "2026-11-02T03:00:00.000Z", // ISO|absent
  "seasonCheckedBy": "เหนือ",   // string|absent (only set when myPerson known, else deleted 07:46)
  "coinsPerEp": 3              // number>0|absent (phase 4)
}
```
Legacy-only: `done` boolean (migrated to `status` at load `18:59-61`). Field types seen in the real seed: id/code/name/day/person/link/gdrive/chapter/status = string, pendingEpisodes = list, pendingSinceDate = null|string, dropped = string (optional).
Create defaults (`30:173`): `{id, ...data, chapter:'', status:'pending', pendingSinceDate:null, pendingEpisodes:[]}`; then `setTeam`, `normalizeDays`. `data` = code, name, origName (empty string kept ''), day, days, monthDates (undefined if not monthly), person, team, link, gdrive, coinsPerEp (undefined if not >0, key deleted on edit `30:169`).
Edit (`30:167`): `Object.assign(item, data)` - keeps status/backlog/etc.; then `normalizeDays`.

Enums:
- Day names (Thai full, stored as-is, NOT indexes): `DAY_ORDER = ['จันทร์','อังคาร','พุธ','พฤหัสบดี','ศุกร์','เสาร์','อาทิตย์','ตามวันที่','ไม่ระบุวัน','จบแล้ว']` (`01:12`). `WEEKDAY_ONLY` = first 7 (`01:19`). `MONTH_DAY='ตามวันที่'` (`09:6`), `ENDED_DAY='จบแล้ว'` (`07:5`). `DAY_EXCLUSIVE=['ตามวันที่','ไม่ระบุวัน','จบแล้ว']` (`03:63`): choosing one unchecks all others, choosing a weekday unchecks them.
- Status (`01:13-18`): pending `ยังไม่ทำ`(bg #f1f3f6 fg #5b6472), done `ทำแล้ว`(#e6f7ee/#1a9c6b), skipped `งด`(#fdf3e3/#b9791b), delayed `เลื่อน`(#f1eafd/#7b3fd4).
- Dropped reasons `DROP_META` (`16:297-302`): `ended`=`จบซีซั่น` (#eef1f6/#5b6472); `lc`=`LC (ถูกลิขสิทธิ์)` (#fdeaea/#c0392b); `hiatus`=`งดไม่มีกำหนด` (#f1eafd/#7b3fd4); `finished`=`จบแล้ว` (#e6f7ee/#1a9c6b). Key order in the "change reason" picker = ended, lc, hiatus, finished; in the "drop" picker = ended, finished, lc, hiatus (`29:39-42`).
- Day-pill colours `dayPillStyle` (`25:74-82`): จันทร์ #fdecec/#c0392b, อังคาร #fdf3e3/#b9791b, พุธ #eafaf0/#1a9c6b, พฤหัสบดี #f1eafd/#7b3fd4, ศุกร์ #eaf2fd/#1c6fd1, เสาร์ #fdf1e6/#e07a29, อาทิตย์ #fdecec/#c0392b, ตามวันที่ #e4f5f7/#0e7c86, ไม่ระบุวัน #f1f3f6/#8a94a3, จบแล้ว #f1f3f6/#5b6472.

Story code format: free text, no enforced regex. Conventions: `[วัน-]<series>-<serial>[-ชื่อ]` with `CODE_SERIES=['18','11']` (`34:9`; regex `(?:^|-)<series>-(\d+)(?!\d)`), plus other styles (`7-3`, `5-11-1`, `4-9`, `7-18-44`). Prefix `0-` = permanently ended story: excluded from season check (`07:10`) and from the calendar new/no-owner tray (`37:29,36`), and in calendar shown only in "ยังไม่ระบุคนทำ" card. Duplicate-code check on save (only when code changed, `30:144`; `10:10-27`): matches exact code (case-insens) OR same series serial in same list; confirm title `รหัสซ้ำ`, msg `เลข 18-N มีอยู่แล้วในงานประจำ:\n• <code · name> (max 5, then • …อีก N)\n\nบันทึกต่อไหม?` (or `รหัส "X" มีอยู่แล้วใน...`). OK=save anyway. (Cross-list label uses recurring/newstories/schedule; phase 2 only needs the recurring list.)

"เว็บต้นทาง" field names: the story's source-site URL field is `link` ("ลิงก์ต้นทาง"; modal label `ลิงก์ต้นทาง (ไม่บังคับ)` placeholder `https://`, `body.html:50`); Drive folder is `gdrive` (`ลิงก์ Google Drive (ไม่บังคับ)`, placeholder `https://drive.google.com/...`). There is NO separate stored "site" field - the site badge is derived from `link` host. (Day-download links use `url`.)

Names: `displayName(item)` = `name || origName || ''` (`04:69`). `origNameHtml` shows small original name line only if BOTH exist (`04:71`). `nameMatches` searches both case-insens (`04:74`). Row title fallback `(ไม่มีชื่อ)`. Save validation: need name or origName else toast `กรุณาใส่ชื่อเรื่อง (ชื่อแปลหรือต้นฉบับอย่างน้อย 1 ช่อง)` (`30:140`). Load migration (`18:55-58`): if name has CJK but no Thai and no origName -> move name to origName, name=''.

Source-site badge (`04:36-65`): `sourceInfo(url)`: `new URL(url).hostname`, strip leading `www.`, lowercase; invalid URL -> no badge. Table (exact host match, subdomains NOT folded):
`lezhin.com`->LZ; `ridibooks.com`->RIDI; `page.kakao.com`->KKO; `toptoon.com`->TT; `mrblue.com`->MRB; `mangadex.org`->MD; `en-thunderscans.com`->THS; `vortexscans.org`->VTX; `asurascans.com`->ASR. Unknown: drop TLD (last label), also drop a second-level `co|com|net|org|ac|go|or|ne`, take last remaining label, `slice(0,8)`, grey style. Badge title = host. Colours per entry in `04:39-47` (LZ #fdecec/#c0392b, RIDI #e6f0fb/#1f5fbf, KKO #fff6d6/#9a6d00, TT #e8f7f1/#1a7f57, MRB #eaf2ff/#2b4c8c, MD #fdeee6/#b3541e, THS/VTX #f1ecfa/#6a3fb3, ASR #e4f5f7/#0e7c86). `linkHostLabel(url)` (`28:55`) = hostname minus www, fallback text `เปิดโฟลเดอร์โหลด` (used in "ทุกเรื่อง" link cell and unnamed day links).

safeUrl (`16:308-317`): trims; http/https/mailto kept; bare domain-looking (`^[A-Za-z0-9][A-Za-z0-9.-]*\.[A-Za-z]{2,}([/?#]|$)`) -> prefix `https://`; empty or anything else (javascript:, data:) -> `#`.

---------------------------------------------------------------------------
## 2. Recurring page (งานประจำ) `renderRecurring` (`26:1-108`)

Toolbar: search (`ค้นหารหัสหรือชื่อเรื่อง...`, 150 ms debounce `10:38-40`, clear button title `ล้างคำค้น`), `+ เพิ่มเรื่อง`, `รีเซ็ตสถานะที่ทำ/งด/เลื่อนแล้ว`. Then (in order): day-links bar (s8), missed strip (s6), season-check strip (s7), mobile filter toggle, filter panel: workload cards, row1 chips, row2 (auto-today + day chips), row3 person chips. `searchText` is one shared var cleared on tab switch (`25:3`, `36:3`).

Filter chips:
- Row1: `⭐ งานของฉัน` + ` (name)` if myPerson known (active when personFilter==myPerson; dim + opens picker if unknown) ; `⚙️` (title `ตั้งว่าฉันคือใคร`); `⚠️ งานค้างของฉัน (N)` (title `เฉพาะเรื่องที่ฉันมีตอนค้างต้องเคลียร์`; N=`myPendingEpTotal()` `25:85`: sum over ALL recurring (no view filter) of pendingEpsByPerson(r)[myPerson]); `📥 ดูเรื่องดรอป/จบ` <-> `⬅ กลับงานปกติ`; when showOnlyPending: red chip `⚠️ เฉพาะงานค้าง` + (`ของ<person>` if person filter) + ` (กดเพื่อออก)` (click = setDayFilter('ทั้งหมด') which clears showOnlyPending).
- Row2: `📍 วันนี้อัตโนมัติ: เปิด` / `ปิด` (title `เปิดเว็บแล้วกรองมาที่วันนี้อัตโนมัติ`), then chips `ทั้งหมด` + the 10 DAY_ORDER names; today's weekday chip gets `📍 ` prefix.
- Row3: `ทั้งหมด` + team members (`PEOPLE`).
- Mobile: button `🔍 ตัวกรอง` + ` · <day> · <person> · เฉพาะตอนค้าง · ดรอป/จบ` (non-default parts) or `✕ ปิดตัวกรอง` (`25:116-129`).
- `setDayFilter` / `setPersonFilter` / `toggleShowDropped` all set `showOnlyPending=false` (`26:110,128,129`). Initial: `dayFilter='ทั้งหมด'`, `personFilter='ทั้งหมด'`, `showDropped=false`.

`matchesFilters(item)` (`25:99-113`), all must pass:
1. `inView(item)` = `!viewTeam || teamOf(item)===viewTeam` (viewTeam 0 = all teams; `teamOf` = item.team>0?item.team:1) (`16:16`).
2. `effDropped = !!dropped && pendingEpisodes.length===0`. If effDropped && !showDropped -> hide; if showDropped && !effDropped -> hide. (Dropped-with-backlog stories stay in normal list with "รอดรอป" badge.)
3. showOnlyPending: when person=ทั้งหมด need pendingEps>0; else need `pendingEpsByPerson(item)[personFilter]` truthy.
4. dayFilter != ทั้งหมด: `itemDays(item).includes(dayFilter)` OR (`dayFilter===todayThaiDay()` && `isDateToday(item)`) (by-date story whose current occurrence = effective today shows under today's weekday). NOTE: dayFilter also applies in dropped mode (quirk; see s14).
5. personFilter != ทั้งหมด: `isPersonInvolved(item, person)` = `item.person===p` OR p owns a foreign backlog ep on it (`02:23`).
6. search (lowercase `includes`): code OR name OR origName.

Grouping: groups per team member of current view (`PEOPLE`) + `''` bucket for any person not in PEOPLE (empty or other team). Section header: coloured by PERSON_COLOR (blue/green/purple/orange cycling by member index across all teams `16:35-37,43-44`; gray for unassigned); text = person name (+ ` · <teamName>` when viewing all teams and multiTeam) or `ยังไม่ระบุคนทำ`; right small text `${items.length} เรื่อง · ${weekEpTotal(items)} ตอน/สัปดาห์`. `items.length` counts stories (post-filter), not rows.
Rows: a story with N days yields N rows (only the filtered day if dayFilter set, or by-date row under today filter); rows sorted by `DAY_ORDER.indexOf(rowDay)` within a person. So groupings: weekday rows in Mon..Sun order, then `ตามวันที่`, `ไม่ระบุวัน`, `จบแล้ว`. A multi-day story shows badge `N วัน/สัปดาห์` (title = days joined ` · `). `itemDays(item)` = `days` if non-empty array else `[day || 'ไม่ระบุวัน']` (`03:7`).
`weekEpCount(item)` = 0 if paused else count of days != `จบแล้ว` (ไม่ระบุวัน=1, ตามวันที่ counts as 1 day entry regardless of # of monthDates) (`03:12`).

Row content (`26:70-90`): [source badge][code · ][displayName or (ไม่มีชื่อ)][multi badge][drop badge][pause badge][copy buttons 🔗 📋]; orig-name line; ep-line with last-ep badge; backlog badge/chips; day pill; then normal rows: `＋ ตอน` (opens backlog manager, title `จัดการตอนที่ค้าง`), 🔗 link anchor (`ลิงก์ต้นทาง`; if none, click prompts `ใส่ลิงก์ต้นทางของเรื่องนี้`), 📁 drive anchor (`ลิงก์ Google Drive`; prompt `ใส่ลิงก์ Google Drive ของเรื่องนี้` placeholder `https://drive.google.com/...`), status control, `⋯` menu (title `แก้ไข / ดรอป / ลบ`). Effectively-dropped rows instead show: `↩ เอากลับ`, ✎ (title `แก้ไข`), ✕ (delete). Day pill text: weekday name, or `monthDatesLabel` = `วันที่ 8·18·28` / `ตามวันที่ (ยังไม่ตั้ง)` with title `รอบนี้ วันที่ X · รอบถัดไป วันที่ Y` (`09:56-57`). Paused rows get class `item-paused` (faded).
`⋯` menu (`08:57-70`): `✎ แก้ไข`; if dropped `↩ ยกเลิกการรอดรอป` else `⏏ ดรอปเรื่อง…`; if paused `▶ ยกเลิกพัก (กลับมาแล้ว)` else `⏸ พักชั่วคราว…`; `🗑 ลบเรื่อง` (danger).
Delete (`30:104-111`): confirm `ลบเรื่องนี้? (ย้ายไปถังขยะ กู้คืนได้)` title `ลบเรื่อง`; moves item to `trash` as `{trashId:uid('t'), coll:'recurring', deletedAt, label:'<code> · <displayName>', item}` (`21:21-31`); activity `ลบเรื่อง "name"`; save toast `บันทึกแล้ว`. (Trash page itself is not phase 2 but restore pushes item back `21:40`.)
Empty state: `ยังไม่มีเรื่องที่ดรอป/จบซีซั่น` (dropped mode) else `ไม่พบเรื่องที่ตรงกับตัวกรอง`.

Stats chips on top (`25:23-43`, phase-2 relevant): `<b>N</b> เรื่องประจำ` (active = !effDropped && inView); `<b>N</b> ทำแล้วสัปดาห์นี้` = sum over active of days whose `dayStatus==='done'`; if any backlog: red chip `<b>E</b> ตอนค้าง (S เรื่อง)`. Alert bar (`25:46-72`): `มีงานค้างอยู่ E ตอน จาก S เรื่อง — อย่าลืมเคลียร์นะ` + button `ดูงานค้าง` (-> recurring tab, day=ทั้งหมด, person=ทั้งหมด, showDropped=false, showOnlyPending=true, scroll top) + ✕ (title `ปิดการแจ้งเตือน`, dismiss for session). Money chips (บาทที่ใช้ไป, เรื่องเปิดใหม่, เรื่องจะเปิดเร็วๆนี้) are NOT phase 2 (stub).

### Workload cards (`27:20-40`)
Per member of `PEOPLE` (current view's team members), over `recurring` where `!r.dropped` (raw flag, not effective!) and `r.person` in PEOPLE (no search/day/person filter applied, no explicit inView but PEOPLE already = view-team members): `stories++` (by r.person); `week += weekEpCount(r)` (paused=0); `eps += pendingEpsByPerson(r)[p]` for every owner p in PEOPLE (so foreign backlog counts for the old owner, not the current owner). Card text: `<b>S</b> เรื่อง · <b>W</b> ตอน/สัปดาห์ · <b>E</b> ตอนค้าง` (E red #c0392b when >0). Name gets ` ⭐` if it is `myPerson`; card has a `wl-mine` class; click -> `setPersonFilter(p)`.

### "ฉันคือใคร" / งานของฉัน (`27:2-17`, `25:89-98`)
`myPerson` is device-local (`me`). Default from login: if `currentUser().name` is a team member (`18:95-101`). Picker (`uiPick`): title `ฉันคือใคร`, msg `เลือกชื่อของคุณ (จำไว้เฉพาะเครื่องนี้)`, one button per member (label + ` ⭐` if current, hint = team name when multiTeam), plus `ล้าง` (hint `ไม่ระบุว่าเป็นใคร`) when set; cancel `ยกเลิก`. Picking switches viewTeam to my team and sets personFilter=me.
`⚠️ งานค้างของฉัน` (`showMyPending`): no myPerson -> opens picker first; if already in that mode (showOnlyPending && personFilter==me) -> exit (showOnlyPending=false); else switch to my team if needed, person=me, day=ทั้งหมด, showDropped=false, showOnlyPending=true.
Auto-today (`26:117-127`, `18:102-107`): pref `auto_today` '1'/'0' device-local, default ON. On load `dayFilter=todayThaiDay()`, `lastAutoDay=dayFilter`. Toggle: when turned on jump to today now. Toasts: on `เปิดเว็บแล้วจะกรองมาที่วันนี้อัตโนมัติ (เปลี่ยนวันตอน 2 ทุ่ม)`, off `ปิดการกรองวันนี้อัตโนมัติแล้ว`. Poll behaviour in s0. Undrop sets `lastAutoDay=null` so poll won't yank back (`29:85`).

---------------------------------------------------------------------------
## 3. Status per day (`08:33-56`, `29:92-107`, `03:14-35`)

Control `statusCtlHtml(item, rowDay)`: two buttons. Main button label = status label (prefix `✓ ` when done), coloured by STATUS_META; title `คลิกเพื่อสลับ ทำแล้ว / ยังไม่ทำ`. Click = `toggleDayDone`: current `done` -> `pending`; ANY other (pending/skipped/delayed) -> `done`. `▾` button (title `เลือกสถานะอื่น (งด / เลื่อน)`, aria `เลือกสถานะอื่น`) opens pop menu listing all four statuses in STATUS_META order (ยังไม่ทำ, ทำแล้ว, งด, เลื่อน), current has `● ` prefix (others `　` full-width space), clicking the current one is a no-op. Paused story: non-clickable `⏸ พัก` span (title `พักชั่วคราว — กลับมาลง <date> (ยกเลิกได้ที่เมนู ⋯)`).
No "แทน" (on-behalf) concept for recurring statuses. The word `แทน` exists only in new-stories contribution ticks (`31:166-172`, activity suffix ` (แทน)` when person != myPerson) = phase 3 - ignore. Anyone can change any story's status; activity log records `currentUserName()` (`28:20-26`: account name > myPerson > email prefix > `ไม่ระบุ`).

`updateStatus(id, value, day)` (`29:92`): unknown id/status ignored; snapshot for undo; `day` falls back to `itemDays[0]` if not in the story's days; `setDayStatus`; `pendingSinceDate = todayDateStr()` iff value==='pending' && `dayHasPassed(day)` else null; activity `เปลี่ยนสถานะ "<name||code>"[ (<day>) if multi-day] เป็น <label>`; undo toast `"<displayName||code>" → <label>`; re-render; save silently (no "บันทึกแล้ว"). No other toast.

Where status is stored (`dayStatus`/`setDayStatus` `03:14-35`):
- By-date story (`days` includes `ตามวันที่`): status is keyed by occurrence date: `dateStatus[currentOccurrence(item)]` (default pending; no occurrence yet -> pending). Set also copies to `item.status`; if no occurrence, only `status` changes. Prune to newest 6 keys (sorted string order).
- Single-day: `item.status`.
- Multi-day: `statusByDay[day]`; then `item.status = all days done ? 'done' : 'pending'`.
`dayHasPassed(day)` = weekday index < todayWeekdayIndex (false for non-weekday names) (`03:36`).
`normalizeDays` (`03:41-59`, run after every add/edit/calendar move): if days include `ตามวันที่` set `monthDatesSince` = ymd(effDateOnly) if unset; else delete `monthDates`, `monthDatesSince`, `dateStatus`. De-dup days; `day=days[0]`; >1 days -> keep `days`, drop `statusByDay` keys not in days, recompute `status`; 1 day -> if `statusByDay[thatDay]` exists copy to `status`, then delete `days`+`statusByDay`.
Modal day picker (`03:61-84`): checkboxes: week group Mon-Sun, other group ตามวันที่/ไม่ระบุวัน/จบแล้ว; none checked -> `['ไม่ระบุวัน']`; defaults for new story `['จันทร์']` (`30:130`). Hint text `ติ๊กได้หลายวันถ้าเรื่องลงหลายวันต่อสัปดาห์ — แต่ละวันมีสถานะทำแล้ว/ยังไม่ทำแยกกัน`. By-date input shown when `ตามวันที่` checked: placeholder `วันที่ของเดือน เช่น 8, 18, 28`; parse = split on non-digits, 1..31, unique sorted (`09:12`); empty -> toast `ใส่วันที่ของเดือน เช่น 8, 18, 28` and block save (`30:148`). Modal labels: title `เพิ่มเรื่องประจำ`/`แก้ไขเรื่องประจำ`; fields `รหัสเรื่อง (เช่น 4-9)` (placeholder `ไม่บังคับ`), `ชื่อแปล (ไทย)` (`ชื่อเรื่องภาษาไทย`), `ชื่อต้นฉบับ` (`เกาหลี / ญี่ปุ่น / อังกฤษ`), `คนทำ` + team select (shown only when >1 team; person select first option `— ยังไม่ระบุ —`), `วัน`, link, coins, drive; buttons `ยกเลิก` / `บันทึก` (`body.html:37-57`). Save then shows `บันทึกแล้ว`.

### By-date (`monthDates`) rules (`09:1-57`)
- `monthDates(item)` normalized 1..31 unique sorted.
- `currentOccurrence`: look back at most 3 months from effective-today's month; in each month iterate dates descending, skip dates > days-in-month (e.g. 31 in a 30-day month = skipped), return first `<= effective today` as `YYYY-MM-DD`; else null. `nextOccurrence` = first date `> today` within 3 months forward.
- `isDateToday` = type date && currentOccurrence == ymd(effDateOnly).
- `dateOccPassed(item)` = occurrence exists && occ < today ymd && (no monthDatesSince || occ >= monthDatesSince) (anti back-warn).
- New occurrence => status auto "pending" because keyed by a new date; NOT affected by the Monday weekly reset (`16:257`). Day is 20:00-based.
- Shows under day chip `ตามวันที่`, and also under today's weekday chip when `isDateToday`. Calendar chip tag `📅 8·18·28`.

---------------------------------------------------------------------------
## 4. Undo (5 s) (`08:72-119`)

Single global slot `undoState {label, snaps, timer}`. `snapItem(collKey,id)` = deep JSON clone of the full story BEFORE the change (includes lastEp, backlog, all statuses). `offerUndo(label, snaps)` shows a bottom toast `<label>` + button `เลิกทำ`, auto-hides after `UNDO_MS = 5000`; a new offer replaces (and cancels) the previous one. `runUndo`: for each snapshot replace the item by id in the collection (or re-add if it was deleted; or remove if `before` null), remove any trash entry of that item, activity `เลิกทำ: <label>`, rerender, save, toast `เลิกทำแล้ว`.
Actions that offer undo: status change; finish a backlog ep (inline ✕ or modal ✓): label `ทำ<epLabel> "<name>" แล้ว`; mark LC checked `เช็ค LC "<name>"`; LC-found drop `ดรอป (LC) "<name>"`; pause `พัก "<name>"`; unpause `ยกเลิกพัก "<name>"`; calendar move `ย้าย "<name>" → <person> · <วันXXX>`. NOT undoable: drop via menu, undrop, add backlog, clear all backlog (has confirm), season check, name edits, lastEp edit, links.
Keyboard (`08:121-140`): Esc closes pop menu > calendar selection > top modal (confirm/prompt -> cancel click); Enter confirms the confirm dialog unless focus is on a button.
Dialog primitives: confirm (`uiConfirm(msg,title)` default title `ยืนยัน`, buttons `ยกเลิก`/`ตกลง`); prompt (`uiPrompt(message,{value,placeholder})`, returns trimmed string or null on cancel; default title `กรอกข้อมูล`); pick (`uiPick(title,msg,options)` buttons grid + `ยกเลิก`); choice (`uiChoice` two custom buttons; backdrop click = null). Toast: 1.8 s (`17:23-27`).

---------------------------------------------------------------------------
## 5. Backlog episodes (ตอนค้าง)

Shape: `pendingEpisodes` array of `number` (12, 9.5) or `string` (`พิเศษ`, `ตอนพิเศษ 2`). No object entries. There is no separate "ตอนพิเศษ" type; special = any text value. Text UI placeholder `เช่น 12, 13, 9.5, พิเศษ`.
- `epKey(ep)` = `'n:'+ep` for numbers, `'s:'+String(ep).trim().toLowerCase()` for text (`01:61`) - used for de-dup and as `pendingOwners` keys.
- `epLabel(ep)` = `ตอน 12` for numbers; text shown raw (`พิเศษ`) (`01:62`).
- `sortEpisodes`: numbers ascending first, then texts by `localeCompare(...,'th')` (`01:63-71`).
- `parseEpisodeInput(raw)` (`01:75-88`): split on `,` or newline; trim; chunk made only of digits/dots/whitespace is further split on whitespace (so `12 13 14` = three); other chunk kept whole. Token matching `^-?\d+(\.\d+)?$` -> number, kept only if `> 0` (0/negatives dropped); other token kept as string only if length <= 30 (else dropped). Fraction like `9.5` allowed.
- Add (`30:50-66`, button `เพิ่ม`, Enter key): nothing parsed -> toast `ใส่เลขตอน หรือชื่อตอน เช่น 12, 9.5, พิเศษ`. Merge into Map by epKey (duplicates ignored), sort, save. `added` = only new keys -> `recordCoinUse(item, added)` (PHASE 4 HOOK, see s12) and activity `ใส่ตอนค้าง "<name>" ตอน 12, ตอน 13`. Input cleared. Silent save.
- Manager modal (`body.html:254-272`): title `ตอนที่ค้าง — <name||code>` + ` · <foreignBacklogLabel>` if foreign owners; helper `กด ✕ บนตอนที่ทำเสร็จเพื่อเอาออก · พิมพ์เลขตอนเพิ่มได้หลายตอน (คั่นด้วยเว้นวรรคหรือจุลภาค)`; chips render `<epLabel>` + button `✓` (title `ทำตอนนี้เสร็จแล้ว`); empty `ไม่มีตอนค้าง 🎉`; button `✓ ทำเสร็จหมดแล้ว — เคลียร์ทุกตอน` (hidden when none); field label `เพิ่มตอนที่ค้าง`; footer `เสร็จ`. Deleted-elsewhere: `เรื่องนี้ถูกลบไปแล้ว (จากเครื่องอื่น)`.
- Remove one (modal ✓ or inline ✕ on row chip, `16:219-232`): `bumpLastEp(item, ep)`, remove ep, `clearPendingOwnerIfDone`, activity `ทำตอนค้าง "<name>" ตอน N แล้ว`, undo offered. If story is `dropped` and backlog now empty: toast `เคลียร์ตอนค้างหมดแล้ว — ย้าย "<name>" เข้าดรอป/จบให้เรียบร้อย` (modal closes).
- Clear all (`✕ล้าง` = the `✓ ทำเสร็จหมดแล้ว — เคลียร์ทุกตอน` button, `30:67-82`): confirm title `เคลียร์ทุกตอน`, msg `ทำครบทุกตอนแล้ว เอาตอนที่ค้างออกทั้งหมด?`; `bumpLastEp(item, all eps)`, empty backlog, clear owners; activity `เคลียร์ตอนค้าง "<name>" ทั้งหมด (<labels>)`; saved WITH toast `บันทึกแล้ว`; same dropped toast; no undo.
- Row display `overdueBadgeHtml` (`16:202-231`): red pill `ค้าง N ตอน` with colour by count (>=10 #641e16, >=6 #922b21, >=3 #c0392b, else #e0403a) then label `ตอน` + a chip per ep (raw number/text) each with ✕ button. Chip title `ทำตอน N เสร็จแล้ว` (+ ` — ตอนนี้ <owner> ต้องเคลียร์ ไม่ใช่ของ <current person||คนทำปัจจุบัน>` for foreign). If foreign owners exist: one row per owner (current person first), chip border in owner colour, owner pill, note `<owner>ต้องเคลียร์`.
- `lastEp` (`04:1-34`): number or string. Auto-updated ONLY by `bumpLastEp` when a backlog ep is finished/cleared: replaced only if new ep numerically `>` current (`isLaterEp`: empty current => always; if either is non-numeric => false). Status toggles do NOT touch it. Badge `ล่าสุด <epLabel>` or `ล่าสุด ?` (title `กดเพื่อแก้ตอนล่าสุดที่ทำแล้ว`) shown on every row and in "ทุกเรื่อง". Edit prompt: title `ตอนล่าสุดที่ทำแล้วของ "<name||code>" (เว้นว่าง = ล้าง)`, placeholder `เช่น 24, 9.5, พิเศษ`; blank = delete lastEp; parsed with parseEpisodeInput; unparseable -> toast `ใส่เลขตอน หรือชื่อตอน เช่น 24, 9.5, พิเศษ`; value = last of `sortEpisodes(eps)` (so if text tokens present, a text wins; else max number); unchanged = no-op; activity `ตอนล่าสุด "<name>" → <label|ล้าง>`; saved silently.
- Sort order of backlog = `sortEpisodes` (above). Effectively-dropped = `dropped && backlog empty`.

### Old-owner backlog when person changes (`02`)
`pendingOwners = { <epKey>: "<person>" }` only for eps owned by someone other than `item.person`. `epOwner(item,ep) = pendingOwners[epKey] || item.person`. Helpers: `foreignPendingEps`, `hasForeignBacklog`, `pendingEpsByPerson` -> `{person:count}`, `clearPendingOwnerIfDone` (drops owners for eps no longer pending, or equal to current person; deletes field when empty), `foreignBacklogLabel` -> `ตอน 14, ตอน 15 ของ ยูตะ · ตอน 9 ของ เหนือ` pattern (`<labels> ของ <person>`, joined ` · `).
`resolveBacklogOnReassign(item,newPerson)` (called before changing person in the edit modal `30:165` and calendar `37:126`): `own` = eps owned by current owner; any `pendingOwners` entries equal to newPerson are deleted (debt becomes his own); if no own eps or no old owner -> proceed. Else 2-way dialog title `ตอนค้างให้ใครทำ`, msg `"<name||code>" ยังค้าง N ตอน (ตอน 12, ตอน 13)\nย้ายเรื่องไปให้ <new> แล้ว ตอนค้างพวกนี้ให้ใครเคลียร์?`, OK button `<old> ทำต่อ (คนเดิม)` -> record `pendingOwners[epKey]=old` for each own ep; alt button `<new> รับไปด้วย` -> nothing recorded (they follow the new person); backdrop/Esc = cancel -> the whole reassign is aborted (edit modal save returns without saving; calendar re-renders unchanged). Items with no `pendingOwners` = all eps belong to current person.
`isPersonInvolved`, workload, `myPendingEpTotal`, person filter + showOnlyPending all use these owner semantics. Calendar chip badge `(ค้าง N · <person count, ...foreign only>)`.

---------------------------------------------------------------------------
## 6. Missed strip (`06`, `07:53-94`)

`missedRows()`: for each story: skip if `isEffectivelyDropped` or `isPaused` or not `inView` or (personFilter != ทั้งหมด && !isPersonInvolved). For each `itemDays(item)` day: row if (`day===ตามวันที่` ? `dateOccPassed(item)` : `dayHasPassed(day)`) AND `dayStatus(item, day)==='pending'`. Window = days of the CURRENT week (Mon 20:00 week) with weekday index < today's index (weekday days only; ไม่ระบุวัน/จบแล้ว never), plus by-date stories whose latest occurrence is before effective-today and after `monthDatesSince`. Rows sorted by weekday index (by-date rows first, index -1). Not affected by day filter, search, or showOnlyPending. Hidden entirely in showDropped mode.
Strip: head `🕗 ผ่านวันแล้วยังไม่ได้ทำ` + (` ของ<person>` if filtered) + ` <b>N</b> รายการ` + toggle `ซ่อน ▴`/`ดู ▾` (collapsed by default, session var `missedOpen`). Row: day pill (by-date: `วันที่ N`), `code · displayName` + small person, buttons `✓ ทำแล้ว` (=> `updateStatus(id,'done',day)`, includes undo) and `＋ ค้าง` (title `ยังไม่ได้ทำตอนนี้ — ใส่เข้าตอนค้าง แล้วตั้งวันนั้นเป็น เลื่อน`).
`＋ ค้าง` (`06:76-94`): prompt `"<name||code>" (<day>) ตอนที่ยังไม่ได้ทำ — ใส่เข้าตอนค้าง`, default value `guessNextEp(item)` = `floor(max(lastEp, all numeric pending eps)) + 1` (text ignored; '' if none), placeholder `เช่น 24, 9.5, พิเศษ`; blank parse -> toast `ใส่เลขตอน หรือชื่อตอน เช่น 24, 9.5, พิเศษ`; merge like add (dedupe); `recordCoinUse` (phase 4 hook); `setDayStatus(item, day, 'delayed')`; `pendingSinceDate=null`; activity `ใส่ตอนค้าง "<name>" ตอน N (ยังไม่ได้ทำ[ <day> if multi])`; silent save; toast `ใส่ตอนค้างแล้ว — ตอน N` (NO undo).
Caveat: the Monday-20:00 reset leaves `pending` stories pending, so an unfinished Friday story from last week is not "missed" again until Friday passes again (no cross-week carry; `pendingSinceDate` is the vestigial attempt).

---------------------------------------------------------------------------
## 7. Season-check strip (ตรวจเรื่องจบซีประจำเดือน) (`07:1-51`)

What: stories parked on day `จบแล้ว` (season ended, waiting for the next season) are listed once a month for someone to confirm whether a new season exists.
`endCheckDue(item)`: not effectively dropped; `itemDays` includes `จบแล้ว`; code NOT starting `0-` (after trim) ; `inView`; and (`seasonCheckedAt` missing OR invalid date OR its calendar month (`monthKeyOf`, local `YYYY-MM`, plain date, no 20h shift) != current month). So reappears on the 1st of next month.
Rows filter: personFilter ทั้งหมด, or `r.person===personFilter`, or person not in PEOPLE (unassigned). Sorted by `code` `localeCompare('th',{numeric:true})`. Hidden in showDropped mode; unaffected by day filter/search. Collapsed by default (`endCheckOpen`).
Head: `🔍 เรื่องจบซี — ตรวจประจำเดือน<TH_MON[month]> ว่ามีซีใหม่หรือยัง <b>N</b> เรื่อง` + `ซ่อน ▴`/`ดู ▾`. TH_MON = `ม.ค.,ก.พ.,มี.ค.,เม.ย.,พ.ค.,มิ.ย.,ก.ค.,ส.ค.,ก.ย.,ต.ค.,พ.ย.,ธ.ค.` (`32:11`).
Row: `<code · ><displayName||(ไม่มีชื่อ)>` + small `<person||ไม่ระบุคน> · <last>` where last = `ตรวจล่าสุด <fmtShortDate> · <by>` or `ยังไม่เคยตรวจ`; `fmtShortDate` = `D <TH_MON> <Buddhist year 2 digits>` (`15:66-69`). Buttons: `🔗 เปิดลิงก์` (if link), `✓ ยังไม่มีซีใหม่`, `✎ มีซีใหม่` (title `เปิดหน้าแก้ไข เลือกวันลงใหม่` = opens the normal edit modal).
`✓ ยังไม่มีซีใหม่` (`endCheckNoNew`): `seasonCheckedAt=now ISO`; `seasonCheckedBy = myPerson` (deleted if none); activity `ตรวจเรื่องจบซี "<name||code>" — ยังไม่มีซีใหม่`; toast `"<name||code>" ตรวจแล้ว — จะขึ้นให้ตรวจอีกเดือนหน้า`; silent save; no undo. `มีซีใหม่` just edit (user picks days; seasonChecked fields stay).

---------------------------------------------------------------------------
## 8. Drop / undrop / pause

Drop (`29:31-55`): menu `⏏ ดรอปเรื่อง…` -> picker title `ดรอปเรื่อง`, msg `"<name||code>"` + (if backlog) `\nยังมีตอนค้าง N ตอน — จะอยู่ในงานปกติจนเคลียร์หมด แล้วย้ายเข้าดรอปเอง`. 4 buttons (label / hint): `จบซีซั่น` / `ซีซั่นนี้จบ รอซีซั่นหน้า`; `จบแล้ว` / `เรื่องจบสมบูรณ์ ไม่มีต่อแล้ว`; `LC (ถูกลิขสิทธิ์)` / `ถูกซื้อลิขสิทธิ์`; `งดไม่มีกำหนด` / `พักไว้ ยังไม่รู้ว่าจะกลับมาเมื่อไหร่`. Sets `item.dropped=<key>`; activity `ดรอปเรื่อง "<name>" (<label>)`; saved WITH `บันทึกแล้ว` toast plus: backlog>0 -> toast `ทำเครื่องหมาย <label> แล้ว — ยังมีตอนค้าง N ตอน จะอยู่ในงานปกติจนเคลียร์หมด แล้วย้ายเข้าดรอปเอง` else `ดรอปเรื่องแล้ว: <label>`. Not undoable.
Pending drop: while backlog non-empty the row shows amber badge `⏳ รอดรอป (<label>) · เคลียร์ตอนค้างก่อน ▾`; once effectively dropped badge is `<label> ▾` in reason colours; clicking the badge = change reason picker (title `เปลี่ยนเหตุผลดรอป`, msg `"<name||code>" ตอนนี้: <label>`, current marked ` (ปัจจุบัน)`; activity `เปลี่ยนเหตุผลดรอป "<name>" <old> → <new>`; toast `"<name||code>" → <new label>`).
Undrop: menu `↩ ยกเลิกการรอดรอป` (pending-drop) or row button `↩ เอากลับ` (dropped view): delete `dropped`; activity `เอาเรื่อง "<name>" กลับมางานปกติ`; then leaves dropped mode, `showOnlyPending=false`, `dayFilter = item.day if weekday else ทั้งหมด`, `lastAutoDay=null`, `personFilter=ทั้งหมด`; saved with toast; second toast (replaces) `"<name||code>" กลับมางานปกติแล้ว — อยู่ที่ <person||ไม่ระบุคน> · <day||ไม่ระบุวัน>`.
Effects of effective drop: hidden from normal page, stats, missed, season check, calendar, workload (workload uses raw `dropped` so pending-drop stories also vanish from cards); visible in dropped mode and in "ทุกเรื่อง" (badge). LC-check mode excludes raw-dropped.
Pause (`12`): `pauseUntil` ymd; `isPaused = pauseUntil && ymd(effDateOnly) < pauseUntil` (returns on that date, effective-day basis i.e. 20:00 of the day before... precisely, paused until effective date reaches pauseUntil). Effects: row faded (`item-paused`), badge ` ⏸ พัก · กลับ <thaiDateLabel>` (title `พักชั่วคราว — กลับมาลง <label>`), status control replaced by `⏸ พัก`, excluded from missed strip and from `weekEpCount` (ตอน/สัปดาห์ totals), calendar chip prefixed `⏸ ` with title ` · พักถึง <label>`. NOT excluded from: workload story count, backlog display/alerts, season check, filters. No auto-clear of the field. `thaiDateLabel('2026-09-12')` = `ส. 12 ก.ย.` (+ ` <BE 2 digits>` if year != current) (`32:12-20`), `TH_DOW=['อา.','จ.','อ.','พ.','พฤ.','ศ.','ส.']`.
Pause modal: title `⏸ พักชั่วคราว — <displayName||code>`; label `กลับมาลงวันที่`; `<input type=date min=tomorrow(effective) value=existing-if-future else today+7>`; quick buttons `+1 สัปดาห์`,`+2 สัปดาห์`,`+3 สัปดาห์`,`+4 สัปดาห์` (set +7/14/21/28 from effective today); helper `ระหว่างพักไม่ต้องกดสถานะ · ตอนค้างที่มีอยู่ยังเตือนตามปกติ · ถึงวันกลับเป็นปกติเอง`; buttons `ยกเลิก`/`พัก`. Validation toast `เลือกวันที่กลับมาลง (หลังวันนี้)` when empty or <= today. Save: activity `พัก "<name>" ถึง <label>`, undo `พัก "<name>"`, silent save. Unpause: delete `pauseUntil`, activity `ยกเลิกพัก "<name>" (กลับมาก่อนกำหนด)`, undo.

---------------------------------------------------------------------------
## 9. Copy / open buttons (`26:72`, `14:61-92`)

Next to title: `🔗` copy source link (title `คัดลอกลิงก์ต้นทาง`, aria same; disabled with title `ยังไม่มีลิงก์ต้นทาง` if no `link`), `📋` copy name (title `คัดลอกรหัส · ชื่อเรื่อง`). Name text = `[code, displayName(item)].filter(Boolean).join(' · ')` e.g. `7-18-44 · ชื่อเรื่อง` (displayName = name else origName). Toasts: `คัดลอกลิงก์แล้ว`; `คัดลอกชื่อแล้ว: <text>`; empty name `เรื่องนี้ยังไม่มีชื่อ`; empty link `เรื่องนี้ยังไม่มีลิงก์ต้นทาง`; clipboard failure `คัดลอกไม่ได้ (เบราว์เซอร์ไม่อนุญาต)` (no green mark then).
Green "copied" state: localStorage key `copied_today` (device-local) = `{ d: <currentWeekMondayStr()>, k: ["<storyId>:<field>:<rowDay>", ...] }` where field is `link` or `name`, rowDay = the day of the ROW clicked (multi-day stories have independent green state per day row; by-date row uses `ตามวันที่`). Read: only valid when `v.d === currentWeekMondayStr()` -> resets automatically at Monday 20:00. Button gets class `copied` (green) on render via `copyBtnCls` and immediately in DOM after click.
Open buttons: `🔗` anchor (target _blank) opens `link`; `📁` opens `gdrive`; muted "empty" class when missing and click prompts to enter (s2). Season-check strip also has `🔗 เปิดลิงก์`.

---------------------------------------------------------------------------
## 10. Daily download links (ลิงก์โหลดรายวัน) + archive (`28:49-223`, `14:1-59`)

Data: `day_links` = ordered array `[{id:'dl<...>', day:'จันทร์', url:'https://drive.google.com/...', label:'ตอนหลัก' ('' allowed)}]`; ONLY the 7 weekday names are used (not ตามวันที่ etc.). Order within a day = array order (`dayLinksOf(day)` = filter keeping order). No sort field. Shared by whole team (not per story, not per team).
`day_links_archive` = `[{id:'dla<...>', savedAt: ISO, by: myPerson||'ไม่ระบุ', links:[{day, url, label}]}]`, max 52 (older dropped, `slice(-52)`).
Bar (collapsed default, `dayLinksExpanded`): button `📥 ลิงก์โหลดรายวัน (N ลิงก์) ▾`. Expanded: heading `📥 ลิงก์โหลดรายวัน` + `ย่อ ▴`; 7 day boxes (pill, `N ลิงก์` or `— ยังไม่มีลิงก์ —`, button `＋ ลิงก์` title `เพิ่มลิงก์ของวันนี้`); each link: grip `⠿` (title `ลากเพื่อย้ายวัน / สลับลำดับ`), button-link `📥 <label || host>` (host via linkHostLabel; new tab), ✎ (title `แก้ลิงก์`), ✕ (title `ลบลิงก์นี้`). Bottom: `🧹 ล้าง+เก็บเข้าคลัง (N)` (if any) and `📚 คลังย้อนหลัง (M)` (if any archive).
Add: prompt `เพิ่มลิงก์โฟลเดอร์ดาวน์โหลดของวัน<day>` (placeholder `https://drive.google.com/...`); empty/cancel -> abort; then prompt `ตั้งชื่อลิงก์นี้ (ไม่บังคับ เช่น "ตอนหลัก", "ตอนพิเศษ")` (placeholder `เว้นว่างได้`; cancel aborts whole add); push to END of array; toast `เพิ่มลิงก์แล้ว`. No URL validation (safeUrl at render).
Edit (✎): prompt `แก้ลิงก์ (เว้นว่างเพื่อลบ)` prefilled; empty string = delete the link immediately (no confirm); else prompt `ชื่อลิงก์ (ไม่บังคับ)` prefilled; saves url+label (no toast).
Remove (✕): confirm title `ลบลิงก์`, msg `ลบลิงก์นี้?`.
Drag & drop (`14:4-59`): HTML5 DnD on `.daylink-item[data-link]` (draggable) onto any `.daylink-day[data-day]` box. Drop on another link = insert BEFORE it; drop on box background = append after the last link of that day (or end of array if none). Changes `day` (and thus order). No-op if resulting array identical. Activity on cross-day move: `ย้ายลิงก์โหลด "<label||host>" จาก<oldDay> → <newDay>`. Save silently.
Clear+archive (`28:100-118`): confirm title `ล้าง + เก็บเข้าคลัง`, msg `เก็บลิงก์ชุดนี้ (N ลิงก์) เข้าคลังย้อนหลัง แล้วล้างเพื่อตั้งชุดใหม่?`. Push snapshot `{id,savedAt:now ISO,by,links:[{day,url,label||''}]}` into archive FIRST (cap 52), save, then `dayLinks=[]`, activity `เก็บลิงก์โหลดรายวันเข้าคลัง แล้วล้างชุดปัจจุบัน`, toast `เก็บเข้าคลังแล้ว ล้างลิงก์เรียบร้อย`. MANUAL only - no automatic weekly archive.
Archive modal (`body.html:102-115`, `28:134-192`): title `📚 คลังลิงก์โหลดย้อนหลัง`; intro `ลิงก์โหลดรายวันของสัปดาห์ก่อนๆ ที่เก็บไว้ตอนกดล้าง เปิดดู/เข้าลิงก์ย้อนหลังได้ (แชร์ทั้งทีม) · กดที่หัวแต่ละชุดเพื่อ...` (truncated in my read); search placeholder `ค้นหา (วันที่/ลิงก์/ชื่อคน)...` (matches formatted date, `by`, any link url/label); month select `ทุกเดือน` + months present as `<ก.ย.> <Gregorian year>`; list newest-first; each block header (collapsed default) `▸/▾ <D/M/YYYY HH:MM Gregorian 24h> <by> · N ลิงก์` + ✕ (title `ลบชุดนี้จากคลัง`; confirm title `ลบจากคลัง` msg `ลบลิงก์ชุดนี้ออกจากคลัง?`); expanded lists links grouped by weekday Mon..Sun (pill shown on first of group) as `📥 <label||url>` anchors. Empty states `ยังไม่มีลิงก์ในคลัง` / `ไม่พบชุดที่ตรงกับตัวกรอง`. Close button `ปิด`.

---------------------------------------------------------------------------
## 11. Calendar (ตารางปฏิทิน) `37`

Layout: toolbar text `ลากเรื่องไปวางช่องอื่น หรือคลิกเรื่องแล้วคลิกช่องที่จะย้ายไป (Esc ยกเลิก) · ดับเบิลคลิกเพื่อแก้ไข · มือถือแตะค้างแล้วลาก (ไม่รวมเรื่องที่ดรอป)` + button `📷 บันทึกเป็นรูป` (html2canvas CDN lazy; download `ตารางปฏิทิน-คัดเรื่อง.png`; toasts `กำลังสร้างรูป...`, `บันทึกรูปแล้ว`, `สร้างรูปไม่สำเร็จ`, `โหลดตัวสร้างรูปไม่สำเร็จ (ต้องต่อเน็ต)`; export strips the unassigned card and the `(ค้าง ..)` badges); legend chips `เรื่อง ×3/สัปดาห์ ลงหลายวันต่อสัปดาห์` and `เรื่อง 📅 8·18·28 ลงตามวันที่ของเดือน`; optional tray; grid of cards, one card per person in `PEOPLE` (+ extra `❔ ยังไม่ระบุคนทำ` card only if there are unassigned stories whose code starts `0-`). Each card = table with 10 rows (`CAL_DAYS` = same 10 names; labels `วันจันทร์`..`วันอาทิตย์`, `ตามวันที่`, `ไม่ระบุวัน`, `จบแล้ว`); header `<person> (N เรื่อง · W ตอน/สัปดาห์)` (N=all non-effdropped stories of that person in ANY view-team… note: uses `recurring.filter(person===p)` without inView). Empty cell shows `-`. Source set = `recurring` minus effectively dropped; cell content = stories whose `itemDays` includes that day (multi-day stories appear in each day's cell).
Chip: `[⏸ ]<code>-<displayName>` (code + `-` if present), tags `×N/สัปดาห์` for multi-day, `📅 8·18·28` for by-date, `(ค้าง N[ · <person n>])` badge; title `ลากหรือคลิกเพื่อย้ายวัน/ย้ายคน[ (ย้ายเฉพาะวันนี้)] · ดับเบิลคลิกเพื่อแก้ไข[ · พักถึง <label>]`. Dbl-click = open edit modal.
Interaction (`bindCalendarDrag`, Pointer Events): mouse: pointerdown, drag starts after >5 px move; click without drag = select chip (toggle; highlighted `cal-chip-selected`, grid in `cal-selecting`), then click any cell `.cal-items[data-person]` to move (`calSel {id, from, newId}`); Esc clears selection. Touch: long-press 300 ms (`HOLD_MS`) starts drag with 20 ms vibrate; moving >10 px before 300 ms cancels (scroll). Ghost clone follows pointer; target cell highlighted `cal-drop-ok`; auto-scroll page when pointer within 70 px of viewport top/bottom; `touchmove` prevented while dragging. `calJustDragged` swallows the click after a drag.
Drop target: any cell with `data-person` (so the unassigned card, which has no data-person, is not a drop target).
`moveCalendarItem(id, person, day, fromDay)` (`37:98-146`) rules:
1. `fromDay` = dragged cell's day if it is in story's days else first day.
2. Dropping onto `ตามวันที่` from another day when the story has no `monthDates` -> toast `ตั้งวันที่ของเดือนก่อน — ดับเบิลคลิกเรื่องเพื่อแก้ไข`, no change.
3. Same person and same day -> no-op.
4. Different day but target day already in story's days: same person -> toast `"<name||code>" ลง<วันXXX>อยู่แล้ว` and abort; different person -> keep day as `fromDay` (only person changes).
5. Multi-day story dropped on an exclusive day (ตามวันที่/ไม่ระบุวัน/จบแล้ว): confirm title `เปลี่ยนเป็น <day>`, msg `เปลี่ยนทั้งเรื่อง "<name||code>" เป็น "<day>"?\n(เอาทุกวันออก: <days joined ", ">)`; yes -> `days=[day]` (collapse), no -> abort.
6. Person change -> `resolveBacklogOnReassign` (s5); cancel aborts.
7. Apply: `item.person=person`; `setTeam(item, teamOfPerson(person))` if person has a team (cross-team drop moves the story to that team). Day change (non-collapse): move the dragged day's STATUS with it: `statusByDay[day]=statusByDay[fromDay]` (multi-day only), `days = days.map(d=> d===fromDay ? day : d)`, `normalizeDays`. Collapse: `days=[day]`, `normalizeDays`. So drag changes person and/or ONE of the story's days (never adds a day). Single-day story's `status` is kept as-is.
8. Activity `ย้าย "<name>" <oldPerson/ไม่ระบุ> / <oldDay(s)> → <person> / <day>[ (<foreignBacklogLabel> เคลียร์ต่อ)]`; undo `ย้าย "<name>" → <person> · <วันXXX>`; toast `ย้าย "<name>" → <person> · <วันXXX>`; silent save.
Tray (`37:25-42`) - PHASE 3 interop: shows (a) new stories not yet promoted/in-recurring/code-0- with code `digits-digits…` (`newStories` = phase 3; drop onto cell -> `placeNewStory` -> opens recurring modal pre-filled, title `ย้ายเข้างานประจำ — <person> · <วันXXX>`; day `จบแล้ว` blocked with toast `วางในช่อง "จบแล้ว" ไม่ได้ — เลือกวันที่ลง`), and (b) recurring stories with NO owner (`!PEOPLE.includes(person)`, inView, not eff-dropped, code not `0-`) as `❔ <code-><name>` chips draggable like normal stories (phase 2). Head text `🆕 เรื่องเปิดใหม่` + (` · ❔ ยังไม่ระบุคนทำ` if any unowned) + `ลากไปวางช่องคน × วัน เพื่อย้ายเข้างานประจำ · ดับเบิลคลิกเพื่อแก้`. For phase 2 build only the unowned-recurring chips; stub new-story chips.

---------------------------------------------------------------------------
## 12. "ทุกเรื่อง" page (`33`) + LC check (`05`)

Columns: `รหัส` | `ชื่อเรื่อง` | `ตอนล่าสุด` | `ลิงก์ต้นทาง` (+ `เช็ค LC` in LC mode). Shows ALL recurring (incl. dropped, all teams - no inView). Sorted by code `localeCompare('th',{numeric:true})` then displayName. Header: search `ค้นหารหัสหรือชื่อเรื่อง...` (code/name/origName; own var `allSearch`), count `<shown> / <total> เรื่อง` + ` · ดรอป N` (raw dropped), button `🔎 เช็ค LC` (`🔎 เช็ค LC ✕` when on; title `ไล่เช็คว่าเรื่องไหนมีลิขสิทธิ์ (LC) แล้ว`). Dropped rows class `all-dropped` + badge with reason label/colour. Link cell: source badge + `<host> ↗` (title=full link) or `—`; code cell `—` when empty.
Inline edit - Thai (translated) name (`33:5-22`): if `name` set: clickable text (title `กดเพื่อแก้ชื่อแปล`); else shows origName (or `—`) + button `+ ชื่อแปล`. Prompt `ชื่อแปลของ "<displayName||code>" (เว้นว่าง = ล้าง)` placeholder `ชื่อเรื่องภาษาไทย`, prefilled. Rules: cancel/unchanged -> nothing; blank and no origName -> toast `เรื่องนี้ไม่มีชื่อต้นฉบับ — ล้างชื่อแปลไม่ได้`; else set (`''` allowed when clearing); activity `ชื่อแปล "<old||origName||code>" → <new|ล้าง>`; silent save.
Original name (`33:24-42`): if no origName: button `+ ชื่อต้นฉบับ`; if origName but no name: button `✎ ต้นฉบับ`; else small line `<origName> ✎` (title `กดเพื่อแก้ชื่อต้นฉบับ`). Prompt `ชื่อต้นฉบับของ "<displayName||code>" (เว้นว่าง = ล้าง)` placeholder `เกาหลี / ญี่ปุ่น / อังกฤษ`; blank and no `name` -> toast `เรื่องนี้ไม่มีชื่อแปล — ล้างชื่อต้นฉบับไม่ได้`; blank clears by DELETING the `origName` key; activity `ชื่อต้นฉบับ "<name||code>" → <new|ล้าง>`.
`ตอนล่าสุด` cell = same last-ep badge/edit as s5.
Empty: `ยังไม่มีเรื่อง` / `ไม่พบเรื่องที่ตรงกับคำค้น` / (LC mode, no search) `ไม่มีเรื่องที่ถึงรอบเช็ค 🎉`.

LC check mode (`05`): `lcCheck={at:ISO, by:name[, found:true]}`; `LC_RECHECK_DAYS=30`; `lcDaysAgo` = `max(0, floor((now - at)/86400000))` or null if never/invalid (plain 24h, not 20:00-shifted); `lcIsDue` = never OR days>=30. Filter chips (default `due`; counts computed over `!r.dropped` stories): `ถึงรอบเช็ค (N)` (due incl. never), `ยังไม่เคยเช็ค (N)`, `ทั้งหมด (N)`; progress text `เช็คแล้ว <active-due> / <active> เรื่อง · เช็คซ้ำทุก 30 วัน · ไม่รวมเรื่องที่ดรอป`. In LC mode list excludes raw-dropped stories, applies filter, and sorts by `lcSortKey` DESC (never-checked first via Infinity, then longest-ago first) then code/name.
Cell: badge `ยังไม่เคยเช็ค` / `เช็ค วันนี้|N วันก่อน[ · <by>]` / (>=30d) `... · ถึงรอบ`. Buttons: `🔍 Google` (has origName; title `ค้น Google: <origName>`) or `🔍 Google (ชื่อแปล)` (weak style; title `ยังไม่มีชื่อต้นฉบับ — ค้นด้วยชื่อแปลแทน (แม่นน้อยกว่า)`); `✓ ยังไม่มี LC`; `⚠ มี LC`. Google URL: `https://www.google.com/search?q=` + `encodeURIComponent('"' + searchName.replace(/"/g,'') + '"')` where searchName = `origName.trim() || name.trim() || code` (exact-phrase search), new tab.
`✓ ยังไม่มี LC` -> `lcCheck={at:now,by:currentUserName()}` (found flag removed since new object), activity `เช็ค LC "<displayName||code>" — ยังไม่มี`, undo `เช็ค LC "<name>"`, silent save.
`⚠ มี LC` -> confirm title `ดรอป (LC)`, msg `"<displayName||code>" มี LC แล้ว — ดรอปเรื่องนี้ด้วยเหตุผล "LC (ถูกลิขสิทธิ์)"?` + (backlog>0 ? `\n(ยังค้าง N ตอน จะอยู่ในงานปกติจนเคลียร์หมด)`) ; yes -> `lcCheck={at,by,found:true}`, `dropped='lc'`, undo `ดรอป (LC) "<name>"`, activity `เช็ค LC "<name>" — มี LC แล้ว → ดรอป (LC (ถูกลิขสิทธิ์))`, toast `ดรอปแล้ว: LC (ถูกลิขสิทธิ์)`.
`allLcMode` / `allLcFilter` are session vars (not persisted).

---------------------------------------------------------------------------
## 13. Calls from phase-2 code into later phases (stub list)

- `recordCoinUse(item, addedEps)` (`38:33`): called from `addEpisodes` (`30:60`) and `missedToBacklog` (`06:87`). If story platform (from `link` host in `ridibooks.com|lezhin.com|toptoon.com|mrblue.com`) and per-ep coins>0, pushes to `coin_usage` `{id:uid('cu'), at, date:todayDateStr(), team:teamOf(item), platform, coins: per*eps, eps:[strings], code, storyId, by}`; NO prompt. `coinsPerEp(item)` = item.coinsPerEp>0 else platform default (ridi 300, lezhin 3, toptoon 3, mrblue 300). Stub = no-op.
- `recalcCoinUse(item)` (`38:43`) after editing coinsPerEp in the edit modal (`30:166,170`): if per-ep changed and previous usage rows exist -> confirm title `คิดใหม่`, msg `คิดเหรียญของตอนที่ใส่ไปแล้วใหม่ด้วยไหม?\n"<name>" N รายการ (M ตอน): <before> → <after> เหรียญ\nไม่คิดใหม่ = รายการเดิมคงเดิม ค่าใหม่ใช้กับตอนที่ใส่ต่อจากนี้`. Modal field `เหรียญต่อตอน (ไม่ใส่ = ตามเว็บ: Ridi 300 · Toptoon 3 · Mr.Blue 300 · Lezhin 3)` placeholder `Lezhin ใส่ 1–4 ตามเรื่อง`. Phase 2 can store `coinsPerEp` but stub the recompute.
- Promote from new story (`30:178-194`, `31:138-160`): `promoteFromNewId` branch in save (moves new story to trash or marks `promotedId`), calendar tray/`placeNewStory`, `schedulePersonFor` default owner. Stub (phase 3).
- `confirmCodeUnique` for lists newstories/schedule (`10:5-8`) - only the recurring list is phase 2.
- Stats chips for expenses/new stories/schedule (`25:31-40`) - stub.
- Trash (`21`) / activity log page / team editor / realtime merge / backup status (`19`,`20`,`22`,`23`,`24`) - infrastructure, not phase-2 behaviours (activity strings above are what gets logged).

---------------------------------------------------------------------------
## 14. Quirks / ambiguities to decide consciously in the port

1. `effectiveNow` semantics: day D = D 20:00 -> D+1 19:59 (so at Sunday 21:00 the app already says "อาทิตย์" and Monday 10:00 still "อาทิตย์"). Easy to invert by mistake.
2. `dayFilter` applies in dropped-view too (`25:106`), so with auto-today on, "ดูเรื่องดรอป/จบ" only shows dropped stories scheduled for today (acknowledged bug source in `29:80`). Port may choose to ignore day filter in dropped mode.
3. `pendingSinceDate`/`isOverdue`/`weeksOverdueCount`/`OVERDUE_COLORS` are dead (no UI). Keep field optional or drop.
4. `person.stories` workload uses raw `dropped` (hides pending-drop), while lists use effective-dropped. Calendar header counts ignore view team.
5. By-date stories are excluded from weekly reset, and `item.status` mirrors the last set status but `dayStatus` ignores it (uses `dateStatus[currentOccurrence]`).
6. `weekEpCount` counts a by-date story as 1/week regardless of how many monthDates.
7. `resetNonPendingToPending` wipes the whole `statusByDay` of multi-day stories if ANY day is non-pending (pending ones stay pending anyway).
8. Edit modal save with `person` unchanged but team changed: `readTeamField` may move team; calendar drop to a person with a team always sets that team.
9. Clipboard-copy green state and `me`/`auto_today`/`view_team` are device-local (localStorage-like), everything else shared.
10. Season-check/LC "month/day" math uses plain local calendar (no 20:00 shift); missed/pause/by-date/weekly use the 20:00 shift.
11. Seed file `seed-backup.json` in old repo is an early snapshot (only `id, code, name, day, person, link, gdrive, chapter, status, pendingEpisodes, pendingSinceDate, dropped` keys; statuses seen: pending/done/skipped; dropped seen: ended; pendingEpisodes numbers) - confirms plain-number episodes and Thai day strings; newer fields (days/statusByDay/monthDates/dateStatus/lcCheck/lastEp/origName/pendingOwners/pauseUntil/team/coinsPerEp/seasonChecked*) exist only in the live blob (not inspected, privacy).
