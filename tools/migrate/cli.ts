import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { pathToFileURL } from 'node:url'
import { copyAccounts, type Queryable } from './accounts'
import { fetchLegacy } from './legacy'
import { ask } from './prompt'
import { parseSource } from './source'
import { buildPayload, formatReport } from './transform'
import { parseTeamMap } from './transform/teammap'

export type CliIo = {
  readFile(path: string): Promise<string>
  writeFile(path: string, content: string): Promise<void>
  prompt(q: string, hidden?: boolean): Promise<string>
  print(s: string): void
  connect(url: string, anonKey: string): SupabaseClient
  now(): Date
  env?: Record<string, string | undefined>
  /** The real process environment (never merged with tools/migrate/.env); DB URLs are read from here only. */
  processEnv?: Record<string, string | undefined>
  /** `readOnly` forces the session read-only (the old database is never written). */
  connectDb?(url: string, opts: { readOnly: boolean }): Promise<Queryable & { end?(): Promise<void> }>
}

const DATA_DIR = 'tools/migrate/.data'
const RAW_FILE = `${DATA_DIR}/legacy-raw.json`
const REPORT_FILE = `${DATA_DIR}/plan-report.txt`

type RpcResult = { counts?: Record<string, number>; linkSuggestions?: { personName: string; email: string }[] }

async function signIn(io: CliIo, urlKey: string, anonKey: string, who: string): Promise<SupabaseClient | null> {
  const url = io.env?.[urlKey]
  const key = io.env?.[anonKey]
  if (!url || !key) {
    io.print(`ไม่พบ ${urlKey} / ${anonKey} (ตั้งใน tools/migrate/.env)`)
    return null
  }
  const email = (await io.prompt(`อีเมล${who}: `)).trim()
  const password = await io.prompt('รหัสผ่าน: ', true)
  const client = io.connect(url, key)
  const { error } = await client.auth.signInWithPassword({ email, password })
  if (error) {
    io.print(`เข้าสู่ระบบไม่สำเร็จ: ${error.message}`)
    return null
  }
  return client
}

async function plan(io: CliIo, file: string, teamMap: Record<string, string>): Promise<{ payload: ReturnType<typeof buildPayload>['payload']; text: string }> {
  const src = parseSource(JSON.parse(await io.readFile(file)) as unknown)
  const { payload, report } = buildPayload(src, io.now(), { teamMap })
  const text = formatReport(report)
  await io.writeFile(REPORT_FILE, text)
  io.print(text)
  return { payload, text }
}

/** Connection settings for `pg.Client`: TLS always on (password hashes travel over this link); the old DB is read-only. */
export function dbClientConfig(url: string, opts: { readOnly: boolean }) {
  return {
    connectionString: url,
    ssl: { rejectUnauthorized: false },
    ...(opts.readOnly ? { options: '-c default_transaction_read_only=on' } : {}),
  }
}

/** DB URLs come from the real process env, else a hidden prompt. Never printed, never read from files. */
async function dbUrl(io: CliIo, name: 'OLD_DB_URL' | 'NEW_DB_URL'): Promise<string> {
  return io.processEnv?.[name] || (await io.prompt(`${name} (พิมพ์แล้วจะไม่แสดง): `, true)).trim()
}

async function accounts(io: CliIo, write: boolean): Promise<number> {
  if (!io.connectDb) {
    io.print('เชื่อมต่อฐานข้อมูลไม่ได้')
    return 1
  }
  const oldUrl = await dbUrl(io, 'OLD_DB_URL')
  const newUrl = await dbUrl(io, 'NEW_DB_URL')
  if (!oldUrl || !newUrl) {
    io.print('ต้องมี OLD_DB_URL และ NEW_DB_URL (ตั้งในเทอร์มินัลของคุณเอง หรือพิมพ์ตอนถาม)')
    return 1
  }
  const oldDb = await io.connectDb(oldUrl, { readOnly: true })
  try {
    const newDb = await io.connectDb(newUrl, { readOnly: false })
    try {
      const plan = await copyAccounts(oldDb, newDb, { write: false })
      io.print(
        [
          `บัญชีที่จะคัดลอก (${plan.toCopy.length}):`,
          ...plan.toCopy.map((e) => `- ${e}`),
          `ข้าม เพราะมีในเว็บใหม่แล้ว (${plan.skippedExisting.length}):`,
          ...plan.skippedExisting.map((e) => `- ${e}`),
        ].join('\n'),
      )
      if (!write) {
        io.print('ยังไม่ได้คัดลอก (เพิ่ม --write เพื่อคัดลอกจริง)')
        return 0
      }
      if ((await io.prompt('พิมพ์ yes เพื่อคัดลอกบัญชี: ')).trim() !== 'yes') {
        io.print('ยกเลิก')
        return 1
      }
      const res = await copyAccounts(oldDb, newDb, { write: true })
      io.print(`คัดลอกแล้ว ${res.copied} บัญชี`)
      return 0
    } finally {
      await newDb.end?.()
    }
  } finally {
    await oldDb.end?.()
  }
}

