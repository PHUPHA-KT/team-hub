import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { dbClientConfig, runCli, type CliIo } from './cli'

const SAMPLE = JSON.stringify({
  keys: {
    appdata: { value: { teams: [{ id: 1, name: 'ทีมหนึ่ง', members: ['คนเอ'] }], recurring_stories: [{ id: 'r_ex1', code: '18-101', day: 'จันทร์', person: 'คนเอ' }] } },
    split_next: { value: '1' },
  },
})

type Rpc = { fn: string; args: unknown }
function setup(answers: string[], rpcResult: { data?: unknown; error?: { message: string } | null } = { data: { counts: { stories: 1 }, linkSuggestions: [] } }) {
  const out: string[] = []
  const files: Record<string, string> = { 'in.json': SAMPLE }
  const prompts: { q: string; hidden?: boolean }[] = []
  const rpcs: Rpc[] = []
  const connects: string[] = []
  const client = {
    auth: { signInWithPassword: () => Promise.resolve({ error: null }) },
    rpc: (fn: string, args: unknown) => (rpcs.push({ fn, args }), Promise.resolve({ data: rpcResult.data ?? null, error: rpcResult.error ?? null })),
  } as unknown as SupabaseClient
  const io: CliIo = {
    readFile: (p) => Promise.resolve(files[p] ?? Promise.reject(new Error('ENOENT ' + p)) as never),
    writeFile: (p, c) => ((files[p] = c), Promise.resolve()),
    prompt: (q, hidden) => (prompts.push({ q, hidden }), Promise.resolve(answers.shift() ?? '')),
    print: (s) => void out.push(s),
    connect: (url) => (connects.push(url), client),
    now: () => new Date('2026-12-03T05:00:00Z'),
    env: { NEW_URL: 'http://new.test', NEW_ANON_KEY: 'k' },
  }
  return { io, out, files, prompts, rpcs, connects }
}

describe('plan', () => {
  it('prints the report, writes plan-report.txt and never connects', async () => {
    const t = setup([])
    expect(await runCli(['plan', 'in.json'], t.io)).toBe(0)
    expect(t.files['tools/migrate/.data/plan-report.txt']).toContain('จำนวนที่จะนำเข้า')
    expect(t.out.join('\n')).toContain('stories: 1')
    expect(t.connects).toEqual([])
  })
})

describe('import', () => {
  it('answer no -> no RPC, exit 1', async () => {
    const t = setup(['admin@x.test', 'pw', 'no'])
    expect(await runCli(['import', 'in.json'], t.io)).toBe(1)
    expect(t.rpcs).toEqual([])
  })
  it('prompts the password hidden', async () => {
    const t = setup(['admin@x.test', 'pw', 'no'])
    await runCli(['import', 'in.json'], t.io)
    const pw = t.prompts.find((p) => /password|รหัส/i.test(p.q))
    expect(pw?.hidden).toBe(true)
  })
  it('--final with yes (not CUTOVER) -> no RPC', async () => {
    const t = setup(['admin@x.test', 'pw', 'yes', 'yes'])
    expect(await runCli(['import', 'in.json', '--final'], t.io)).toBe(1)
    expect(t.rpcs).toEqual([])
  })
  it('--final with CUTOVER -> rpc with p_final true', async () => {
    const t = setup(['admin@x.test', 'pw', 'yes', 'CUTOVER'])
    expect(await runCli(['import', 'in.json', '--final'], t.io)).toBe(0)
    expect(t.rpcs).toHaveLength(1)
    expect(t.rpcs[0].fn).toBe('import_legacy')
    const a = t.rpcs[0].args as { p: { version: number }; p_final: boolean }
    expect(a.p_final).toBe(true)
    expect(a.p.version).toBe(1)
  })
  it('plain import sends p_final false', async () => {
    const t = setup(['admin@x.test', 'pw', 'yes'])
    expect(await runCli(['import', 'in.json'], t.io)).toBe(0)
    expect((t.rpcs[0].args as { p_final: boolean }).p_final).toBe(false)
  })
  it('prints the cutover error and exits 1', async () => {
    const t = setup(['admin@x.test', 'pw', 'yes', 'CUTOVER'], { error: { message: 'ย้ายข้อมูลครั้งสุดท้ายไปแล้ว รันซ้ำไม่ได้' } })
    expect(await runCli(['import', 'in.json', '--final'], t.io)).toBe(1)
    expect(t.out.join('\n')).toContain('ย้ายข้อมูลครั้งสุดท้ายไปแล้ว')
  })
  it('prints counts and link suggestions', async () => {
    const t = setup(['admin@x.test', 'pw', 'yes'], {
      data: { counts: { stories: 2, people: 3 }, linkSuggestions: [{ personName: 'คนเอ', email: 'a@x.test' }] },
    })
    expect(await runCli(['import', 'in.json'], t.io)).toBe(0)
    const text = t.out.join('\n')
    expect(text).toContain('stories: 2')
    expect(text).toContain('บัญชีที่น่าจะเป็นคนเดียวกัน (ไปผูกเองในหลังบ้าน › บัญชี):')
    expect(text).toContain('- คนเอ ↔ a@x.test')
  })
  it('omits the suggestions section when empty', async () => {
    const t = setup(['admin@x.test', 'pw', 'yes'])
    await runCli(['import', 'in.json'], t.io)
    expect(t.out.join('\n')).not.toContain('บัญชีที่น่าจะเป็นคนเดียวกัน')
  })
})

