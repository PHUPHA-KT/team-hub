# เว็บทีมใหม่ (team-hub) — เอกสารออกแบบ

วันที่: 2026-12-14 · สถานะ: ร่าง รออนุมัติ

## 1. ทำไม

เว็บเดิม "ระบบจัดการงานคัดเรื่อง" (repo `เว็บทีมรอง`) เป็นไฟล์ JS เดียว ~6,000 บรรทัด ข้อมูลทั้งหมดอยู่ใน JSON ก้อนเดียว (`app_kv` key `appdata`) ใน Supabase ผลคือ:

- ตั้งสิทธิ์รายคนไม่ได้จริง — ใคร login ได้ก็อ่าน/แก้ได้ทั้งก้อน ซ่อนปุ่มได้อย่างเดียว
- เพิ่มฟีเจอร์ยากขึ้นเรื่อยๆ ทุก collection ใหม่ต้องเดินสายหลายจุด
- ไม่มีหลังบ้านจัดการคน/ทีม/สิทธิ์

เป้า: เว็บใหม่ที่ (1) ตั้งสิทธิ์ได้จริงที่ระดับฐานข้อมูล (2) มีหน้าบ้าน + หลังบ้าน (3) แก้/เพิ่มของในอนาคตง่าย ใช้ข้อมูลเดิมต่อได้ หน้าตาไม่ต้องเหมือนเดิม

## 2. Goals / Non-goals / Anti-goals

**Goals**
- ฟีเจอร์ใช้งานประจำวันของเว็บเดิมครบ (รายการใน §7)
- สิทธิ์ 3 ระดับ บังคับที่ Postgres RLS ไม่ใช่แค่ UI
- หลังบ้าน: จัดการทีม สมาชิก สิทธิ์ ผูกบัญชี login กับชื่อคน ดูประวัติการแก้
- ย้ายข้อมูลเดิมด้วยสคริปต์ รันซ้ำได้
- โครงโค้ดแบ่งตาม feature เพิ่มหน้าใหม่แตะเฉพาะส่วนนั้น

**Non-goals**
- หน้าตาเหมือนเว็บเก่า
- SEO / หน้าสาธารณะ / แอปมือถือ native
- server ของตัวเอง (ใช้ Supabase อย่างเดียว)

**Anti-goals** (ถือว่าล้มเหลวแม้ทำงานได้)
- สิทธิ์อยู่แค่ใน UI — สมาชิกเปิด devtools แล้วอ่านหน้าเงินได้
- แตะ/ทำเว็บเก่าพัง ระหว่างสร้าง (เว็บเก่ารันต่อปกติ ห้ามแก้ repo เก่า, `app_kv`, หรือหน้าเว็บเก่า)
- ข้อมูลหายตอนย้าย
- ใส่ `service_role` key ที่ไหนก็ตาม (repo public)

## 3. ข้อจำกัด

- Supabase project **แยกใหม่** `ksidfxawxogrrjlcdgcs` (เปลี่ยน 2026-12-14 ตามที่ผู้ใช้เลือก แทนการใช้ project เดิม) — เว็บเก่าและ project เดิม `xlmjtnfoacqhypieeitc` ไม่ถูกแตะ; บัญชี login ทุกคน (พร้อมรหัสผ่านที่ hash แล้ว) ย้ายจาก project เดิมตอนสลับเว็บ (ช่วงที่ 5); ก่อนหน้านั้นมีแค่บัญชีแอดมินไว้ทดสอบ
- Host: GitHub Pages (static) repo ใหม่ public (Pages ฟรีต้อง public) ห้ามมีความลับใน repo anon key เปิดเผยได้
- ใช้ฟรี tier Supabase
- ผู้ใช้หลักใช้ desktop ภาษา UI ไทย
- เวลา Asia/Bangkok; "วัน" ตัดตอน 20:00 (ตามเว็บเดิม `effectiveNow`), สัปดาห์เริ่มจันทร์ 20:00
- ทีมเล็ก (~10 คน, 2+ ทีม) ข้อมูลหลักพันแถว ไม่ต้องห่วง scale

