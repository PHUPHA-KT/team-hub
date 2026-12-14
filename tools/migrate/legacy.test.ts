import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { fetchLegacy } from './legacy'

describe('fetchLegacy', () => {
  it('only selects, pages through app_kv, and parses JSON values', async () => {
    const calls: string[] = []
    const rows = [
      { key: 'appdata', value: '{"teams":[]}', updated_at: 'u1' },
      { key: 'split_next', value: '3', updated_at: 'u2' },
      { key: 'schedule_note', value: 'พรุ่งนี้ประชุม', updated_at: null },
    ]
    const chain = {
      select: (c: string) => (calls.push(`select ${c}`), chain),
      eq: (c: string, v: string) => (calls.push(`eq ${c}=${v}`), chain),
      order: () => chain,
      range: (a: number, b: number) => (calls.push(`range ${a}-${b}`), Promise.resolve({ data: rows, error: null })),
    }
    const client = { from: (t: string) => (calls.push(`from ${t}`), chain) } as unknown as SupabaseClient
    const raw = (await fetchLegacy(client)) as { fetched_at: string; keys: Record<string, { value: unknown; updated_at: string | null }> }
    expect(calls).toEqual(['from app_kv', 'select key, value, updated_at', "eq scope=global", 'range 0-999'])
    expect(raw.keys.appdata).toEqual({ updated_at: 'u1', value: { teams: [] } })
    expect(raw.keys.split_next.value).toBe(3)
    expect(raw.keys.schedule_note.value).toBe('พรุ่งนี้ประชุม')
    expect(typeof raw.fetched_at).toBe('string')
  })
})
