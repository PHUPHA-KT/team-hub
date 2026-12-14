# Phase 4 legacy behavior reference (old app: ค่าใช้จ่าย / เหรียญ / รายได้)

Source: `C:/Users/tanap/Desktop/เว็บทีมรอง/index.html` (single built file; cites are `index.html:<line>`; the same code lives in `src/js/app/31-new-stories-expenses.js`, `38-coins.js`, `39-income.js`, `40-xlsx.js`). Companion to `phase2-legacy-behaviors.md` and `phase3-legacy-behaviors.md` (team helpers, trash, undo, activity log are defined there). All example values are fabricated; no real names, codes, amounts or URLs are copied.

Scope of this doc: three tabs/features, `ค่าใช้จ่าย` (expenses + coin summary block), `เหรียญ` (coins; NOT a separate tab, it is a block at the top of the expenses tab) and `รายได้` (income). The `บัญชีทีม` tab (ledger, `index.html:6201+`) is a fourth money feature that exists in the old app but is out of scope here; see §9.

Tab order in the bar (`index.html:638-647`): `งานประจำ`, `ตารางปฏิทิน`, `เรื่องเปิดใหม่`, `ค่าใช้จ่าย` (`data-tab="expenses"`), `กำหนดการเปิดเรื่อง`, `รายได้` (`data-tab="income"`), `บัญชีทีม`, `ทุกเรื่อง`.

Conventions used by the money code:
- Month key = `'YYYY-MM'` string; day = `'YYYY-MM-DD'` in the BROWSER-LOCAL timezone (`todayDateStr()`, `index.html:1263`). No 20:00 rollover is used for money (that rollover belongs to recurring work).
- `fmtBaht(n)` = `Number(n||0).toLocaleString('th-TH')` (thousands comma, up to 3 decimals, no forced decimals). `fmtCoin` is the same function body (`index.html:4871`, `5781`).
- `money(n)` (`index.html:5917`) = round to integer first: `v = Math.round(n||0)`; text = `(v<0 ? '−฿' : '฿') + fmtBaht(|v|)` (note the minus is U+2212, not ASCII).
- `monthThaiLabel('2026-03')` = `มี.ค. 69` (Thai short month + BE year last 2 digits); `'ไม่ระบุ'` -> `ไม่ระบุเดือน` (`index.html:4875`). Months: `ม.ค. ก.พ. มี.ค. เม.ย. พ.ค. มิ.ย. ก.ค. ส.ค. ก.ย. ต.ค. พ.ย. ธ.ค.`.
- `uid(prefix)` = `prefix + Date.now().toString(36) + 4 random base36 chars` (`index.html:2862`). Prefixes: expense `e`, coin usage `cu`, income `in`.
- `uiConfirm(message, title)` shows a modal; the SECOND argument is the modal TITLE; buttons are always `ยกเลิก` / `ตกลง`. Toasts last 1800 ms (`index.html:2897`). `persistExpenses(toast=true)` = `persistData(toast)`; when toast is true the toast is `บันทึกแล้ว` (`index.html:3337`).

---------------------------------------------------------------------------
## 1. Data model (inside the one `appdata` JSON blob)

All money data lives in the shared blob under keys listed in `DATA_KEYS` (`index.html:3149`): `expenses`, `coin_usage`, `income` (and `ledger`, §9). Loaded at `index.html:2980-2996` (`expenses` falls back to empty seed `SEED_EXPENSES = []`; `coin_usage`/`income` fall back to `[]`). Included in JSON backup export/restore (`index.html:3660-3668`, `3723-3732`; on restore `expenses` is always replaced, `coin_usage`/`income`/`ledger` are replaced only if the file has an array for them). Saves merge per item by `id` (3-way `mergeById`, `index.html:3112`): concurrent edits of different fields of the same row both survive; delete vs. edit keeps the edit.

### 1.1 `expenses[]` item (create `index.html:5047`, edit `5044`)
```json
{
  "id": "e<base36>",          // uid('e')
  "platform": "Ridi",         // trimmed free text, REQUIRED. Display + grouping key (case-sensitive as typed)
  "amount": 3525,             // number, > 0 (parseFloat of the input, decimals allowed), REQUIRED. Baht actually charged
  "date": "2026-03-14",       // 'YYYY-MM-DD' or '' (never absent after save; '' = no month). Default for new = today
  "note": "",                 // trimmed string, '' ok (always present after save)
  "coins": 100000,            // number > 0, OPTIONAL: key is deleted when empty/<=0. Coins obtained for this top-up
  "reimbursed": true          // boolean, OPTIONAL: absent until first tick. Month "untick" writes false (key stays)
}
```
- No `team` field. Expenses are NOT team-scoped (see §1.5).
- `coins` is what turns a plain expense into a coin top-up (feeds §3 average price).
- Edit = `Object.assign(item, data)` so `id` and `reimbursed` are kept; `coins` removed if the new value is empty.

### 1.2 `coin_usage[]` item (auto: `index.html:5751`; manual: `5862`)
```json
{
  "id": "cu<base36>",
  "at": "2026-03-14T03:21:00.000Z",   // ISO UTC, creation time. Used only for log sort
  "date": "2026-03-14",               // local day of creation, 'YYYY-MM-DD'. THIS decides which month the usage belongs to
  "team": 2,                          // int. Auto rows: teamOf(story) at entry time (absent team = 1). Manual rows: picked in the modal
  "platform": "ridi",                 // one of the 4 keys: ridi | lezhin | toptoon | mrblue
  "coins": 900,                       // number. Auto = coinsPerEp * eps.length. Manual = typed value, NEGATIVE = refund/return
  "eps": ["24","25"],                 // string[]; auto rows: each episode via String(e) (numbers become "24", "9.5"); manual rows: []
  "code": "18-27",                    // story code snapshot (auto) or '' (manual)
  "storyId": "r...",                  // recurring story id (auto rows only; the key is ABSENT on manual rows)
  "note": "",                         // manual rows only (key absent on auto rows)
  "by": "name"                        // myPerson || currentUserName() || ''
}
```
- A row is "auto" iff `eps.length > 0` (this is how the recalculation in §3.6 tells them apart from manual rows).
- Rows are never edited by the UI except §3.6 recalculation; the only user edit is delete (§3.5).

### 1.3 `income[]` item (`index.html:5885-5887`, create `5995`)
```json
{
  "id": "in<base36>",
  "month": "2026-03",         // 'YYYY-MM' the amount belongs to
  "storyId": "r...",          // recurring story id (income exists ONLY for recurring stories, never for new_stories)
  "code": "18-27",            // story code SNAPSHOT at first entry (not refreshed on later updates)
  "team": 2,                  // teamOf(story) at FIRST entry; NOT updated when later edited / imported
  "amount": 12345,            // number, never 0 and never empty (0/empty deletes the row)
  "at": "ISO",                // last write time
  "by": "name"                // myPerson || currentUserName() || ''
}
```
- Invariant (not enforced by the schema): at most one row per `(storyId, month)` (`incomeEntry`, `index.html:5896`, `find` returns the first).
- Negative amounts are accepted (not rejected anywhere).
- `team` is stored on purpose: comment at `index.html:5886` "story moved teams later, old month income stays with the old team".

