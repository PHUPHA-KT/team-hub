import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { runCli, type CliIo } from './cli'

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
