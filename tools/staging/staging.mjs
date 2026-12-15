// Local staging site: the app on http://localhost:5173/team-hub/ against the local Supabase in Docker.
//   npm run staging         start Supabase if needed, then serve the app
//   npm run staging:reset   wipe the local DB back to seed.sql + extras.sql (test data only)
//   npm run test:db         pgTAP needs the bare seed: reset, run the tests, then restore staging data
// Never touches the hosted project: it refuses to run unless .env.local points at localhost.
import { spawnSync, spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '../..')
const run = (cmd, opts = {}) => spawnSync(cmd, { cwd: root, shell: true, encoding: 'utf8', ...opts })
const fail = (msg) => {
  console.error(`\n✗ ${msg}\n`)
  process.exit(1)
}

// 1. Only ever talk to a local Supabase.
let envUrl = ''
try {
  envUrl = /^VITE_SUPABASE_URL=(.*)$/m.exec(readFileSync(path.join(root, '.env.local'), 'utf8'))?.[1]?.trim() ?? ''
} catch {
  fail('ไม่พบไฟล์ .env.local')
}
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(envUrl)) {
  fail(`.env.local ไม่ได้ชี้ไปที่ Supabase ในเครื่อง (${envUrl || 'ว่าง'}) — หยุดเพื่อไม่ให้แตะข้อมูลจริง`)
}

// 2. Docker must be up.
if (run('docker info', { stdio: 'ignore' }).status !== 0) {
  fail('Docker ยังไม่เปิด — เปิด Docker Desktop รอจนขึ้นว่า running แล้วรันใหม่')
}

// 3. Start the local Supabase if it is not running.
if (run('npx supabase status', { stdio: 'ignore' }).status !== 0) {
  console.log('… กำลังเปิด Supabase ในเครื่อง (ครั้งแรกอาจนานหลายนาที)')
  if (run('npx supabase start', { stdio: 'inherit' }).status !== 0) fail('เปิด Supabase ไม่สำเร็จ')
}

const mode = process.argv[2]

// Local only: no --remote, so this can only hit the Docker database.
const resetBare = () => {
  if (run('npx supabase db reset --local', { stdio: 'inherit' }).status !== 0) fail('db reset ไม่สำเร็จ')
}
const addExtras = () => {
  const db = run('docker ps --filter name=supabase_db_ --format "{{.Names}}"').stdout.trim().split('\n')[0]
  if (!db) fail('หา container ฐานข้อมูลในเครื่องไม่เจอ')
  const sql = readFileSync(path.join(import.meta.dirname, 'extras.sql'))
  const r = run(`docker exec -i ${db} psql -U postgres -d postgres -q -v ON_ERROR_STOP=1`, { input: sql })
  if (r.status !== 0) fail(`ใส่บัญชีผู้ช่วยไม่สำเร็จ\n${r.stderr}`)
}

if (mode === 'reset') {
  console.log('… ล้างข้อมูลทดสอบกลับเป็นค่าเริ่มต้น')
  resetBare()
  addExtras()
  console.log('✓ รีเซ็ตแล้ว — รัน npm run staging เพื่อเปิดเว็บทดสอบ')
  process.exit(0)
}

if (mode === 'testdb') {
  resetBare()
  const status = run('npx supabase test db', { stdio: 'inherit' }).status ?? 1
  resetBare()
  addExtras()
  process.exit(status)
}

// 4. Serve the app.
console.log(`
  เว็บทดสอบ: http://localhost:5173/team-hub/
  บัญชีทดสอบ (รหัส test1234):
    admin@test.local    แอดมิน
    lead1@test.local    หัวหน้า ทีม1
    member1@test.local  สมาชิก ทีม1
    lead2@test.local    หัวหน้า ทีม2
    helper1@test.local  สมาชิก ทีม2 + ผู้ช่วย ทีม1 (ต้องรัน npm run staging:reset ก่อนครั้งแรก)
  ปิด: กด Ctrl+C
`)
const vite = spawn(`npx vite --port 5173 --strictPort${process.env.STAGING_NO_OPEN ? '' : ' --open'}`, { cwd: root, shell: true, stdio: 'inherit' })
vite.on('exit', (code) => process.exit(code ?? 0))