### 1.4 Per-platform coin settings
Not stored in the blob and not editable. They are the code constant `COIN_PLATFORMS` (see §2.3 and §5). The ONLY per-story coin setting stored in data is `recurring_stories[].coinsPerEp` (number > 0, optional, key deleted when empty; `index.html:4587-4596`). Details in §3.3.

### 1.5 Team scoping
- Stories (`recurring`, `new_stories`) carry `team` (absent = 1, `teamOf`/`setTeam`, `index.html:2565`). Teams = `teams[] = [{id, name, members[], ...}]` in the blob.
- `viewTeam` (machine-local, key `view_team`, `0` = all teams, `index.html:2843`, `2601`) is the global team switcher bar.
- Money scoping per feature:
  - Expenses: NOT scoped. Everyone sees every expense regardless of `viewTeam`. Dashboard cards, chart, list ignore the team switcher.
  - Coin block (inside expenses tab): per-team cards are shown for ALL teams at once (not filtered by `viewTeam`); the platform table is global.
  - Coin usage is team-tagged at write time (`team`), and the average price per coin is GLOBAL per platform (shared central account).
  - Income: story rows are filtered by `viewTeam` (`teamOk`), team summary cards show every team.
- No per-team expense, no per-team coin purchase, no per-team rate. Only usage and income are team-tagged.

---------------------------------------------------------------------------
## 2. Expenses page (`ค่าใช้จ่าย`, `renderExpenses` `index.html:4882-4998`)

### 2.1 Layout (top to bottom, one scroll column)
1. Dashboard cards (`exp-dash`, 4 cards; computed over ALL expenses, not the month filter):
   - `รวมที่สำรองจ่าย` = `฿{grandTotal}`.
   - `⏳ ค้างเบิก (บริษัทยังไม่คืน)` = `฿{grandTotal − reimbursedTotal}`; value colour amber `#b9791b` if > 0 else green `#1a9c6b`; card gets class `outstanding` if > 0; sub-line `ค้าง {N} เดือน` if > 0 else `เคลียร์ครบแล้ว 🎉`. N = number of month keys (INCLUDING `ไม่ระบุ`) that are not cleared.
   - `✅ เบิกคืนแล้ว` = `฿{reimbursedTotal}` (green).
   - `เฉลี่ย/เดือน` = `฿{round(sum of totals of real months / count of real months)}`; 0 when no dated expenses. `ไม่ระบุ` is excluded from both sum and count.
2. Coin block (§3) for month = today's month if filter is `all`, else the filter month.
3. Monthly bar chart (§2.6), only when at least one dated month exists.
4. Toolbar: primary `+ เพิ่มค่าใช้จ่าย`; `<select>` month filter; if a month is selected a ghost button `✕ ดูทุกเดือน`.
5. If a single month is selected: month banner (§2.5).
6. Chip row (for the current view = month filter): one plain chip per platform `<b>{sum}</b> {platform}` (platform names sorted with default JS `.sort()`), then a blue total chip `<b>{viewTotal}</b> รวมทั้งหมด` (filter all) or `รวมเดือนนี้` (a month selected, literally "this month" even for past months), then if `viewTotal > viewReimb` an amber chip `<b>{viewTotal−viewReimb}</b> ค้างเบิก`.
7. Table (or empty state).

Month filter `<select>` options: `ทุกเดือน`, then each real month NEWEST FIRST as `{✅|⏳} {monthLabel} · ฿{monthTotal}` (✅ when cleared), then `{✅|⏳} ไม่ระบุเดือน · ฿{total}` if any undated expenses exist. State `expenseMonthFilter` (`'all'` | `'YYYY-MM'` | `'ไม่ระบุ'`) is in-memory only (resets to `all` on reload; default `all`).

Table columns: `เบิกคืน` (checkbox, centred) | `วันที่` | `แพลตฟอร์ม` (bold) | `จำนวนเงิน` (right-aligned, `fmtBaht`) | `หมายเหตุ` | actions (`✎` tooltip `แก้ไข`, `✕` no tooltip). Empty `date`/`note` show `—`. A reimbursed row is rendered with `opacity:.65`. Checkbox tooltip `บริษัทเคลียร์คืนแล้ว`.
Empty states: list empty because filter -> `ไม่มีรายการในเดือนที่เลือก`; no expenses at all -> `ยังไม่มีรายการค่าใช้จ่าย — กดปุ่ม "+ เพิ่มค่าใช้จ่าย"`.

Top stats chip row (all tabs, `renderStats`, `index.html:3794`) computes `totalSpent` of all expenses but the value is not shown in the visible chip list (unused; do not reproduce).

### 2.2 Add / edit form (modal `modalExpense`, `index.html:701-721`)
Title `เพิ่มค่าใช้จ่าย` (new) / `แก้ไขค่าใช้จ่าย` (edit). Fields in order:
| Label | Control | Notes |
|---|---|---|
| `แพลตฟอร์ม` | text with `<datalist>` | placeholder `เช่น toptoon, Ridi, lezhin, Mrblue`; datalist options exactly `toptoon`, `Ridi`, `lezhin`, `Mrblue`. Free text allowed. On every input the pack buttons re-render (§2.3) |
| (pack buttons, no label) | `#xPacks` | §2.3 |
| `จำนวนเหรียญที่ได้ (ใส่เพื่อคิดค่าใช้จ่ายแยกทีม)` | number | placeholder `เช่น 50000`; optional |
| `จำนวนเงิน (บาท — ยอดที่ตัดจริง)` | number | placeholder `0`; required |
| `วันที่ (ไม่บังคับ)` | `<input type=date>` + ghost button `วันนี้` (sets today) | default today on NEW; on edit the stored value (may be blank) |
| `หมายเหตุ (ไม่บังคับ)` | text | placeholder `เช่น เติมพ้อยท์` |
Buttons: `ยกเลิก`, primary `บันทึก`. Edit pre-fills from the row; `coins` pre-fills only if truthy.

### 2.3 Coin-pack presets (generic pricing constants, in code, same table as `COIN_PLATFORMS`, `index.html:5720-5729`)
These are public platform price points hard-coded in the source, not user data and not configurable in the UI. Each platform: `{label, host, perEp, unit, packs:[[coins, price]]}`.