## 4. Approaches

| ทาง | ข้อดี | ข้อเสีย |
|---|---|---|
| **A. Supabase แยกตาราง + RLS + Vite/React SPA บน GitHub Pages** ✅ เลือก | สิทธิ์จริงที่ DB, ใช้ auth/realtime เดิม, ฟรี, โค้ดแบ่ง feature | ต้อง build (Actions ทำให้), ต้องย้ายข้อมูล |
| B. แยกตาราง + vanilla JS หลายไฟล์ ไม่มี build | ใกล้โค้ดเดิม | UI ซับซ้อน (หลังบ้าน/ฟอร์ม/สิทธิ์) เขียนยาว พังง่าย กลับไปปัญหาเดิม |
| C. server เอง (Next.js บน Vercel) | ยืดหยุ่นสุด | ของต้องดูแลเพิ่ม เสี่ยงค่าใช้จ่าย งานตอนนี้ไม่ต้องใช้ server |

ผู้ใช้เลือก A และเลือก **Vite + React** แทน Next.js (Next.js บน Pages ต้อง static export เสียจุดเด่นหมด) งานฝั่ง server ในอนาคตใช้ Supabase Edge Functions

## 5. สิทธิ์ (ผู้ใช้ตัดสินแล้ว)

| ระดับ | ใคร | ทำได้ |
|---|---|---|
| **admin** | เจ้าของ (ผู้ใช้) — อาจมีมากกว่า 1 | ทุกอย่างทุกทีม ตั้งทีม ตั้งหัวหน้า ผูกบัญชี ดู audit log |
| **lead** (หัวหน้า) | หลายคน ทีมละ ≥1 | แก้ทุกอย่างในทีมตัวเอง เพิ่ม/ลบสมาชิกทีมตัวเอง |
| **member** | คนทำงาน | เห็นงานทีมตัวเอง ทำ action งานประจำวันได้ ไม่เห็นหน้าเงิน |

**ผู้ใช้ยืนยัน:** สมาชิกเห็นงานทั้งทีมตัวเอง (ติ๊กแทนกันได้ ปฏิทิน/ภาระงานทั้งทีม) · ลิงก์โหลดรายวัน (`day_links`) ใช้ร่วมกันทุกทีม ไม่มี team_id สมาชิกทุกทีมแก้/ลากได้ (audit log บันทึกว่าใครแก้)

**Calls ของผู้ออกแบบ (แก้ได้):**
- สิทธิ์ผูกต่อทีม (`team_members.role`) คนเดียวอยู่หลายทีม role ต่างกันได้ (เช่น น๊อต)
- lead ทีมอื่น: **ดูได้ แก้ไม่ได้** (เดิมแก้ข้ามทีมได้ แต่มีหัวหน้าหลายคนแล้ว) admin แก้ข้ามได้
- ของที่ต้องเห็นข้ามทีม: รหัสเรื่องทั้งหมด (กันซ้ำ + เลขรันถัดไป) และเรื่องเปิดใหม่ที่ยังไม่ลงตาราง (tray) — เปิดผ่าน view/RPC ที่คืนเฉพาะ field ที่จำเป็น
- member action ที่ทำได้ (ผ่าน RPC `security definer` ที่เช็คสิทธิ์ ไม่ให้ UPDATE ตารางตรง):
  - ตั้งสถานะงานประจำ (done/skipped/delayed/pending) ของเรื่องในทีม — รวมแทนคนอื่น (บันทึกว่า "แทน")
  - เพิ่ม/ลบตอนค้าง
  - ติ๊ก contrib เรื่องเปิดใหม่
  - เพิ่ม/แก้/ลาก ลิงก์โหลดรายวัน
  - LC check / season check
  - สิ่งที่ member **ทำไม่ได้**: สร้าง/ลบเรื่อง ย้ายคน/ทีม ดรอป หยุดพัก แก้รหัส
