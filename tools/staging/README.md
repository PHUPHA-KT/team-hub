# เว็บทดสอบในเครื่อง

เว็บทดสอบใช้ Supabase ที่รันใน Docker บนเครื่องนี้ ข้อมูลเป็นข้อมูลทดสอบทั้งหมด ไม่เกี่ยวกับเว็บจริง

## ใช้งาน

1. เปิด Docker Desktop รอจนขึ้นว่า running
2. เปิด PowerShell ในโฟลเดอร์ `team-hub` แล้วรัน `npm run staging`
3. เบราว์เซอร์จะเปิด http://localhost:5173/team-hub/ ให้เอง
4. ปิด: กด Ctrl+C ในหน้าต่าง PowerShell

ครั้งแรก (หรืออยากล้างข้อมูลกลับเป็นค่าเริ่มต้น) รัน `npm run staging:reset` ก่อน

## บัญชีทดสอบ (รหัส `test1234` ทุกบัญชี)

| อีเมล | บทบาท |
|---|---|
| admin@test.local | แอดมิน |
| lead1@test.local | หัวหน้า ทีม1 |
| member1@test.local | สมาชิก ทีม1 |
| lead2@test.local | หัวหน้า ทีม2 |
| helper1@test.local | สมาชิก ทีม2 + ผู้ช่วย ทีม1 |

## ลำดับงานใหม่

1. Claude ทำงานใน branch แล้วบอกว่าพร้อมลอง
2. รัน `npm run staging` แล้วกดลองเอง
3. โอเค → บอก Claude ให้ merge push deploy (ถ้ามี migration ค่อยรัน `npx supabase db push --remote`)

## หมายเหตุ

- สคริปต์จะไม่ทำงานถ้า `.env.local` ไม่ได้ชี้ไปที่ Supabase ในเครื่อง กันแตะข้อมูลจริง
- `npm run test:db` (เทสต์ฐานข้อมูล) จะล้างข้อมูลทดสอบกลับเป็นค่าเริ่มต้นทุกครั้ง
- ข้อมูลทดสอบอยู่ใน `supabase/seed.sql` และ `tools/staging/extras.sql`