| key | label | host (for story->platform match) | perEp | unit | packs `[coins, price]` |
|---|---|---|---|---|---|
| `ridi` | `Ridi` | `ridibooks.com` | 300 | `캐시` | `[5000,175] [10000,350] [20000,700] [30000,1050] [50000,1750] [100000,3525] [200000,7075]`. Price is a NUMBER = baht |
| `lezhin` | `Lezhin` | `lezhin.com` | 3 | `코인` | `[25,'5,000₩'] [60,'10,000₩'] [140,'20,000₩'] [350,'50,000₩'] [650,'90,000₩']` |
| `toptoon` | `Toptoon` | `toptoon.com` | 3 | `코인` | `[50,'11,000₩'] [122,'22,000₩'] [203,'33,000₩'] [383,'55,000₩'] [795,'99,000₩'] [1590,'198,000₩']` |
| `mrblue` | `Mr.Blue` | `mrblue.com` | 300 | `캐시` | `[3000,'3,000₩'] [5000,'5,000₩'] [10000,'10,000₩'] [30000,'30,000₩'] [50000,'50,000₩'] [100000,'100,000₩'] [150000,'150,000₩'] [200000,'200,000₩'] [300000,'300,000₩']` |

Pack buttons (`renderCoinPacks`, `index.html:5871`): shown only when the typed platform resolves to a key via `coinPlatformKey` (§3.1). One button per pack, text `{fmtCoin(coins)} {unit}` plus small line: for Ridi `฿{fmtBaht(price)}`, for the others the literal won string (`'5,000₩'`). Click (`pickCoinPack`): sets the coins field to the pack's coins; if the price is a number (Ridi only) it ALSO fills the amount field with that baht price, else it focuses the amount field (user types the real baht charged; won prices are informational only). Clicking overwrites whatever was in the coins (and for Ridi the amount) field. The packs are presets only: coins and amount remain freely editable, and are stored as normal data on the expense.
So: pack lists/prices/units/perEp/host are CODE constants; the actual `coins` and `amount` of each top-up are DATA on the expense row.

### 2.4 Add / edit / delete
`saveExpense` (`index.html:5029`):
1. `platform` empty -> toast `กรุณาใส่ชื่อแพลตฟอร์ม`, stop.
2. `amount` NaN, 0 or negative -> toast `กรุณาใส่จำนวนเงินที่ถูกต้อง`, stop.
3. Edit: if the row no longer exists -> toast `รายการนี้ถูกลบไปแล้ว`, close modal. Else `Object.assign`, drop `coins` key if empty. NO activity-log entry on edit and no undo.
4. New: push with `uid('e')`; delete `coins` key if empty; activity log `เพิ่มค่าใช้จ่าย {platform} {fmtBaht(amount)} บาท`.
5. Close modal, re-render, `renderStats()`, save WITH toast `บันทึกแล้ว`.
Delete (`index.html:5056`): confirm text `ลบรายการนี้? (ย้ายไปถังขยะ กู้คืนได้)`, title `ลบค่าใช้จ่าย`. Yes -> `moveToTrash('expenses', item)` (full item incl. `reimbursed`, label `{platform} · {fmtBaht(amount)} บาท`), activity `ลบค่าใช้จ่าย {platform} {fmtBaht(amount)} บาท`, remove, re-render, save with `บันทึกแล้ว` toast. Trash: collection label `ค่าใช้จ่าย`; restore re-adds the item (new id only if the id collides), log `กู้คืนจากถังขยะ: {label}`, toast `กู้คืนแล้ว: {label}` (`index.html:3384`). Trash keeps max 200 items / 30 days (`index.html:3358`). NOTE: `coin_usage` and `income` rows are NOT trashed when deleted (§3.5).
Editing or deleting a top-up expense changes the retrospective average price (§3.2) immediately for ALL historic coin costs.

### 2.5 Reimbursed tick (เบิกคืน / คืนเงิน)
- Meaning: the company has paid the person back for an expense they fronted (`รวมที่สำรองจ่าย` = "total fronted").
- Per row: checkbox calls `toggleReimbursed(id)` -> `e.reimbursed = !e.reimbursed`, re-render, save SILENTLY (no toast, no activity log, no undo) (`index.html:5001`).
- Per month: only visible when a single month is selected. Banner (`exp-month-banner`, class `cleared` or `outstanding`): `<b>{monthLabel}</b> — ` + (`✅ บริษัทเคลียร์คืนครบแล้ว` | `⏳ ค้างเบิก ฿{monthTotal−monthReimbursed} (จาก ฿{monthTotal})`) and a button: cleared -> ghost `↩ ยกเลิกเคลียร์ทั้งเดือน`; else primary `✅ ติ๊กเคลียร์ทั้งเดือน`. Click -> `setMonthReimbursed(month, val)` sets `reimbursed = val` on EVERY expense of that month key (works for `ไม่ระบุ` too), re-render, save with `บันทึกแล้ว` toast, THEN toast `ติ๊กเคลียร์ทั้งเดือนแล้ว` / `ยกเลิกเคลียร์ทั้งเดือนแล้ว` (the second toast overrides the first). No activity log.
- Month "cleared" = `monthTotal > 0 && monthReimbursedSum >= monthTotal` (so all rows ticked). A month whose rows are all zero amounts is never cleared (cannot occur since amount > 0).
- Totals use sums of `amount` of ticked rows; there is no partial amount per row.

### 2.6 Monthly grouping, totals and chart
Grouping key: `expenseMonthKey(e) = e.date ? e.date.slice(0,7) : 'ไม่ระบุ'`.
Aggregates (all expenses): `byMonth[k]`, `byMonthReimb[k]`, `byPlatform` (computed, only used in the view chips for the filtered list), `grandTotal`, `reimbursedTotal`.
Chart (`index.html:4925-4938`), a pure-HTML/CSS bar chart (no chart library), one series only:
- X = months with a real date, sorted ASC by key, LAST 12 only (`monthKeys.slice(-12)`); `ไม่ระบุ` never plotted.
- Y = total baht (`byMonth`, sum of `amount` of all platforms, ignoring team and filter).
- Bar height % = `round(monthTotal / maxM * 100)` with min `3%` (height rule `max(h,3)`), where `maxM` = max over ALL dated months, not just the 12 shown (so a very old high month squashes the visible ones).
- Colour by state: green (`exp-bar-cleared`) = cleared, amber/orange (`exp-bar-outstanding`) = not cleared; the selected month's bar gets `exp-bar-active`.
- Over the bar: label = `(total/1000).toFixed(1) + 'k'` if total >= 1000 else the raw number (e.g. `1.5k`, `900`). Under the bar: `{✅|⏳} {monthLabel}`. Tooltip: `{monthLabel}: ฿{fmtBaht(total)} · {เคลียร์แล้ว|ค้างเบิก}`.
- Title (HTML): `แนวโน้มรายเดือน · ` + green square `เคลียร์แล้ว` + orange square `ค้างเบิก` + ` (กดแท่งเพื่อดูเฉพาะเดือน)`.
- Click a bar = `setExpenseMonth(month)` (same as choosing it in the select). Chart is horizontally scrollable, height 160 px, hidden when no dated month.