- หน้าเงิน (ค่าใช้จ่าย, เหรียญ, รายได้): admin + lead เท่านั้น
  - ค่าใช้จ่าย/เหรียญที่ซื้อ ใช้บัญชีร่วมข้ามทีม → เป็นของกลาง (ไม่มี team) lead ทุกทีมเห็นทั้งหมด แก้ได้เฉพาะ admin หรือคนที่สร้าง
  - coin_usage / income มี team → lead เห็น/แก้ทีมตัวเอง admin ทั้งหมด
- อำนาจ lead เรื่องคน: เพิ่ม `people` ใหม่ได้, ดึงคนที่ยังไม่มีทีมเข้าทีมตัวเองได้, เอาคนออกจากทีมตัวเองได้ · **ทำไม่ได้:** ดึงคนจากทีมอื่น, ตั้ง/ถอด lead, ผูกบัญชี login, ตั้ง admin — เป็นของ admin
- ย้ายคนข้ามทีม (admin หรือ lead ทั้งสองทีม): ย้ายเฉพาะเรื่องที่คนนั้นถือในทีมที่ออก ไปทีมใหม่ (backlog ตามเรื่องไป) · new_stories/split ที่ค้างอยู่ไม่ย้าย · ทำใน RPC transaction เดียว
- **บทบาท `backup`** (นอก 3 ระดับ): `profiles.is_backup` อ่านได้ทุกตาราง เขียนไม่ได้ ใช้กับบัญชี backup รายวัน (ซึ่งช่วยกัน free tier pause ด้วย)

## 6. Stack

- Vite + React + TypeScript, React Router (`HashRouter` เพราะ Pages), TanStack Query (cache + invalidate), Tailwind + shadcn/ui (ตาราง/ฟอร์ม/dialog), `@supabase/supabase-js`
- Supabase CLI: migrations SQL ใน `supabase/migrations/`, generate types (`supabase gen types`)
- Realtime: `postgres_changes` ต่อตาราง → invalidate query (RLS บังคับกับ realtime ด้วย)
- Test: Vitest (logic: วัน/สัปดาห์ 20:00, split rotation, xlsx), pgTAP หรือสคริปต์ SQL ทดสอบ RLS ต่อ role
- Deploy: GitHub Actions build → Pages repo ใหม่ `team-hub`
- Staging (call): ก่อนสลับเว็บ ข้อมูลตารางใหม่ทิ้งได้ ใช้ environment เดียว หลังสลับ ปิด project เดิมแล้วใช้ช่องฟรีที่ว่างสร้าง Supabase project staging (schema เดียวกันจาก migrations) + deploy path `/staging/`
- โครง: `src/features/<feature>/` (api.ts, hooks, components, page) + `src/lib/` (supabase, dates, permissions) + `src/admin/`

## 7. ข้อมูล (ตารางใหม่)

ทุกตาราง: `id uuid pk default gen_random_uuid()`, `created_at`, `updated_at`, `created_by uuid`, `deleted_at` (soft delete แทน trash — กู้ได้ 30 วัน job ลบจริง) `legacy_id text` (id เดิมจาก appdata สำหรับย้ายข้อมูลซ้ำ/upsert)

**คนและทีม**
- `profiles` (user_id pk → auth.users, display_name, is_admin bool)
- `people` (id, name unique, user_id nullable unique) — ชื่อคนในงาน ผูกบัญชี login ได้ทีหลัง (ข้อมูลเดิมอ้างชื่อ)
- `teams` (id, name, sort, split_rotate uuid[] → people, split_last uuid, split_next int)
- `team_members` (team_id, person_id, role ∈ lead|member, pk(team_id, person_id))