describe('fetch', () => {
  it('writes legacy-raw.json and never prints the password', async () => {
    const t = setup(['a@x.test', 'secret-pw'])
    t.io.env = { LEGACY_URL: 'http://old.test', LEGACY_ANON_KEY: 'k' }
    const chain = { select: () => chain, eq: () => chain, order: () => chain, range: () => Promise.resolve({ data: [{ key: 'appdata', value: '{}', updated_at: null }], error: null }) }
    const client = { auth: { signInWithPassword: () => Promise.resolve({ error: null }) }, from: () => chain } as unknown as SupabaseClient
    t.io.connect = () => client
    expect(await runCli(['fetch'], t.io)).toBe(0)
    expect(t.files['tools/migrate/.data/legacy-raw.json']).toContain('appdata')
    expect(t.out.join('\n')).not.toContain('secret-pw')
  })
})

describe('accounts', () => {
  type Call = { db: string; sql: string }
  function dbSetup(answers: string[], env: Record<string, string | undefined> = { OLD_DB_URL: 'postgres://old.test/x', NEW_DB_URL: 'postgres://new.test/y' }) {
    const t = setup(answers)
    const calls: Call[] = []
    const opened: { db: string; readOnly: boolean }[] = []
    t.io.processEnv = env
    t.io.env = { ...t.io.env, OLD_DB_URL: 'from-file-old', NEW_DB_URL: 'from-file-new' }
    t.io.connectDb = (url, opts) => {
      const db = url.includes('old') ? 'old' : 'new'
      opened.push({ db, readOnly: opts.readOnly })
      return Promise.resolve({
        query: (sql: string) => {
          calls.push({ db, sql })
          if (db === 'old' && /from auth\.users/.test(sql)) return Promise.resolve({ rows: [{ j: { id: 'u1', email: 'a@example.test' } }] })
          if (/information_schema/.test(sql)) return Promise.resolve({ rows: [{ column_name: 'id' }] })
          return Promise.resolve({ rows: [] })
        },
      })
    }
    return { ...t, calls, opened }
  }
  const wrote = (calls: Call[]) => calls.some((c) => c.db === 'new' && /^\s*insert/i.test(c.sql))

  it('without --write lists emails and counts, writes nothing', async () => {
    const t = dbSetup([])
    expect(await runCli(['accounts'], t.io)).toBe(0)
    expect(t.out.join('\n')).toContain('a@example.test')
    expect(wrote(t.calls)).toBe(false)
    expect(t.prompts).toEqual([])
  })
  it('--write with a non-yes answer -> exit 1, no insert', async () => {
    const t = dbSetup(['no'])
    expect(await runCli(['accounts', '--write'], t.io)).toBe(1)
    expect(t.prompts[0].q).toContain('พิมพ์ yes เพื่อคัดลอกบัญชี')
    expect(wrote(t.calls)).toBe(false)
  })
  it('--write with yes inserts', async () => {
    const t = dbSetup(['yes'])
    expect(await runCli(['accounts', '--write'], t.io)).toBe(0)
    expect(wrote(t.calls)).toBe(true)
  })
  it('reads URLs from the process env only and never prints them', async () => {
    const missing = dbSetup([], {})
    expect(await runCli(['accounts'], missing.io)).toBe(1)
    const t = dbSetup([])
    await runCli(['accounts'], t.io)
    expect(t.out.join('\n')).not.toContain('postgres://')
    expect(t.prompts).toEqual([])
  })
  it('asks for unset URLs with a hidden prompt and never prints them', async () => {
    const t = dbSetup(['postgres://old.test/secret', 'postgres://new.test/secret'], {})
    expect(await runCli(['accounts'], t.io)).toBe(0)
    expect(t.prompts.map((p) => [p.q.split(' ')[0], p.hidden])).toEqual([['OLD_DB_URL', true], ['NEW_DB_URL', true]])
    expect(t.opened).toHaveLength(2)
    expect(t.out.join('\n')).not.toMatch(/postgres:|secret/)
  })
  it('opens the old DB read-only and the new one writable', async () => {
    const t = dbSetup([])
    await runCli(['accounts'], t.io)
    expect(t.opened).toEqual([{ db: 'old', readOnly: true }, { db: 'new', readOnly: false }])
  })
  it('a failing DB -> exit 1', async () => {
    const t = dbSetup(['yes'])
    t.io.connectDb = () => Promise.reject(new Error('เชื่อมต่อไม่ได้'))
    expect(await runCli(['accounts'], t.io)).toBe(1)
  })
})