### 2.7 Sort and filters
- Sort: by `date` DESCENDING (string `localeCompare`), undated rows (`''`) last; ties keep insertion order. No user-controlled sort.
- Filters: ONLY the month select (and bar click). No search box, no platform filter, no team filter, no reimbursed-status filter.

### 2.8 All user-visible strings for this feature (quick list)
Toasts: `กรุณาใส่ชื่อแพลตฟอร์ม`, `กรุณาใส่จำนวนเงินที่ถูกต้อง`, `รายการนี้ถูกลบไปแล้ว`, `บันทึกแล้ว`, `ติ๊กเคลียร์ทั้งเดือนแล้ว`, `ยกเลิกเคลียร์ทั้งเดือนแล้ว`, `กู้คืนแล้ว: {label}`.
Confirm: message `ลบรายการนี้? (ย้ายไปถังขยะ กู้คืนได้)` title `ลบค่าใช้จ่าย`.
Activity log: `เพิ่มค่าใช้จ่าย {platform} {amount} บาท`, `ลบค่าใช้จ่าย {platform} {amount} บาท`, `กู้คืนจากถังขยะ: {label}`.

---------------------------------------------------------------------------
## 3. Coins (`เหรียญ`), block `🪙 เหรียญ — แยกตามทีม` at the top of the expenses tab

There is NO separate coins page and NO separate bought-coin entity: "bought" is derived from expenses that carry `coins` (§1.1). "Used" is `coin_usage` (§1.2).

### 3.1 Name -> platform mapping
- Expense side: `coinPlatformKey(text)` = lowercase, strip every char that is not `a-z`, look up in `COIN_PLATFORMS`. So `Ridi`, `RIDI`, `Mr.Blue`, `mr blue`, `Mrblue` map; Thai text or other words do not (`null`). `index.html:5731`.
- Story side: `storyPlatform(story)` = the HOST of `story.link` (via `sourceInfo`, `index.html:1547`: `new URL(link).hostname`, strip a leading `www.`, lowercase) compared for EQUALITY with each platform's `host`. This is the same host that drives the small source badge (`RIDI`, `LZ`, `TT`, `MRB` etc., `SOURCE_ABBR`, `index.html:1536`). No link, an invalid URL, or any other host (e.g. a sub-domain like `m.lezhin.com`, `page.ridibooks.com`) -> no platform -> no coins are ever recorded for that story (silent).

### 3.2 Average baht per coin per platform (`coinStats`, `index.html:5770`)
```
for each platform key k: st[k] = { baht:0, bought:0, used:0 }
for each expense e:
    k = coinPlatformKey(e.platform); c = Number(e.coins)
    if k and c > 0: st[k].baht += Number(e.amount||0); st[k].bought += c
for each coin_usage u: if st[u.platform]: st[u.platform].used += Number(u.coins||0)   // negative refunds reduce it
st[k].rate = st[k].bought ? st[k].baht / st[k].bought : 0
```
- Weighted average over ALL top-ups ever (all-time, all teams, ignores the month filter, ignores whether the expense is reimbursed or what its date is). No rounding in the stored rate; rounding only at display.
- Display: `฿` + `rate.toFixed(rate < 1 ? 4 : 2)` (4 decimals when the rate is below 1 baht, e.g. `฿0.0350`; else 2 decimals).
- No purchases (bought = 0): `rate = 0`. All costs computed from it are 0 baht (no error, no warning on the team/income cards). In the platform table the rate cell shows red `ยังไม่มียอดเติมที่ใส่เหรียญ` instead of a number. A platform row appears only if `bought || used` is non-zero.
- The rate is RETROSPECTIVE, not a snapshot: costs of past months are recomputed from the current average each render, so adding a top-up changes history. (Quirk, §8.)

### 3.3 Coins per episode (`coinsPerEp`, `index.html:5740`)
```
coinsPerEp(story):
    n = Number(story.coinsPerEp)
    if n > 0: return n                      // per-story override
    p = storyPlatform(story)
    return p ? COIN_PLATFORMS[p].perEp : 0  // ridi 300, mrblue 300, toptoon 3, lezhin 3, else 0
```
- Per-story override is edited in the recurring-story modal: label `เหรียญต่อตอน (ไม่ใส่ = ตามเว็บ: Ridi 300 · Toptoon 3 · Mr.Blue 300 · Lezhin 3)`, `<input type=number min=0>`, placeholder `Lezhin ใส่ 1–4 ตามเรื่อง` (Lezhin stories cost 1 to 4 coins per episode depending on the story). Stored as `coinsPerEp` only when `> 0`, else key deleted (`index.html:4587`, `4596`, load `4554`).
- Fractions are allowed (parseFloat).

### 3.4 Bought / used / remaining, and per-team usage
Platform table (`<table class="coin-table">`, shown only if at least one platform has bought or used):
- Header: `เว็บ` | `บาท/เหรียญ (เฉลี่ย)` | `เติม` | `ใช้` | `คงเหลือตามระบบ`.
- Row: bold label | rate (§3.2) | `fmtCoin(bought)` | `fmtCoin(used)` | `fmtCoin(bought − used) {unit}` where unit is `캐시` or `코인`; red (`coin-warn`) when negative.
- All-time numbers, not month-filtered, not team-filtered. Remaining = bought − used can be negative (shown as a negative number in red).
- Note under the table: `นับตั้งแต่เริ่มใส่จำนวนเหรียญ · ใส่ตอนค้าง 1 ตอน = ใช้เหรียญตามเว็บ (Ridi 300 · Toptoon 3 · Mr.Blue 300 · Lezhin ตั้งรายเรื่อง ค่าเริ่มต้น 3) · คงเหลือไม่ตรงกับในแอป = มีตอนที่ลืมใส่`.

Per-team cards (`coinSectionHtml`, `index.html:5785`), one per team in `teams` PLUS any team id that appears in the month's usage rows (so a deleted team still shows as `ทีม{id}` via `teamName` fallback):
- Month = the filter month, or TODAY's month when the filter is `all`. (Filter `ไม่ระบุ` matches no usage, so all cards show zero.)
- `used` = rows whose `date.slice(0,7) === month`.
- Card label `🪙 {teamName} ใช้ไป ({monthLabel})` (label `ทั้งหมด` if month is `'all'`, which does not actually occur because the caller never passes `all`), value `≈ ฿{fmtBaht(Math.round(Σ coins × st[platform].rate))}`, sub-line = per-platform coins `Ridi 900 · Toptoon 6` joined with ` · `, or `ยังไม่มี`.
- Cost = Σ over the team's rows of `coins × platformRate` (negative refunds reduce it).

Usage log (toggle button): header button `▼ รายการใช้ ({N})` / `▲ ซ่อนรายการ` (state `coinLogOpen`, in-memory, default closed; N = rows of the displayed month). Table `วันที่` | `ทีม` | `เว็บ` | `เรื่อง / ตอน` | `เหรียญ` | `โดย` | (delete `✕`, tooltip `ลบรายการนี้ (บันทึกผิด)`). Rows sorted by `at` descending. The "เรื่อง / ตอน" cell = `{code}` + ` · {eps joined ", "}` if any + ` · {note}` if any. Empty: `ยังไม่มีรายการ`.

