import { afterEach, describe, expect, test, vi } from 'vitest'
import { selectAll, trashSince } from './supabaseQuery'

describe('selectAll', () => {
  test('pages 1000 + 1000 + 3 over 3 calls and stops', async () => {
    const sizes = [1000, 1000, 3]
    const ranges: [number, number][] = []
    const rows = await selectAll<number>((from, to) => {
      ranges.push([from, to])
      return Promise.resolve({ data: Array.from({ length: sizes[ranges.length - 1] as number }, (_, i) => i), error: null })
    })
    expect(rows).toHaveLength(2003)
    expect(ranges).toEqual([[0, 999], [1000, 1999], [2000, 2999]])
  })

  test('an exactly full last page asks once more', async () => {
    let n = 0
    const rows = await selectAll<number>(() => Promise.resolve({ data: n++ === 0 ? new Array(1000).fill(1) : [], error: null }))
    expect(rows).toHaveLength(1000)
    expect(n).toBe(2)
  })

  test('throws the error', async () => {
    await expect(selectAll(() => Promise.resolve({ data: null, error: { message: 'boom' } as never }))).rejects.toMatchObject({ message: 'boom' })
  })
})

describe('trashSince', () => {
  afterEach(() => vi.useRealTimers())
  test('is 30 days before now', () => {
    vi.useFakeTimers()
    vi.setSystemTime('2026-03-31T00:00:00Z')
    expect(trashSince()).toBe('2026-03-01T00:00:00.000Z')
  })
})