**งาน**
- `stories` (= recurring_stories) team_id, person_id, code unique, name, orig_name, days text[], month_dates int[], month_dates_since, link, gdrive, last_ep text, coins_per_ep, dropped (enum), pause_until, pending_since, lc_checked_at/by/found, season_checked_at/by
- `story_status` (story_id, week_start date, day text, status) — **call:** เก็บสถานะต่อสัปดาห์แทนการ reset ทุกจันทร์ (ไม่ต้องมี job reset; สัปดาห์ใหม่ = ไม่มีแถว = pending) by-date ใช้ `day` = YMD
- `backlog_episodes` (story_id, ep text, owner_person_id nullable = ค้างของเจ้าของเก่า, added_at, added_by)
- `new_stories` team_id, code, link, gdrive, days, month_dates, split jsonb {from,to,order[person_id],at,by}, promoted_story_id, from_schedule_id, done_at
- `new_story_ticks` (new_story_id, person_id, ticked_at)
- `schedule_entries` team_id?, code, open_date, first_date, person_id, link, note, status enum, sent_to_new
- `day_links` (day, url, label, sort) + `day_links_archive` (saved_at, by, links jsonb) — ของกลางทุกทีม
- `team_notes` (team_id, text) — schedule_note เดิม
- `new_story_history` → ไม่ต้องเก็บแยก: new_stories ไม่ลบจริง (soft delete + done_at) history = query

**เงิน**
- `expenses` (platform, amount, date, note, coins, reimbursed) — ของกลาง ไม่มี team
- `coin_usage` (team_id, platform, coins, eps text[], story_id, date, note)
- `income` (team_id, story_id, month, amount) unique(story_id, month)

**บัญชีทีม (ledger): ไม่มีในเว็บใหม่** — ผู้ใช้ตัดสิน: ทีม 5 คนกลับไปใช้ Google Sheet อย่างเดียว ไม่มีตาราง ledger ไม่มี sync

**ระบบ**
- `audit_log` (at, user_id, table, row_id, action, diff jsonb) — trigger ทุกตาราง แทน activity เดิม (อ่านได้: admin ทั้งหมด, lead ทีมตัวเอง)
- `user_prefs` (user_id, theme, view_team_id, auto_today) — แทน scope `u:`

## 8. หน้า

**หน้าบ้าน** (เมนูตาม role): งานประจำ (filters, workload, missed strip, season strip, ลิงก์รายวัน, backlog, undo) · ปฏิทิน (ลากวาง person×day) · เรื่องเปิดใหม่ (ติ๊ก, แบ่งตอน, promote, ประวัติ) · กำหนดการเปิดเรื่อง (สถานะ, เลขรันถัดไป, note) · ทุกเรื่อง + LC check · [lead+] ค่าใช้จ่าย + เหรียญ · [lead+] รายได้ + Excel · ถังขยะ (เฉพาะของที่ตัวเองมีสิทธิ์) · ประวัติ

**หลังบ้าน** (`/admin`, admin + lead เห็นเฉพาะทีมตัวเอง): ทีม (สร้าง/ชื่อ/ลำดับแบ่งตอน) · คน (เพิ่มชื่อ, ผูกบัญชี login, ย้ายทีม — ย้ายเรื่องตาม) · สิทธิ์ (role ต่อทีม, admin flag) · ตั้งค่าเหรียญต่อแพลตฟอร์ม · audit log · สถานะ backup/ย้ายข้อมูล

การเพิ่มบัญชีใหม่: admin เชิญผ่าน Supabase Dashboard (ไม่มี service_role ในเว็บ) แล้วผูกกับ `people` ในหลังบ้าน — **call**

### 8.1 เช็คลิสต์ฟีเจอร์เดิม → เว็บใหม่ (ต้องครบทุกข้อก่อนสลับ)

