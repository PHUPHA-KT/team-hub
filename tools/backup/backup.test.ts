import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { runBackup, type BackupIo } from './backup'
import { BACKUP_TABLES } from '../../src/lib/backup/dump'

const ENV = {
  SUPABASE_URL: 'http://x.test',
  SUPABASE_ANON_KEY: 'k',
  BACKUP_EMAIL: 'b@x.test',
  BACKUP_PASSWORD: 'pw',
  BACKUP_REPO_DIR: '/repo',
}

function setup(opts: { empty?: boolean; loginError?: boolean; failTable?: string; now?: string } = {}) {
  const files: Record<string, string> = { '/repo/team-hub/latest.json': 'OLD' }
  const writes: string[] = []
  const rpcs: { fn: string; args: unknown }[] = []
  const out: string[] = []
  const client = {
    auth: {
      signInWithPassword: () =>
        Promise.resolve({ error: opts.loginError ? { message: 'Invalid login' } : null }),
    },
    from: (table: string) => {
      const q = {
        select: () => q,
        order: () => q,
        range: () =>
          Promise.resolve(
            table === opts.failTable
              ? { data: null, error: { message: 'boom' } }
              : { data: opts.empty ? [] : table === 'stories' ? [{ id: 1 }, { id: 2 }] : table === 'coin_platforms' ? [{ key: 'a' }] : [], error: null },
          ),
      }
      return q
    },
    rpc: (fn: string, args: unknown) => (rpcs.push({ fn, args }), Promise.resolve({ data: null, error: null })),
  } as unknown as SupabaseClient
  const io: BackupIo = {
    connect: () => client,
    writeFile: (p, c) => (writes.push(p), (files[p] = c), Promise.resolve()),
    rename: (a, b) => ((files[b] = files[a]!), delete files[a], Promise.resolve()),
    mkdir: () => Promise.resolve(),
    print: (s) => void out.push(s),
    now: () => new Date(opts.now ?? '2026-12-03T05:00:00Z'),
  }
  return { io, files, writes, rpcs, out }
}

describe('runBackup', () => {
  it('writes latest + history and records counts', async () => {
    const t = setup()
    expect(await runBackup(ENV, t.io)).toBe(0)
    const latest = JSON.parse(t.files['/repo/team-hub/latest.json']!)
    expect(Object.keys(latest.tables)).toHaveLength(BACKUP_TABLES.length)
    expect(t.files['/repo/team-hub/history/2026/2026-12-03.json']).toBe(t.files['/repo/team-hub/latest.json'])
    expect(t.rpcs).toHaveLength(1)
    expect(t.rpcs[0]!.fn).toBe('record_backup')
    expect((t.rpcs[0]!.args as { p_counts: Record<string, number> }).p_counts.stories).toBe(2)
    expect(t.out.join('\n')).toMatch(/^OK /)
    expect(t.out.join('\n')).not.toContain('pw')
  })

  it('uses the Bangkok date for history', async () => {
    const t = setup({ now: '2026-12-31T17:30:00Z' })
    expect(await runBackup(ENV, t.io)).toBe(0)
    expect(t.files['/repo/team-hub/history/2027/2027-01-01.json']).toBeDefined()
  })

  it('login error: exit 1, nothing written, no rpc', async () => {
    const t = setup({ loginError: true })
    expect(await runBackup(ENV, t.io)).toBe(1)
    expect(t.writes).toHaveLength(0)
    expect(t.rpcs).toHaveLength(0)
    expect(t.out.join('\n')).toMatch(/^FAIL /)
  })

  it('dump failure: exit 1, latest.json untouched, no rpc', async () => {
    const t = setup({ failTable: 'income' })
    expect(await runBackup(ENV, t.io)).toBe(1)
    expect(t.files['/repo/team-hub/latest.json']).toBe('OLD')
    expect(t.writes).toHaveLength(0)
    expect(t.rpcs).toHaveLength(0)
  })

  it('empty dump (RLS hides everything): exit 1, nothing written, no rpc', async () => {
    const t = setup({ empty: true })
    expect(await runBackup(ENV, t.io)).toBe(1)
    expect(t.writes).toHaveLength(0)
    expect(t.rpcs).toHaveLength(0)
    expect(t.files['/repo/team-hub/latest.json']).toBe('OLD')
    expect(t.out.join('\n')).toContain('FAIL backup อ่านข้อมูลไม่ได้')
  })

  it('missing env: exit 1', async () => {
    const t = setup()
    expect(await runBackup({ ...ENV, BACKUP_REPO_DIR: '' }, t.io)).toBe(1)
    expect(t.writes).toHaveLength(0)
  })
})
