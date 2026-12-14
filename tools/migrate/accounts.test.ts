import { describe, expect, it } from 'vitest'
import { copyAccounts, type Queryable } from './accounts'

type Call = { sql: string; params?: unknown[] }

const OLD_USERS = [
  { id: 'u1', email: 'a@example.test', created_at: '2026-01-01T00:00:00.123456+00:00', confirmed_at_plain: 'x' },
  { id: 'u2', email: 'b@example.test', created_at: '2026-01-02T00:00:00+00:00', confirmed_at_plain: 'x' },
]
const OLD_IDENTITIES = [
  { id: 'i1', user_id: 'u1', provider: 'email' },
  { id: 'i2', user_id: 'u2', provider: 'email' },
]

function fakeOld() {
  const calls: Call[] = []
  const db: Queryable = {
    query: (sql, params) => {
      calls.push({ sql, params })
      if (/from auth\.users/.test(sql)) return Promise.resolve({ rows: OLD_USERS.map((j) => ({ j })) })
      if (/from auth\.identities/.test(sql)) return Promise.resolve({ rows: OLD_IDENTITIES.map((j) => ({ j })) })
      return Promise.resolve({ rows: [] })
    },
  }
  return { db, calls }
}

function fakeNew(opts: { failOn?: RegExp } = {}) {
  const calls: Call[] = []
  const db: Queryable = {
    query: (sql, params) => {
      calls.push({ sql, params })
      if (opts.failOn?.test(sql)) return Promise.reject(new Error('boom'))
      if (/select id, email from auth\.users/.test(sql)) return Promise.resolve({ rows: [{ id: 'x9', email: 'B@example.test' }] })
      if (/information_schema\.columns/.test(sql)) {
        const table = params?.[0]
        // 'email' is a generated column on identities; 'confirmed_at' on users
        const cols = table === 'users' ? ['id', 'email', 'confirmed_at_plain'] : ['id', 'user_id', 'provider']
        return Promise.resolve({ rows: cols.map((column_name) => ({ column_name })) })
      }
      return Promise.resolve({ rows: [] })
    },
  }
  return { db, calls }
}

const inserts = (calls: Call[]) => calls.filter((c) => /^\s*insert/i.test(c.sql))

describe('copyAccounts', () => {
  it('skips users whose email already exists under another id', async () => {
    const r = await copyAccounts(fakeOld().db, fakeNew().db, { write: false })
    expect(r.toCopy).toEqual(['a@example.test'])
    expect(r.skippedExisting).toEqual(['b@example.test'])
    expect(r.copied).toBe(0)
  })

  it('skips users whose id already exists', async () => {
    const n = fakeNew()
    const q = n.db.query
    n.db.query = (sql, p) => (/select id, email from auth\.users/.test(sql) ? Promise.resolve({ rows: [{ id: 'u1', email: 'other@example.test' }] }) : q(sql, p))
    const r = await copyAccounts(fakeOld().db, n.db, { write: false })
    expect(r.toCopy).toEqual(['b@example.test'])
    expect(r.skippedExisting).toEqual(['a@example.test'])
  })

  it('write:false sends no insert and no transaction to the new DB', async () => {
    const n = fakeNew()
    await copyAccounts(fakeOld().db, n.db, { write: false })
    expect(inserts(n.calls)).toEqual([])
    expect(n.calls.some((c) => /begin|commit/i.test(c.sql))).toBe(false)
  })

  it('write:true inserts user + identity of u1 only, inside begin/commit', async () => {
    const n = fakeNew()
    const r = await copyAccounts(fakeOld().db, n.db, { write: true })
    expect(r.copied).toBe(1)
    const sqls = n.calls.map((c) => c.sql.trim())
    const begin = sqls.indexOf('begin')
    const commit = sqls.indexOf('commit')
    const ins = inserts(n.calls)
    expect(ins).toHaveLength(2)
    expect(ins[0].sql).toContain('auth.users')
    expect(ins[1].sql).toContain('auth.identities')
    expect(JSON.parse(String(ins[0].params?.[0])).id).toBe('u1')
    expect(JSON.parse(String(ins[1].params?.[0])).id).toBe('i1')
    expect(begin).toBeGreaterThan(-1)
    expect(commit).toBe(sqls.length - 1)
    expect(sqls.indexOf(ins[0].sql.trim())).toBeGreaterThan(begin)
    expect(sqls).not.toContain('rollback')
    expect(sqls.some((s) => /profiles/.test(s))).toBe(false)
  })

  it('rolls back and rethrows when an insert fails', async () => {
    const n = fakeNew({ failOn: /insert into auth\.identities/ })
    await expect(copyAccounts(fakeOld().db, n.db, { write: true })).rejects.toThrow('boom')
    const sqls = n.calls.map((c) => c.sql.trim())
    expect(sqls).toContain('rollback')
    expect(sqls).not.toContain('commit')
  })

  it('sends only select statements to the old DB (even with write)', async () => {
    const o = fakeOld()
    await copyAccounts(o.db, fakeNew().db, { write: true })
    expect(o.calls.length).toBeGreaterThan(0)
    for (const c of o.calls) expect(c.sql.trim()).toMatch(/^select\b/i)
  })

  it('uses only non-generated columns from information_schema in the insert', async () => {
    const n = fakeNew()
    await copyAccounts(fakeOld().db, n.db, { write: true })
    const colQ = n.calls.find((c) => /information_schema\.columns/.test(c.sql))
    expect(colQ?.sql).toMatch(/is_generated\s*=\s*'NEVER'/)
    expect(colQ?.sql).toMatch(/identity_generation/)
    const [u, i] = inserts(n.calls)
    expect(u.sql).toContain('("id", "email", "confirmed_at_plain")')
    expect(i.sql).toContain('("id", "user_id", "provider")')
    expect(i.sql).not.toContain('"email"')
  })

  it('leaves out target columns the source row lacks (no explicit NULL)', async () => {
    const o = fakeOld()
    const q = o.db.query
    o.db.query = (sql, p) =>
      /from auth\.users/.test(sql) ? Promise.resolve({ rows: [{ j: { id: 'u1', email: 'a@example.test' } }] }) : q(sql, p)
    const n = fakeNew()
    await copyAccounts(o.db, n.db, { write: true })
    const [u] = inserts(n.calls)
    expect(u.sql).toContain('("id", "email")')
    expect(u.sql).not.toContain('confirmed_at_plain')
  })

  it('passes the old row through as Postgres-serialised json (microseconds intact)', async () => {
    const n = fakeNew()
    await copyAccounts(fakeOld().db, n.db, { write: true })
    const [u] = inserts(n.calls)
    expect(JSON.parse(String(u.params?.[0])).created_at).toBe('2026-01-01T00:00:00.123456+00:00')
  })
})