**ยกมาเหมือนเดิม (หน้าตาใหม่ พฤติกรรมเดิม)**
- งานประจำ: ปุ่มสถานะต่อวัน + undo 5 วิ, หลายวัน/ตามวันที่/ไม่ระบุวัน/จบแล้ว, ตอนค้าง (เพิ่ม/✕/ล้าง, ตอนพิเศษ, lastEp), ตอนค้างของเจ้าของเก่าตอนเปลี่ยนคน, ดรอป 4 เหตุผล/เลิกดรอป, หยุดพักถึงวันที่, filter วัน/คน/ดรอป/ค้าง, auto-today, การ์ดภาระงาน, "งานค้างของฉัน", missed strip, season check รายเดือน, ปุ่ม copy ลิงก์/ชื่อ + สถานะ copy ของสัปดาห์, badge เว็บต้นทาง, coinsPerEp + ถามคำนวณเหรียญใหม่
- ลิงก์โหลดรายวัน: เพิ่ม/แก้/ลากข้ามวัน, เก็บชุดเข้า archive
- ปฏิทิน: ลากวาง person×day (+ touch long-press), คลิกเลือกย้าย, tray เรื่องใหม่ทุกทีมพร้อมป้ายทีม, ลาก chip เรื่องใหม่ = promote
- เรื่องเปิดใหม่: ติ๊กรายคน (ติ๊กแทนไม่ถาม), แบ่งตอนหมุนคนแรก/คนสุดท้ายคงที่ต่อทีม + copy ข้อความ, promote, ประวัติถาวร
- กำหนดการ: 4 สถานะ + นับถอยหลัง, ส่งไปเรื่องใหม่, เลขรันถัดไป + รายการเลขที่จองแล้ว (นับรวมทุกทีม + ประวัติ), โน้ตทีม
- ทุกเรื่อง: แก้ชื่อไทย/ชื่อต้นฉบับ inline, LC check (ครบกำหนด/ไม่เคยเช็ค/ทั้งหมด, ลิงก์ Google, ไม่มี LC = เช็คใหม่ 30 วัน, เจอ LC = ดรอป)
- ค่าใช้จ่าย: preset แพ็กเหรียญ 4 เว็บ, ติ๊กคืนเงินรายแถว/รายเดือน, กราฟรายเดือน
- เหรียญ: ราคาเฉลี่ยบาท/เหรียญต่อเว็บ, ซื้อ/ใช้/คงเหลือ, ใช้ต่อทีม, บันทึกเองรวมคืนเหรียญ, นับอัตโนมัติตอนเพิ่มตอนค้าง
- รายได้: กรอกรายเรื่องรายเดือน, กำไร = รายได้ − ค่าเหรียญ, การ์ดต่อทีม, Excel export/import (.xlsx/.csv)
- ทั่วไป: แถบสลับทีม (ทีมตัวเอง/ทุกทีม), ธีมมืด/สว่าง, สถิติ + แจ้งเตือนงานค้าง, เตือน backup เกิน 36 ชม., วันตัด 20:00

**เปลี่ยนวิธี (ผลเหมือนเดิมหรือดีกว่า)**
- ถังขยะ → ลบแบบกู้ได้ 30 วัน (ทุกตาราง ไม่จำกัด 4 ประเภท)
- activity log → audit log อัตโนมัติทุกการแก้ (ดูได้ตามสิทธิ์)
- reset สถานะทุกจันทร์ → สถานะเก็บแยกรายสัปดาห์
- ตัวแก้ทีม → หลังบ้าน (ทีม/คน/สิทธิ์)
- "ฉันคือใคร" (เลือกชื่อเอง) → ผูกบัญชี login กับชื่อคนในหลังบ้าน เลือกเองไม่ได้แล้ว
- merge/CAS/poll 12 วิ → แต่ละแถวบันทึกแยก + realtime ต่อตาราง (ชนกันน้อยลงมาก)
- export/import JSON ทั้งก้อน → export JSON ทั้งหมด (admin) ยังมี / import ทั้งก้อนทับ **ตัดออก** เพราะข้ามสิทธิ์ ใช้สคริปต์ย้ายข้อมูล/กู้จาก backup แทน
- staging prefix `stg_` → Supabase project staging แยก (หลังสลับ)

**ตัดทิ้งตามที่ผู้ใช้สั่ง:** แท็บบัญชีทีม + sync Google Sheet ทั้งหมด (กลับไปใช้ชีตอย่างเดียว)

