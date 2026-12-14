# Production setup (Supabase project `ksidfxawxogrrjlcdgcs`)

เอกสารนี้ให้ **ผู้ใช้เป็นคนรันเอง** ตามลำดับ ห้ามข้ามขั้น

## ข้อห้าม (อ่านก่อนเริ่ม)

> **ห้ามรัน `npx supabase config push`**
> config ในเครื่องมี `enable_signup = true` และ `site_url` เป็น localhost — จะเปลี่ยน auth ของ production และเปิดให้ใครก็สมัครได้

> **ห้ามรัน `npx supabase db reset --linked` และ `npx supabase db push --include-seed`**
> seed มีรหัสผ่านทดสอบที่เป็นสาธารณะ (`seed.sql` มีตัวกันไว้อีกชั้น คือปฏิเสธถ้า DB ไม่ว่าง แต่อย่าพึ่งมัน)

> **เช็คใน Dashboard → Authentication → Sign In / Providers** ว่า **"Allow new users to sign up" ปิดอยู่**

ห้ามวาง DB password ลงในแชท พิมพ์เฉพาะใน terminal ของคุณเอง

## ขั้นที่ 0: Pre-flight (read-only)

เปิด Dashboard → SQL Editor แล้วรันคำสั่งนี้ (อ่านอย่างเดียว ไม่แก้อะไร) เพื่อดูว่ามี object ชื่อชนกับของเราอยู่แล้วหรือไม่

```sql
select 'table' as kind, c.relname as name
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('r','p','v','m')
  and c.relname in ('profiles','people','teams','team_members','user_prefs','audit_log')
union all
select 'function', p.proname
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('is_admin','is_backup','my_person_id','team_role','is_lead_of',
    'is_in_team','is_lead_anywhere','lead_can_edit_person','lead_can_add_member',
    'guard_people','guard_people_insert','guard_profiles','guard_teams',
    'guard_team_members','audit_row','handle_new_user','admin_list_accounts',
    'admin_link_account')
union all
select 'trigger on auth.users', tgname
from pg_trigger
where tgrelid = 'auth.users'::regclass and not tgisinternal;
```

ผลที่คาดหวัง: **0 rows**
ถ้าไม่ใช่ 0 → **หยุด** แล้วบอก Claude ก่อน อย่ารันขั้นต่อไป

## ขั้นที่ 1: Login Supabase CLI

```bash
npx supabase login
```

## ขั้นที่ 2: Link project

```bash
npx supabase link --project-ref ksidfxawxogrrjlcdgcs
```

ระบบจะถาม DB password ให้พิมพ์เองใน terminal (อย่าส่งให้ใครหรือวางในแชท)

## ขั้นที่ 3: Dry run

```bash
npx supabase db push --remote --dry-run
```

รายการต้องมี **เฉพาะ 3 ไฟล์นี้** และไม่มีอย่างอื่น:

- `20261214000100_core.sql`
- `20261214000200_rls.sql`
- `20261214000300_audit_admin_rpc.sql`

ถ้ามีไฟล์อื่น หรือมีอะไรแตะ `app_kv*` → หยุด แล้วบอก Claude

## ขั้นที่ 4: Push migrations

```bash
npx supabase db push --remote
```

## ขั้นที่ 5: ตั้งตัวเองเป็น admin

Dashboard → SQL Editor (แทน `<อีเมลของคุณ>` ด้วยอีเมลจริงของคุณ ห้าม commit อีเมลนี้ลง repo):

```sql
update public.profiles set is_admin = true where user_id = (select id from auth.users where email = '<อีเมลของคุณ>');
```

ต้องได้ผล `1 row` ถ้าได้ 0 แปลว่าอีเมลไม่ตรงหรือยังไม่เคย login (profile สร้างตอนสมัคร/มี user)

## ขั้นที่ 6: ทดสอบ

1. เปิด https://phupha-kt.github.io/team-hub/ แล้ว login ด้วยบัญชีของคุณเอง
2. เข้า ⚙ หลังบ้าน → บัญชี ต้องเห็นรายชื่อบัญชี
3. เปิด https://phupha-kt.github.io/WEB_teamSec/ ยืนยันว่าเว็บเก่ายังใช้งานได้ปกติ

## ถ้ามีปัญหา

- object ใหม่ทั้งหมดเป็นแบบ additive (เพิ่มอย่างเดียว ไม่แก้ของเดิม)
- เว็บเก่าใช้เฉพาะ `app_kv*` ซึ่ง migration นี้ไม่แตะ
- ถ้าต้อง rollback = ลบ object ใหม่ทิ้ง

### Rollback SQL (ใช้เมื่อจำเป็นเท่านั้น)

ลบข้อมูลทั้งหมดใน 6 ตารางนี้ถาวร รันใน Dashboard → SQL Editor ตามลำดับนี้ (reverse dependency):

```sql
drop trigger if exists on_auth_user_created on auth.users;

drop function if exists public.admin_link_account(uuid, uuid);
drop function if exists public.admin_list_accounts();

drop table if exists public.audit_log cascade;
drop table if exists public.user_prefs cascade;
drop table if exists public.team_members cascade;
drop table if exists public.teams cascade;
drop table if exists public.people cascade;
drop table if exists public.profiles cascade;

drop function if exists public.audit_row() cascade;
drop function if exists public.guard_team_members() cascade;
drop function if exists public.guard_teams() cascade;
drop function if exists public.guard_people_insert() cascade;
drop function if exists public.guard_people() cascade;
drop function if exists public.guard_profiles() cascade;
drop function if exists public.lead_can_add_member(uuid, uuid) cascade;
drop function if exists public.lead_can_edit_person(uuid) cascade;
drop function if exists public.handle_new_user() cascade;
drop function if exists public.is_lead_anywhere() cascade;
drop function if exists public.is_in_team(uuid) cascade;
drop function if exists public.is_lead_of(uuid) cascade;
drop function if exists public.team_role(uuid) cascade;
drop function if exists public.my_person_id() cascade;
drop function if exists public.is_backup() cascade;
drop function if exists public.is_admin() cascade;
```

หลัง rollback ต้องลบ record ของ 3 migration ออกจาก `supabase_migrations.schema_migrations` ด้วยถ้าจะ push ใหม่ — ปรึกษา Claude ก่อน