export async function runCli(argv: string[], io: CliIo): Promise<number> {
  const [cmd, ...rest] = argv
  const final = rest.includes('--final')
  const file = rest.find((a) => !a.startsWith('--')) ?? RAW_FILE
  try {
    if (cmd === 'fetch') {
      const client = await signIn(io, 'LEGACY_URL', 'LEGACY_ANON_KEY', 'บัญชีเว็บเก่า')
      if (!client) return 1
      const raw = await fetchLegacy(client)
      await io.writeFile(RAW_FILE, JSON.stringify(raw, null, 2))
      io.print(`บันทึกแล้ว: ${RAW_FILE}`)
      return 0
    }
    const teamMap = cmd === 'plan' || cmd === 'import' ? parseTeamMap(io.env?.TEAM_MAP) : {}
    if (cmd === 'plan') {
      await plan(io, file, teamMap)
      return 0
    }
    if (cmd === 'import') {
      const { payload } = await plan(io, file, teamMap)
      const client = await signIn(io, 'NEW_URL', 'NEW_ANON_KEY', 'แอดมินเว็บใหม่')
      if (!client) return 1
      if ((await io.prompt('พิมพ์ yes เพื่อย้าย: ')).trim() !== 'yes') {
        io.print('ยกเลิก')
        return 1
      }
      if (final && (await io.prompt('พิมพ์ CUTOVER เพื่อย้ายครั้งสุดท้าย (รันซ้ำไม่ได้อีก): ')).trim() !== 'CUTOVER') {
        io.print('ยกเลิก')
        return 1
      }
      const { data, error } = await client.rpc('import_legacy', { p: payload, p_final: final })
      if (error) {
        io.print(error.message)
        return 1
      }
      const res = (data ?? {}) as RpcResult
      io.print(['ย้ายข้อมูลแล้ว', ...Object.entries(res.counts ?? {}).map(([k, v]) => `  ${k}: ${v}`)].join('\n'))
      const sugg = res.linkSuggestions ?? []
      if (sugg.length) io.print(['บัญชีที่น่าจะเป็นคนเดียวกัน (ไปผูกเองในหลังบ้าน › บัญชี):', ...sugg.map((s) => `- ${s.personName} ↔ ${s.email}`)].join('\n'))
      return 0
    }
    if (cmd === 'accounts') return await accounts(io, rest.includes('--write'))
    io.print('ใช้: migrate fetch | plan [file] | import [file] [--final] | accounts [--write]')
    return 1
  } catch (e) {
    io.print(e instanceof Error ? e.message : String(e))
    return 1
  }
}

async function loadEnv(): Promise<Record<string, string | undefined>> {
  const env: Record<string, string | undefined> = { ...process.env }
  try {
    for (const line of (await readFile('tools/migrate/.env', 'utf8')).split(/\r?\n/)) {
      const m = /^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/.exec(line)
      if (m && m[2] !== '') env[m[1]] ??= m[2].replace(/^["']|["']$/g, '')
    }
  } catch {
    /* no .env file */
  }
  return env
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const io: CliIo = {
    readFile: (p) => readFile(p, 'utf8'),
    writeFile: async (p, c) => {
      await mkdir(dirname(p), { recursive: true })
      await writeFile(p, c, 'utf8')
    },
    prompt: ask,
    print: (s) => console.log(s),
    connect: (url, key) => createClient(url, key, { auth: { persistSession: false } }),
    now: () => new Date(),
    env: await loadEnv(),
    processEnv: process.env,
    connectDb: async (url, opts) => {
      const { default: pg } = await import('pg')
      const c = new pg.Client(dbClientConfig(url, opts))
      await c.connect()
      return c
    },
  }
  process.exitCode = await runCli(process.argv.slice(2), io)
}