**ตัดทิ้ง** (เป็นของค้างจากระบบเก่า): `team2_members`, ฟิลด์ `chapter`/`done` เดิม, seed map ในโค้ด

### 8.2 อัปเกรดจากของเดิม (ตกลงแล้ว)
- **เหรียญผูกกับตอนค้างรายตอน:** `coin_usage` อ้าง `backlog_episodes.id` ลบตอนที่เพิ่มผิด (ยังไม่ได้ทำ ไม่ใช่ ✕ ว่าทำเสร็จ) → คืนเหรียญอัตโนมัติ · UI แยกปุ่ม "เพิ่มผิด/ลบ" กับ "ทำแล้ว ✕"
- **รหัสเรื่องห้ามซ้ำที่ DB** (unique ข้าม stories/new_stories/schedule) + เลขรันจาก RPC แบบ atomic
- **แบ่งตอนหมุนคน** เลื่อน `split_next` ใน RPC transaction เดียว
- **หน้าแรก "วันนี้ของฉัน"** ต่อบัญชี: งานวันนี้, ตอนค้างของฉัน, เรื่องใหม่ที่ยังไม่ติ๊ก (คนที่ไม่ได้ผูกชื่อ → เห็นหน้าทีม)
- **ประวัติต่อเรื่อง** จาก audit log ไม่จำกัดเวลา
- **ค้นหารวม** รหัส/ชื่อไทย/ชื่อต้นฉบับ ทุกตารางที่มีสิทธิ์
- **Excel ใช้ library มาตรฐาน** (เช่น SheetJS/ExcelJS — ผู้สร้างเลือก) แทนตัวเขียนเอง

### 8.3 หน้าตา (ผู้ใช้เลือกแล้ว)
- **ธีม B "มืด เน้นงาน"** เป็นค่าเริ่มต้น: พื้น #0b0d10 / แถบข้าง #111418 / การ์ด #151920 / เส้น #232a33 / ตัวหนังสือ #e6e9ee / รอง #8b95a3 / สีเน้นเขียวมรกต #10b981 / เตือนเหลือง #fbbf24 · มุมโค้งน้อย (~5px) ข้อมูลแน่น · มีโหมดสว่างให้สลับ (ผู้สร้างทำ palette สว่างคู่กัน)
- โครง: เมนูซ้าย (เมนูตาม role) + แถบบน (สลับทีม, ค้นหารวม, บัญชี) · ฟอนต์ไทย Sarabun/Noto Sans Thai
- **ปุ่มก๊อปเร็ว (ใช้บ่อยตอนโหลด — ห้ามหาย):** ทุกแถวงานประจำมี 🔗 ก๊อปลิงก์ต้นทาง + 📋 ก๊อปชื่อ (`รหัส · ชื่อเรื่อง` ใช้ชื่อไทย ไม่มีใช้ชื่อต้นฉบับ) อยู่ซ้ายสุด กดครั้งเดียว + toast · กดแล้วเขียวค้างทั้งสัปดาห์ แยกตามแถววัน (เรื่องหลายวัน) จำต่อเครื่อง รีเซ็ตจันทร์ 20:00 · ไม่มีลิงก์ → toast บอก
- **ปุ่มเปิด (ขวาของแถว, สีต่างจากปุ่มก๊อป):** `＋ ตอน` · `↗ ต้นทาง` เปิดลิงก์ต้นทางแท็บใหม่ · `📁 Drive` เปิด Google Drive แท็บใหม่ · ถ้ายังไม่มีลิงก์ → ปุ่มเส้นประ `＋ ลิงก์`/`＋ Drive` กดแล้ววางลิงก์ได้ทันที (เหมือนเว็บเก่า) · `⋯` เมนูแก้ไข/ดรอป/หยุดพัก
- call: ใส่/แก้ลิงก์ต้นทางและ Drive เป็น action ที่ **สมาชิกทำได้** (RPC) เพราะคนโหลดเป็นคนรู้ลิงก์ · ปุ่มเปิด/ก๊อปแบบเดียวกันใช้ในหน้าเรื่องใหม่ กำหนดการ ทุกเรื่อง
- mockup อ้างอิง: `.superpowers/brainstorm/*/content/theme-b-open.html` (ไม่ commit)