### 3.5 Manual usage entries and coin refunds (`openCoinUseModal`, `saveCoinUse`, `index.html:5837-5868`)
Header button `+ ใช้เหรียญ (ใส่เอง)` opens a modal (created dynamically, max width 420): title `🪙 ใช้เหรียญ (ใส่เอง)`.
Fields: `ทีม` (select of all teams; default = `defaultTeam()` = viewTeam, else the team of `myPerson`, else 1), `เว็บ` (select of the 4 platform labels), `จำนวนเหรียญ (ติดลบ = คืน)` (number, placeholder `เช่น 900`, autofocus), `หมายเหตุ` (text, placeholder `เช่น 18-120 ตอน 1–3`). Buttons `ยกเลิก`, `บันทึก`.
Comment in code (`index.html:5836`) names the intended uses: new-story episodes, over-buying, balance adjustments; a NEGATIVE number is a refund/return.
Save: `parseFloat(coins)`; if 0 or NaN -> toast `ใส่จำนวนเหรียญ` and stay open. Else push `{id, at, date: today, team, platform, coins, eps: [], code: '', note, by}` (no `storyId`). Activity log `ใช้เหรียญ (ใส่เอง) {teamName} {platformLabel} {fmtCoin(coins)}` + ` · {note}` if note. Close modal, re-render, save silently.
Delete a usage row (`deleteCoinUse`, `index.html:5828`): confirm `ลบรายการใช้ {fmtCoin(coins)} เหรียญ ({code || platformLabel})?` title `ลบรายการ`. Yes -> removed for good (NOT trashed, no undo), log `ลบรายการใช้เหรียญ {teamName} {fmtCoin(coins)} ({code || platformKey})`, re-render, silent save.
Consequences of manual rows: they count in platform used/remaining and in the team card cost, but NOT in per-story income cost (no `storyId`, see §4.3). So a refund never improves a story's profit. The usage month is the day of entry (no date picker), so back-dating is impossible.

### 3.6 Automatic usage when backlog episodes are added (the exact trigger)
Hook: `recordCoinUse(story, addedEpisodes)` (`index.html:5747`). It is called from exactly TWO places in the recurring-work flow, both meaning "I downloaded this episode already, it is waiting to be done" (`โหลดตอนมาแล้ว = ใช้เหรียญ`):
1. `addEpisodes()` — the episode-manager modal `ตอนที่ค้าง — {name}` (button that adds typed episodes) (`index.html:4477-4493`, call at `4487`).
2. `missedToBacklog(id, day)` — the missed-day strip, row button `＋ ค้าง` (prompt `"{name}" ({day}) ตอนที่ยังไม่ได้ทำ — ใส่เข้าตอนค้าง`, default value `guessNextEp`, placeholder `เช่น 24, 9.5, พิเศษ`) (`index.html:1764-1782`, call at `1775`).
Flow in both: parse input (`parseEpisodeInput`: split on comma/newline, purely numeric chunks also split on whitespace, numbers `> 0` kept as numbers, other tokens <= 30 chars kept as strings; empty -> toast `ใส่เลขตอน หรือชื่อตอน เช่น 12, 9.5, พิเศษ` (modal) / `ใส่เลขตอน หรือชื่อตอน เช่น 24, 9.5, พิเศษ` (strip)); `added = parsed episodes whose epKey is not already in pendingEpisodes` (`epKey` = `n:<number>` or `s:<lowercased string>`); merge into `pendingEpisodes`; then `recordCoinUse(story, added)`.
```
recordCoinUse(story, eps):
    p   = storyPlatform(story)              // host of story.link, §3.1
    per = coinsPerEp(story)                 // §3.3
    if !p or !per or eps is empty: return   // SILENT no-op, no toast, no log
    coinUsage.push({ id: uid('cu'), at: now ISO, date: today (local), team: teamOf(story),
        platform: p, coins: per * eps.length, eps: eps.map(String), code: story.code||'',
        storyId: story.id, by: myPerson || currentUserName() || '' })
```
- One usage row per add action (not per episode); `coins = coinsPerEp × number of NEWLY added episodes`. String episodes (e.g. special/extra) count as one episode each, same price.
- Team = the story's team at that moment; platform = from the story link host; coins/ep = §3.3.
- Re-adding an episode already in the backlog adds nothing and charges nothing. But clearing an episode and adding it again charges AGAIN (nothing remembers it was paid).
- No dedicated toast/log for the coin record; the visible log is the normal backlog log `ใส่ตอนค้าง "{name}" {episode labels}` (and for the strip `… (ยังไม่ได้ทำ{ {day}})`) and toast `ใส่ตอนค้างแล้ว — {labels}` (strip only).
- NOT triggers (verified: only the two callers above): auto-carrying a missed day into backlog, marking status `เลื่อน`, owner reassignment, split-episode (✂) on new stories, promote new story -> recurring, seed/`CODE_PENDING_MAP` backlog on first load, import. New stories (`เรื่องเปิดใหม่`) never auto-charge coins; the manual modal exists for them.

### 3.7 Prompt when `coinsPerEp` changes (`recalcCoinUse`, `index.html:5757`; called from `saveNewRecurring` at `4593-4597`)
When saving an EDIT of a recurring story, `oldPer = coinsPerEp(story)` is read before `Object.assign`, and after the assign, if the new effective `coinsPerEp(story) !== oldPer`, `recalcCoinUse` runs (so it also fires when a link change moves the story to a platform with a different default, even though old rows keep their old `platform`).
```
rows   = coin_usage where storyId == story.id and eps non-empty and coins != per * eps.length
if per == 0 or rows is empty: return
before = Σ rows.coins ; after = Σ per * rows.eps.length
confirm "คิดเหรียญของตอนที่ใส่ไปแล้วใหม่ด้วยไหม?\n"{name}" {rows.length} รายการ ({Σ eps.length} ตอน): {before} → {after} เหรียญ\nไม่คิดใหม่ = รายการเดิมคงเดิม ค่าใหม่ใช้กับตอนที่ใส่ต่อจากนี้"  title "คิดใหม่"   (buttons ยกเลิก / ตกลง)
if yes: rows.forEach(u => u.coins = per * u.eps.length);  log `คิดเหรียญใหม่ "{name}" {before} → {after} (ตอนละ {per})`
if no / cancel: nothing changes; the story edit itself is still saved
```
- `{name}` = `displayName(story) || story.code || ''`; numbers formatted with `fmtCoin`.
- Manual rows (`eps` empty) are never touched. Rows whose platform differs from the new one keep their old `platform`.

