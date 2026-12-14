import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { BACKUP_TABLES, dumpAll } from './dump'

function fakeClient(failOn?: string) {
  const asked: string[] = []
  const orders: Record<string, string[]> = {}
  const client = {
    from: (table: string) => {
      asked.push(table)
      const q = {
        select: () => q,
        order: (c: string) => ((orders[table] ??= []).push(c), q),
        range: () =>
          Promise.resolve(
            table === failOn ? { data: null, error: { message: 'boom' } } : { data: [{ t: table }], error: null },
          ),
      }
      return q
    },
  } as unknown as SupabaseClient
  return { client, asked, orders }
}

describe('dumpAll', () => {
  it('orders composite-key tables by every key column', async () => {
    const { client, orders } = fakeClient()
    await dumpAll(client)
    expect(orders.story_status).toEqual(['story_id', 'week_start', 'day'])
    expect(orders.new_story_ticks).toEqual(['new_story_id', 'person_id'])
    expect(orders.team_members).toEqual(['team_id', 'person_id'])
    expect(orders.stories).toEqual(['id'])
  })

  it('covers 20 tables and never audit_log', async () => {
    expect(BACKUP_TABLES).toHaveLength(20)
    const { client, asked } = fakeClient()
    const out = await dumpAll(client)
    expect([...asked].sort()).toEqual([...BACKUP_TABLES].sort())
    expect(asked).not.toContain('audit_log')
    expect(Object.keys(out.tables).sort()).toEqual([...BACKUP_TABLES].sort())
    expect(out.tables.stories).toEqual([{ t: 'stories' }])
    expect(Number.isNaN(Date.parse(out.backed_up_at))).toBe(false)
  })

  it('rejects when any table errors (no partial result)', async () => {
    const { client } = fakeClient('income')
    await expect(dumpAll(client)).rejects.toBeTruthy()
  })
})