## 9. ย้ายข้อมูล

- สคริปต์ Node `tools/migrate/` login เป็น admin (ผู้ใช้พิมพ์รหัสเอง) อ่าน `app_kv` (`appdata`, `split_next*`, `schedule_note`, `last_reset_week`) **อ่านอย่างเดียว** แล้ว upsert ตารางใหม่ตาม `legacy_id`
- แปลงชื่อคน → `people` (สร้างจาก teams.members + ชื่อที่พบในข้อมูล) ผูก user_id ภายหลังในหลังบ้าน
- สถานะสัปดาห์นี้ → `story_status` ของ week ปัจจุบัน
- trash/activity เดิม: ไม่ย้าย (call) — เก็บ JSON dump ไว้ใน backup
- รายงานผล: จำนวนต่อตาราง, ชื่อที่จับคู่ไม่ได้, รหัสซ้ำ
- รันซ้ำได้ระหว่างพัฒนา (ล้างตารางใหม่แล้วย้ายใหม่ทั้งชุด); วันสลับ: ทุกคนหยุดใช้เว็บเก่า → รันรอบสุดท้าย → สคริปต์ตั้ง flag `cutover_done` ใน DB แล้ว**ปฏิเสธรันอีก** (ย้ายทางเดียว ครั้งสุดท้าย ไม่ merge) → ใช้เว็บใหม่ เว็บเก่าไม่ถูกแก้โค้ด ผู้ใช้ตัดสินเองว่าจะปิดเมื่อไหร่ ของที่ใครเขียนในเว็บเก่าหลังสลับ = ไม่ย้าย (checklist วันสลับแจ้งทีม)
- บัญชีทีม/ledger ในเว็บเก่า: ไม่ย้าย (ข้อมูลใน live ว่าง) Apps Script/ชีตเดิมไม่เกี่ยวกับเว็บใหม่
- backup ใหม่: สคริปต์ Node login บัญชี `is_backup` dump ทุกตารางเป็น JSON รายวัน เขียน `backup_status` ผ่าน RPC

## 10. ลำดับงาน (phase)

1. **ฐาน:** repo, Vite app, login, schema คน/ทีม/สิทธิ์ + RLS + test RLS, หลังบ้าน ทีม/คน/สิทธิ์, deploy Pages
2. **งานหลัก:** stories + status + backlog + งานประจำ + ปฏิทิน + ลิงก์รายวัน + ทุกเรื่อง/LC
3. **เรื่องใหม่ + กำหนดการ** + รหัส/เลขรัน
4. **เงิน:** ค่าใช้จ่าย, เหรียญ, รายได้ + Excel
5. **ย้ายข้อมูล + backup ใหม่ + สลับเว็บ**
6. **รายงานย้อนหลัง** (หลังสลับ): ตอนที่ทำต่อคนต่อเดือน, เรื่องที่ดีเลย์/ข้ามบ่อย, ตอนค้างตามเวลา, ค่าเหรียญ/รายได้/กำไรตามเวลา — ข้อมูลเริ่มนับวันสลับ จาก `story_status` + `backlog_episodes` + audit log สิทธิ์: lead ทีมตัวเอง admin ทั้งหมด ส่วนตัวเลขเงินเฉพาะ lead+

แต่ละ phase deploy ให้ลองได้ (ข้อมูลทดสอบ/ข้อมูลย้ายมา) โดยไม่กระทบเว็บเก่า

## 11. ปล่อยให้ผู้สร้างตัดสิน

ชื่อ component/ไฟล์, หน้าตา/สี, library ย่อย (date-fns ฯลฯ), วิธี test RLS, รายละเอียด UX ฟอร์ม, การแบ่ง migration file