### 3.8 When an episode is removed or marked done
- `removeEpisodeAt` (✓ chip in the episode manager), `finishEpInline` (✕/✓ inline chip in the row) and `clearAllEpisodes` (confirm `ทำครบทุกตอนแล้ว เอาตอนที่ค้างออกทั้งหมด?` title `เคลียร์ทุกตอน`) only update `lastEp`/`pendingEpisodes` (and show the existing undo toast `ทำ{epLabel} "{name}" แล้ว`). They NEVER touch `coin_usage`: no refund and no reversal on undo, because the coin was spent when the episode was downloaded, not when it was finished. Same for marking a day `ทำแล้ว` / `ยกเลิก`.
- The only ways to reduce usage are manually deleting the row (§3.5) or adding a negative manual row.

---------------------------------------------------------------------------
## 4. Income (`รายได้`, `renderIncome` `index.html:5919-5980`)

### 4.1 Layout
1. Team summary cards (`exp-dash`), one per team in `teams` (ALWAYS all teams; the card of the current `viewTeam` gets class `inc-card-on`). Label `{teamName} · {monthLabel}`, big value `money(teamIncome − teamCoinCost)`, sub-line `รายได้ {money(inc)} − ค่าเหรียญ {money(cost)}`.
   - `teamIncome` = Σ `amount` of `income` rows of that month whose STORED `team` equals the team id.
   - `teamCoinCost` = `coinCostByTeam(month)`: Σ over ALL `coin_usage` rows whose `date.slice(0,7) === month` and `team === id` of `coins × platformRate` (INCLUDES manual rows and refunds; not limited to rows with a story). Not rounded until `money()`.
2. Toolbar: `◀` (previous month), `<input type=month>` (value = month; change sets it, ignored if cleared), `▶`, filter chip `รวมเรื่องดรอป/จบ` (`✓ ` prefix when on; toggles `incomeShowAll`), ghost `📤 Export Excel` (tooltip `ดาวน์โหลดตารางเดือนนี้เป็นไฟล์ Excel`), ghost `📥 Import Excel` (tooltip `นำเข้ายอดรายได้จากไฟล์ Excel/CSV: ต้องมีคอลัมน์ รหัส และ รายได้ (เดือน ไม่บังคับ)`).
3. Note: `กรอกรายได้ของแต่ละเรื่องในเดือนนี้ (บาท) — บันทึกเองเมื่อกดออกจากช่อง · ค่าเหรียญคิดจากตอนที่ใส่ตอนค้างในเดือนนี้ × ราคาเฉลี่ยต่อเหรียญ · ` + (`แสดงเฉพาะ{teamName} (สลับทีมที่แถบบนสุด)` | `แสดงทุกทีม`).
4. Table `เรื่อง` | `รายได้` | `ค่าเหรียญ` | `กำไร`, tfoot `รวม {rows+orphans} เรื่อง` | Σ income | Σ cost | Σ profit (red if negative, else normal/profit style). Empty body: `ไม่มีเรื่อง`.
State `incomeMonth` defaults to today's month on load, in-memory only. `shiftMonth(key, ±1)` uses `new Date(y, m-1+d, 1)` (rolls the year correctly).

### 4.2 Per-story per-month entry
- One editable number input per story row (`placeholder 0`, class `inc-input`, `data-id` = story id). Saves on `change` (blur/Enter), no Save button.
- `setIncome(storyId, raw)` (`index.html:5981`):
  - Story not found in `recurring` -> ignore.
  - `raw` blank -> `v = null`; else `parseFloat`; NaN -> toast `ใส่ตัวเลข`, no change.
  - `v` null or 0: if no row exists, do nothing; else DELETE the row (so 0 == empty == no income).
  - Existing row: if value unchanged -> nothing; else `amount, at, by` updated (team/code unchanged).
  - No row: create `{id, month: incomeMonth, storyId, code: story.code||'', team: teamOf(story), amount: v, at, by}`.
  - Log: `รายได้ {monthLabel} "{code || name}" ` + (`{money(before)} → ` if there was a previous value) + (`{money(v)}` | `ลบ`).
  - Re-render, then focus the next input in the table (focus is lost by re-render so it is restored), then silent save. No toast, no undo.
- Income exists only for RECURRING stories (`recurring` collection). New stories (`เรื่องเปิดใหม่`) and schedule entries have no income.