describe('dbClientConfig', () => {
  it('sets ssl on both clients and read-only only on the old one', () => {
    const o = dbClientConfig('postgres://old.test/x', { readOnly: true })
    const n = dbClientConfig('postgres://new.test/y', { readOnly: false })
    expect(o.ssl).toEqual({ rejectUnauthorized: false })
    expect(n.ssl).toEqual({ rejectUnauthorized: false })
    expect(o).toMatchObject({ options: '-c default_transaction_read_only=on' })
    expect(n).not.toHaveProperty('options')
  })
})

describe('TEAM_MAP', () => {
  const withCard = (t: ReturnType<typeof setup>) => {
    t.files['in.json'] = JSON.stringify({
      keys: { appdata: { value: { teams: [{ id: 1, name: 'ทีมหนึ่ง', members: ['คนเอ'] }], recurring_stories: [{ id: 'r9', code: '18-109', day: 'จันทร์', team: 2 }] } }, split_next: { value: '1' } },
    })
  }
  it('is read from env and passed into the payload', async () => {
    const t = setup(['a@example.test', 'pw', 'yes'])
    withCard(t)
    t.io.env = { ...t.io.env, TEAM_MAP: '2:ทีม 2' }
    expect(await runCli(['import', 'in.json'], t.io)).toBe(0)
    const p = (t.rpcs[0]!.args as { p: { stories: { teamLegacyId: string }[]; teamAliases: unknown[] } }).p
    expect(p.stories[0]!.teamLegacyId).toBe('alias:ทีม 2')
    expect(p.teamAliases).toEqual([{ legacyId: 'alias:ทีม 2', name: 'ทีม 2' }])
    expect(t.out.join('\n')).toContain('2 -> ทีม 2 (1 รายการ)')
  })
  it('malformed -> exit 1 before anything happens', async () => {
    const t = setup(['a@example.test', 'pw', 'yes'])
    t.io.env = { ...t.io.env, TEAM_MAP: '2' }
    expect(await runCli(['import', 'in.json'], t.io)).toBe(1)
    expect(t.out.join('\n')).toContain('TEAM_MAP')
    expect(t.rpcs).toEqual([])
    expect(t.connects).toEqual([])
    expect(t.prompts).toEqual([])
    expect(Object.keys(t.files)).toEqual(['in.json'])
  })
})
