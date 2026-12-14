# Backup รายวันของ team-hub

สคริปต์นี้ดึงข้อมูลทุกตาราง (ยกเว้น `audit_log`) จาก Supabase แล้วเขียนลง repo backup แบบ private ที่มีอยู่แล้ว ใต้โฟลเดอร์ `team-hub/`

- `team-hub/latest.json` — ข้อมูลล่าสุด
- `team-hub/history/YYYY/YYYY-MM-DD.json` — สำเนารายวัน (วันที่ตามเวลาไทย)

ใช้บัญชี Supabase ธรรมดาที่ถูกตั้งเป็น backup (อ่านอย่างเดียวผ่าน RLS) **ไม่ใช้ service_role** ถ้า backup ล้มเหลวสคริปต์จะไม่เขียนทับไฟล์เดิมและไม่แจ้งว่าสำเร็จ หน้าเว็บจึงขึ้นแถบเตือนเมื่อ backup เก่าเกิน 36 ชั่วโมง

## ตั้งค่า (ครั้งเดียว)

### 1. สร้างบัญชี backup

Supabase Dashboard → Authentication → Users → **Add user**
- อีเมลอะไรก็ได้ที่ไม่ซ้ำ รหัสผ่านยาวสุ่ม
- ติ๊ก **Auto Confirm User**

### 2. ตั้งเป็นบัญชี backup

เข้าเว็บด้วยแอดมิน → หลังบ้าน › บัญชี → หาบัญชีที่เพิ่งสร้าง → ตั้งเป็น **backup**

### 3. ใส่ค่าใน `backup.env`

```powershell
Copy-Item tools\backup\backup.env.example tools\backup\backup.env
notepad tools\backup\backup.env
```

| ชื่อ | ค่า |
|---|---|
| `SUPABASE_URL` | URL ของโปรเจกต์ Supabase |
| `SUPABASE_ANON_KEY` | anon key |
| `BACKUP_EMAIL` | อีเมลบัญชี backup |
| `BACKUP_PASSWORD` | รหัสผ่านบัญชี backup |
| `BACKUP_REPO_DIR` | โฟลเดอร์ของ repo backup บนเครื่องนี้ |

ไฟล์นี้ถูก gitignore ไว้แล้ว ห้าม commit

### 4. ลองรันด้วยมือ

```powershell
powershell -ExecutionPolicy Bypass -File tools\backup\run-backup.ps1
```

ดูผลใน `tools\backup\backup.log` ต้องขึ้นบรรทัด `OK ...` และมีไฟล์ใน `<BACKUP_REPO_DIR>\team-hub\` ถ้าผิดพลาดจะมีแจ้งเตือนบน Windows

### 5. ตั้งเวลารันทุกวัน (Task Scheduler)

ให้ผู้ใช้เป็นคนรันคำสั่งนี้เอง (หรือสั่ง Claude หลังตอบตกลงแล้วเท่านั้น) แก้ `<path-to-team-hub>` เป็นโฟลเดอร์โปรเจกต์จริง

```powershell
$action = New-ScheduledTaskAction -Execute 'powershell.exe' `
  -Argument '-NoProfile -ExecutionPolicy Bypass -File "<path-to-team-hub>\tools\backup\run-backup.ps1"'
$trigger = New-ScheduledTaskTrigger -Daily -At 12:00
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName 'team-hub backup' -Action $action -Trigger $trigger -Settings $settings `
  -Description 'Daily backup of the team-hub database'
```

- รันทุกวัน 12:00 และถ้าเครื่องปิดอยู่จะรันตอนเปิดเครื่องครั้งถัดไป (`-StartWhenAvailable`)
- ยกเลิก: `Unregister-ScheduledTask -TaskName 'team-hub backup' -Confirm:$false`

## กู้คืน

เปิด `team-hub/latest.json` (หรือไฟล์ของวันที่ต้องการใน `history/`) ใน repo backup ข้อมูลเป็น `{ backed_up_at, tables: { <ตาราง>: [แถว] } }`

## ความปลอดภัย

- repo backup ต้องเป็น **private** เพราะมีข้อมูลจริงของทีม
- สคริปต์อ่านอย่างเดียว ยกเว้นเรียก `record_backup` เพื่อบันทึกเวลาและจำนวนแถว