### 4.3 Profit and coin cost per story per month
```
coinCostByStory(month):                                    // index.html:5898
    st = coinStats()                                       // global avg rate per platform, §3.2
    out = {}
    for u in coin_usage:
        if u.date.slice(0,7) != month or !u.storyId: continue          // manual rows (no storyId) skipped
        o = out[u.storyId] ||= { baht:0, coins:0, team: u.team }       // team = team of the FIRST matching row
        o.coins += u.coins
        o.baht  += u.coins * (st[u.platform] ? st[u.platform].rate : 0)
row cost   c = out[story.id].baht or 0      (unrounded)
row amount = incomeEntry(story, month).amount or 0
row profit = amount - c                      // shown via money() which rounds; '-' when amount==0 && c==0
```
- Cost cell shows `money(c)` or `-`; tooltip = `{fmtCoin(coins)} เหรียญ` when a cost exists. Profit cell: red `coin-warn` if `amount − c < 0` else `inc-profit` style.
- So: profit = income of that month − (coins consumed by that story's auto-recorded backlog episodes during that calendar month × current global average baht/coin of each platform). The cost month is the month of the usage `date`, independent of when the income is earned.
- Per-row sums in the footer add the unrounded values then round once via `money`.

### 4.4 Which rows are listed
```
teamOk(t) = !viewTeam || t == viewTeam
for each story r in recurring:
    has = income row (r.id, month) exists with teamOk(row.team)  OR  cost[r.id] exists with teamOk(cost[r.id].team)
    include if has  OR  ( inView(r) and ( incomeShowAll or !isEffectivelyDropped(r) ) )
sort by code (localeCompare 'th', numeric:true) then by displayName (th)
orphans = income rows of this month, teamOk(row.team), whose storyId is no longer in recurring
```
- `isEffectivelyDropped` = `dropped` flag set AND no pending episodes (`index.html:2748`). Dropped rows are listed (faded, class `inc-dropped`) only when the chip is on or they have income/cost this month.
- Row cell 1: source badge + bold code + display name (+ small team name when `viewTeam == 0` and there are >1 teams; team = stored row team if an entry exists else story's current team).
- Orphans (story deleted from recurring): row `<b>{code snapshot}</b> <small>(ลบจากงานประจำแล้ว)</small>` | `money(amount)` (read-only) | `-` | `money(amount)`; they add to the income footer sum only.

### 4.5 Excel export (`exportIncomeXlsx`, `index.html:6007`)
- Exports the table AS RENDERED: iterates `.inc-input` elements in DOM order (so same team filter, same drop filter, same sort; orphans are not included).
- File name `รายได้-{teamName of viewTeam | ทุกทีม}-{YYYY-MM}.xlsx`; sheet name `รายได้ {YYYY-MM}` (cut to 31 chars); format `.xlsx` only (no CSV export).
- Header row (row 1, bold): `เดือน` | `รหัส` | `เรื่อง` | `ทีม` | `รายได้` | `ค่าเหรียญ` | `กำไร`. Column widths `10, 14, 36, 10, 12, 12, 12`.
- Per row: `[month 'YYYY-MM' (text), code, displayName, teamName(stored row team else story team), amount (number, blank if 0), round(coinCostBaht) (blank if 0), (amount||cost) ? amount − roundedCost : blank]`. Numbers are real numeric cells; text cells are inline strings.
- Writer is hand-rolled (no library): a minimal stored (uncompressed) ZIP with `[Content_Types].xml`, `_rels/.rels`, `xl/workbook.xml`, `xl/_rels/workbook.xml.rels`, `xl/styles.xml` (2 xf: normal and bold), `xl/worksheets/sheet1.xml` (`index.html:6098-6121`). Control chars are stripped from text. A new implementation may use any xlsx library; only the columns/filename/sheet-name matter.

### 4.6 Excel / CSV import (`importIncomeXlsx`, `importIncomeFile`, `index.html:6020-6074`)
1. Button opens a hidden file chooser with `accept=".xlsx,.csv"`.
2. Reading (`readSheetFile`): file name matching `/\.csv$/i` -> CSV parser (BOM stripped, quotes with `""` escape, comma separator only, CR/LF/CRLF rows); anything else -> xlsx reader: unzip (stored or deflate-raw via `DecompressionStream`), first sheet in workbook order (falls back to `xl/worksheets/sheet1.xml`), shared strings / inline strings / `str` / bool / error as text, plain numbers as numbers, sparse cells aligned by column letter. Errors: not a zip -> `ไม่ใช่ไฟล์ .xlsx`; old browser -> `เปิดไฟล์นี้ไม่ได้ (เบราว์เซอร์เก่า)`; missing sheet -> `ไม่พบชีตในไฟล์`; shown as toast `อ่านไฟล์ไม่ได้ — {message}`. Only the FIRST sheet is read; sheet name is irrelevant.
3. Header detection: the first row (anywhere in the sheet, so title rows above are skipped) that has a cell containing `รหัส` AND a cell containing `รายได้` (cells trimmed + lowercased, SUBSTRING match). None -> toast `ไม่พบหัวตาราง — ต้องมีคอลัมน์ "รหัส" และ "รายได้"`. Column indexes = first header cell containing `รหัส`, first containing `รายได้`, and (optional) first containing `เดือน`.
4. Row matching is by STORY CODE, not by name: `norm(story.code) === norm(cell)` (trim + lowercase, exact) against `recurring` only. Rows with empty code or empty/zero/NaN amount are silently skipped (so import cannot clear/zero an entry). Amount parse: numeric cell as is; text has `,` `฿` and whitespace removed then `parseFloat`; negative values pass.
   - 0 matches -> collected in `notFound`; >1 matches (duplicate codes) -> collected in `dup` and SKIPPED.
   - Month per row: `cellMonth(cell, fallback)`: numeric cell `> 20000` = Excel date serial (`(v−25569)*86400000` ms, UTC year-month); else regex `(\d{4})[-/.](\d{1,2})` -> `YYYY-MM` (month zero-padded, not range-checked; Buddhist years are not converted); else the month currently shown in the page. Month column absent -> current page month.
   - Team of the file is ignored (the `ทีม` column is not read); `viewTeam` filter is ignored, so a file can fill stories of any team.
5. If the plan is empty -> toast `ไม่มีแถวที่ใส่ได้` + (` — ไม่พบรหัส: {first 5 codes joined ", "}` if any not found).
6. Otherwise confirm (title `นำเข้ารายได้`): 
   ```
   ไฟล์ {file.name}
   เดือน: {months sorted, monthLabel, ", "}
   ใส่ได้ {plan.length} เรื่อง (เปลี่ยนจากเดิม {changed.length}) · รวม {money(total)}
   [ไม่พบรหัส {n}: {first 8}{ …}]            // only if any
   [รหัสซ้ำหลายเรื่อง (ข้าม) {n}: {first 8}] // only if any
   
   ยอดของเรื่องที่มีอยู่แล้วจะถูกแทนด้วยยอดในไฟล์
   ```
   `changed` = plan rows where no entry exists for (story, month) or the stored amount differs; `total` = Σ of all plan amounts (including unchanged).
7. On `ตกลง`: for each changed row, UPDATE the existing entry (`amount`, `at`, `by`; `team` and `code` stay as stored) or PUSH a new one (`team: teamOf(story)`, `code` snapshot). Unchanged rows are left alone; nothing is ever deleted. Duplicate rows in the file for the same (story, month): the later one wins (the second iteration finds the entry created by the first).
8. After: activity `นำเข้ารายได้จาก Excel {months} · {changed.length} เรื่อง · รวม {money(total)}`; if the file touched exactly one month, the page jumps to it; re-render; silent save; toast `นำเข้าแล้ว {changed.length} เรื่อง` (even when 0 changed).
   Cancel = no change, no toast.

### 4.7 Month navigation
`◀ / ▶` shift by one calendar month; the month input jumps to any month; no min/max; state not persisted. Each month is an independent set of `income` rows and an independent slice of `coin_usage` by `date`.

---------------------------------------------------------------------------
## 5. Per-platform coin settings
- Where: only the code constant `COIN_PLATFORMS` (`index.html:5720`), no settings UI, no storage key, no per-team override.
- Holds per platform: display `label`, source `host`, default coins per episode `perEp` (`ridi` 300, `mrblue` 300, `toptoon` 3, `lezhin` 3), currency `unit` (`캐시` for Ridi and Mr.Blue, `코인` for Lezhin and Toptoon), and the `packs` presets (§2.3). The only user-adjustable coin setting is the per-story `coinsPerEp` override (§3.3).
- No setting exists for rounding, currency, exchange rate or reimbursement, and no "default platform".

---------------------------------------------------------------------------
## 6. Permissions in the old app (money pages)
- No roles. Access is a single login gate (Supabase email + password, `index.html:990-1035`); table policy: authenticated users read/insert/update the shared `global` row; no delete policy (`supabase-setup.sql:20-48`). Everyone who can log in sees and edits ALL money data: all expenses, every team's coin usage and income, import/export, deleting usage rows, ticking reimbursed.
- No team-based visibility restriction: `viewTeam` is a convenience filter, not a permission. Team-scoped filtering applies only to the income rows list (§4.4).
- "Who did it" is recorded (`by`, activity log) but never checked. `myPerson` ("ฉันคือใคร", local device setting) is only a label for `by`.
- No read-only mode and no per-tab hiding.

---------------------------------------------------------------------------
## 7. Cross-feature effects
| Event | Effect on money |
|---|---|
| Delete a recurring story (`deleteRecurring`, confirm `ลบเรื่องนี้? (ย้ายไปถังขยะ กู้คืนได้)` title `ลบเรื่อง`) | Story goes to trash. `coin_usage` rows stay (with `storyId`/`code`). `income` rows stay. Income page: those rows appear as orphans `(ลบจากงานประจำแล้ว)` with the amount only. The story's coin cost disappears from the income TABLE (no row for it) although it is still counted in the team card (`coinCostByTeam`). Restoring from trash (same id) makes everything link up again. |
| Drop / finish a story (`dropped`) | No change to stored money. On the income page the row is hidden unless it has income/cost this month or `รวมเรื่องดรอป/จบ` is on. A story with `dropped` but pending episodes is NOT effectively dropped and stays listed. |
| Rename a story / change its code | `coin_usage.code` and `income.code` are snapshots: they do not follow. The live row label uses the current code; orphans and the usage log show the snapshot. Matching is always by `storyId`, so numbers stay correct. Excel import matches by the CURRENT `story.code`. |
| Move a story to another team | Old usage rows and old income rows KEEP the old team (they feed the old team's cards). New usage uses the new team. The per-story row's team attribution on the income page: stored team if an entry exists, else current team; `cost[r.id].team` = team of the first usage row that month. A story can therefore show under two teams in different months. |
| Delete a team | Blocked while any recurring/new story still belongs to it (toast `ลบ{teamName}ไม่ได้ — ยังมี {n} เรื่อง ย้ายไปทีมอื่นก่อน`). After deleting, historic `coin_usage`/`income` rows with that team id remain; the coin block still lists the id as `ทีม{id}`, the income team cards no longer show it. |
| Team switch (`viewTeam`) / `ทุกทีม` | Expenses unaffected (§1.5). Coin block unaffected. Income rows filtered; summary cards unaffected; Excel export follows the filter and names the file by team. Default team for new manual coin usage = `viewTeam` or the team of `myPerson`. |
| Change a story's link host | Platform for FUTURE backlog adds changes; old usage rows keep their `platform`. May trigger the §3.7 recalculation prompt if the effective coins/ep changes. |
| Trash restore of an expense | Brings back `coins` (and `reimbursed`), so the average price changes again. |
| Whole-app JSON restore | Replaces `expenses` always; replaces `coin_usage`/`income` only if the file contains arrays (older backups without these keys leave them untouched). |

---------------------------------------------------------------------------
## 8. Quirks and bugs (do not reproduce / consider keeping)

Do not reproduce (or fix deliberately):
1. Retrospective rate: every month's coin cost is recomputed from the all-time average each render, so a new top-up silently rewrites past profit. Consider snapshotting rate per usage row or per month.
2. Platform matching by exact host: `m.lezhin.com`, `page.ridibooks.com` etc. never match, so coin tracking silently does nothing for those stories. No warning anywhere.
3. A deleted story's coin cost vanishes from the income table but remains in the team card; the two totals therefore do not reconcile (card cost also includes manual rows; table cost never does).
4. Refunds (negative manual rows) have no `storyId`, so they can never reduce a story's cost, only a team's.
5. Re-adding a cleared episode charges coins twice; clearing/undoing never refunds.
6. Month key for usage = day of entry, not of the episode; there is no back-dating, and usage added on the 1st for last month's episodes counts in the new month.
7. Income `team` and `code` are frozen at first entry and never updated by edits or import.
8. Import cannot zero or delete an entry (skips `!amt`), accepts negatives, ignores the `ทีม` column and the `viewTeam` filter, month regex does not range-check months nor convert Buddhist years, header matching is substring-based (a header like `รายได้สุทธิ` earlier in the row wins).
9. Chart height scaling uses the all-time max month, not the max of the 12 displayed.
10. Chip text `รวมเดือนนี้` is shown for any selected month, not only the current one.
11. `ไม่ระบุ` month in the coin block yields zero usage (month compare never matches).
12. `monthKeys.slice(-12)` and the average-per-month line treat `ไม่ระบุ` inconsistently (excluded from chart and average, included in the outstanding-month count).
13. Dead code: `thisMonthTotal`, `byPlatform` (global), `totalSpent` in stats.
14. Reimbursed toggles, coin-usage creation and income edits write no/limited activity log; expense edit writes none.
15. `setIncome` toast `ใส่ตัวเลข` can effectively never fire because the input is `type=number`.
16. Reimbursed month action fires two toasts (`บันทึกแล้ว` then the month message).

Worth keeping (behaviours the team relies on):
- Reimbursed status as a first-class concept with per-row and per-month tick, cleared/outstanding colouring and the `ค้างเบิก` totals.
- Pack presets that fill coins (and baht for Ridi) but stay editable.
- Weighted average baht/coin across all top-ups, platform table showing bought / used / remaining (red when negative), with the note that remaining may differ from the real app balance.
- Usage recorded at the moment a backlog episode is added (when the episode is "bought/downloaded"), not when finished; per-story `coinsPerEp` override (Lezhin 1-4), plus the recalculation prompt with before/after preview.
- Manual usage entry with negative = refund; log table with delete.
- Income as single number per story per month, 0/empty deletes, Tab/Enter moves to the next input, profit shown red when negative.
- Excel round trip with `รหัส` + `รายได้` (+ optional `เดือน`), confirm summary listing missing and duplicate codes before overwriting.
- Delete of an expense goes through trash; money rows keep their team at write time.

---------------------------------------------------------------------------
## 9. Not in scope but present: `บัญชีทีม` (ledger)
A separate tab `ledger` (`index.html:6201+`, `src/js/app/41-ledger.js`, `42-ledger-sync.js`) in the blob key `ledger`: one collection of mixed `kind` rows (`cfg`, `member`, `site`, `story`, `bal`, `exp`, `fixed`, `pay`, `sync`) for a monthly team accounting with a cut-off on the 25th, expense types `ค่าโฆษณา Facebook`, `ค่าโฆษณา TikTok`, `ค่าทำคลิป/ตัดต่อ TikTok`, `ค่าตอน`, `ค่าใช้จ่ายอื่น`, and a two-way sync to an external spreadsheet. It does not read `expenses`, `coin_usage` or `income`, and they do not read it. Treat as its own phase.

## 10. Things that do NOT exist in the old app (explicit)
- No per-team expense, per-team coin purchase, or per-team rate.
- No stored "coins bought" entity (it is `expenses.coins`) and no stored per-platform balance (computed).
- No editable platform/pack settings UI; no currency conversion (won prices are text hints only).
- No search or platform filter on expenses; no sort controls.
- No income for new stories, schedule entries or platform totals; no income undo; no CSV export (CSV is import only).
- No refund of coins when episodes are finished, removed, or a story is deleted.
- No permission or role differences for money; no approval workflow for reimbursement.
- No notification or warning when a story has no recognised platform (coins silently not counted).
