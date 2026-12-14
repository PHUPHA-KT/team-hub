import { beforeEach, describe, expect, test, vi } from 'vitest'

const toastError = vi.fn()
vi.mock('sonner', () => ({ toast: { error: (m: string) => toastError(m), success: vi.fn() } }))

type Err = { message: string; code?: string } | null
const rpcCalls: { name: string; args: unknown }[] = []
const writes: { table: string; op: string; payload: unknown }[] = []
const calls: string[] = []
const state = {
  rpc: { data: null as unknown, error: null as Err },
  write: { data: [{ id: 'x' }] as unknown, error: null as Err },
  read: { data: [] as unknown, error: null as Err },
}

function chain(op: string) {
  const c: Record<string, unknown> = {}
  const result = () => (op === 'select' ? state.read : state.write)
  for (const m of ['eq', 'is', 'not', 'in', 'order', 'select', 'gte', 'lte', 'range'])
    c[m] = (...a: unknown[]) => {
      calls.push(`${m}(${a.map((x) => (typeof x === 'object' ? JSON.stringify(x) : String(x))).join(',')})`)
      return c
    }
  c.then = (a: (v: unknown) => unknown, b?: (e: unknown) => unknown) => Promise.resolve(result()).then(a, b)
  return c
}

vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: (name: string, args: unknown) => {
      rpcCalls.push({ name, args })
      return Promise.resolve(state.rpc)
    },
    from: (table: string) => ({
      select: (...a: unknown[]) => {
        calls.push(`${table}.select(${a.join(',')})`)
        return chain('select')
      },
      insert: (payload: unknown) => {
        writes.push({ table, op: 'insert', payload })
        return chain('insert')
      },
      update: (payload: unknown) => {
        writes.push({ table, op: 'update', payload })
        return chain('update')
      },
    }),
  },
}))

import { queryClient } from '@/lib/queryClient'
import { QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'
import {
  addCoinUse, createExpense, deleteCoinUse, deleteExpense, importIncome, recalcStoryCoins, restoreExpense, saveCoinPlatform,
  selectAll, setIncome, setReimbursed, updateExpense, useCoinPlatforms, useCoinTotals, useCoinUsage, useDeletedCoinUse, useDeletedExpenses,
  useExpenses, useIncome,
} from './api'

const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: queryClient }, children)

beforeEach(() => {
  rpcCalls.length = 0
  writes.length = 0
  calls.length = 0
  toastError.mockClear()
  queryClient.clear()
  state.rpc = { data: null, error: null }
  state.write = { data: [{ id: 'x' }], error: null }
  state.read = { data: [], error: null }
})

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

describe('row mapping', () => {
  test('coin platforms: numeric strings become numbers, packs normalised', async () => {
    state.read = {
      data: [{ key: 'ridi', label: 'Ridi', host: 'ridibooks.com', per_ep: '300', unit: 'cash', sort: 1, packs: [{ coins: '1000', baht: '600', note: '' }, { coins: 5, baht: null, note: '5,000₩' }] }],
      error: null,
    }
    const { result } = renderHook(() => useCoinPlatforms(), { wrapper })
    await waitFor(() => expect(result.current.data).toBeDefined())
    expect(result.current.data).toEqual([
      { key: 'ridi', label: 'Ridi', host: 'ridibooks.com', perEp: 300, unit: 'cash', sort: 1, packs: [{ coins: 1000, baht: 600, note: '' }, { coins: 5, baht: null, note: '5,000₩' }] },
    ])
  })

  test('expenses', async () => {
    state.read = {
      data: [{ id: 'e1', platform: 'Ridi', amount: '3525.5', date: '2026-03-02', note: 'n', coins: '1000', reimbursed: false, created_by: 'u1', deleted_at: null }],
      error: null,
    }
    const { result } = renderHook(() => useExpenses(), { wrapper })
    await waitFor(() => expect(result.current.data).toBeDefined())
    expect(result.current.data).toEqual([
      { id: 'e1', platform: 'Ridi', amount: 3525.5, date: '2026-03-02', note: 'n', coins: 1000, reimbursed: false, createdBy: 'u1', deletedAt: null },
    ])
    expect(calls).toContain('range(0,999)')
  })

  test('coin usage embeds the person name', async () => {
    state.read = {
      data: [{ id: 'c1', team_id: 't1', platform: 'ridi', coins: '300', eps: ['5'], story_id: 's1', backlog_ep_id: 'b1', date: '2026-03-04', note: '', created_by: null, created_at: 'ts', deleted_at: null, by: { name: 'สมชาย' } }],
      error: null,
    }
    const { result } = renderHook(() => useCoinUsage('2026-03'), { wrapper })
    await waitFor(() => expect(result.current.data).toBeDefined())
    expect(result.current.data).toEqual([
      { id: 'c1', teamId: 't1', platform: 'ridi', coins: 300, eps: ['5'], storyId: 's1', backlogEpId: 'b1', date: '2026-03-04', note: '', createdBy: null, byName: 'สมชาย', createdAt: 'ts', deletedAt: null },
    ])
    expect(calls.find((c) => c.startsWith('coin_usage.select'))).toContain('by:people!coin_usage_by_person_fkey(name)')
  })

  test('income', async () => {
    state.read = { data: [{ id: 'i1', team_id: 't1', story_id: 's1', month: '2026-03', amount: '1200.50' }], error: null }
    const { result } = renderHook(() => useIncome('2026-03'), { wrapper })
    await waitFor(() => expect(result.current.data).toBeDefined())
    expect(result.current.data).toEqual([{ id: 'i1', teamId: 't1', storyId: 's1', month: '2026-03', amount: 1200.5 }])
    expect(calls).toContain('eq(month,2026-03)')
  })

  test('coin totals become a record', async () => {
    state.rpc = { data: [{ platform: 'ridi', used: '900' }, { platform: 'lezhin', used: 4 }], error: null }
    const { result } = renderHook(() => useCoinTotals(), { wrapper })
    await waitFor(() => expect(result.current.data).toBeDefined())
    expect(result.current.data).toEqual({ ridi: 900, lezhin: 4 })
  })
})

describe('useCoinUsage month filter', () => {
  test('filters date between the first and last day of the month', async () => {
    const { result } = renderHook(() => useCoinUsage('2026-03'), { wrapper })
    await waitFor(() => expect(result.current.data).toBeDefined())
    expect(calls).toContain('gte(date,2026-03-01)')
    expect(calls).toContain('lte(date,2026-03-31)')
  })

  test('February in a leap year ends on the 29th', async () => {
    const { result } = renderHook(() => useCoinUsage('2028-02'), { wrapper })
    await waitFor(() => expect(result.current.data).toBeDefined())
    expect(calls).toContain('lte(date,2028-02-29)')
  })
})

describe('deleted rows (trash)', () => {
  test('coin usage: deleted in the last 30 days, manual rows only (auto rows are never restorable)', async () => {
    renderHook(() => useDeletedCoinUse(), { wrapper })
    await waitFor(() => expect(calls.some((c) => c.startsWith('gte(deleted_at'))).toBe(true))
    expect(calls).toContain('is(backlog_ep_id,null)')
    expect(calls).toContain('not(deleted_at,is,null)')
    expect(calls).toContain('order(deleted_at,{"ascending":false})')
    const since = calls.find((c) => c.startsWith('gte(deleted_at'))!.slice('gte(deleted_at,'.length, -1)
    expect(Date.now() - new Date(since).getTime()).toBeGreaterThan(29.9 * 86400000)
    expect(Date.now() - new Date(since).getTime()).toBeLessThan(30.1 * 86400000)
  })

  test('expenses: deleted in the last 30 days, newest deletion first, mapped', async () => {
    state.read = {
      data: [{ id: 'e1', platform: 'Ridi', amount: '90', date: null, note: '', coins: null, reimbursed: false, created_by: 'u', deleted_at: '2026-12-01T00:00:00Z' }],
      error: null,
    }
    const { result } = renderHook(() => useDeletedExpenses(), { wrapper })
    await waitFor(() => expect(result.current.data).toHaveLength(1))
    expect(result.current.data![0]).toMatchObject({ id: 'e1', amount: 90, deletedAt: '2026-12-01T00:00:00Z' })
    expect(calls).toContain('order(deleted_at,{"ascending":false})')
  })
})

describe('mutations', () => {
  test('importIncome sends p_rows in snake_case and returns the count', async () => {
    state.rpc = { data: 2, error: null }
    expect(await importIncome([{ storyId: 's1', month: '2026-03', amount: 100 }, { storyId: 's2', month: '2026-04', amount: 5.5 }])).toBe(2)
    expect(rpcCalls).toEqual([{
      name: 'import_income',
      args: { p_rows: [{ story_id: 's1', month: '2026-03', amount: 100 }, { story_id: 's2', month: '2026-04', amount: 5.5 }] },
    }])
  })

  test('importIncome toasts and returns null on error', async () => {
    state.rpc = { data: null, error: { message: 'ใส่ยอดเดือนให้ถูก' } }
    expect(await importIncome([{ storyId: 's1', month: 'x', amount: 1 }])).toBeNull()
    expect(toastError).toHaveBeenCalledWith('ใส่ยอดเดือนให้ถูก')
  })

  test('setIncome: blank becomes 0', async () => {
    expect(await setIncome('s1', '2026-03', null)).toBe(true)
    expect(rpcCalls[0]).toEqual({ name: 'set_income', args: { p_story: 's1', p_month: '2026-03', p_amount: 0 } })
  })

  test('recalcStoryCoins maps the jsonb result', async () => {
    state.rpc = { data: { rows: 2, eps: '5', before: 1500, after: '900' }, error: null }
    expect(await recalcStoryCoins('s1', false)).toEqual({ rows: 2, eps: 5, before: 1500, after: 900 })
    expect(rpcCalls[0]).toEqual({ name: 'recalc_story_coins', args: { p_story: 's1', p_apply: false } })
  })

  test('recalcStoryCoins returns null and toasts on error', async () => {
    state.rpc = { data: null, error: { message: 'ไม่มีสิทธิ์' } }
    expect(await recalcStoryCoins('s1', true)).toBeNull()
    expect(toastError).toHaveBeenCalledWith('ไม่มีสิทธิ์')
  })

  test('createExpense inserts only the input columns', async () => {
    expect(await createExpense({ platform: 'Ridi', amount: 100, date: null, note: '', coins: 50 })).toBe(true)
    expect(writes[0]).toEqual({ table: 'expenses', op: 'insert', payload: { platform: 'Ridi', amount: 100, date: null, note: '', coins: 50 } })
  })

  test('update / delete / restore expense', async () => {
    await updateExpense('e1', { amount: 5 })
    await deleteExpense('e1')
    await restoreExpense('e1')
    expect(writes[0]?.payload).toEqual({ amount: 5 })
    expect(writes[1]?.payload).toEqual({ deleted_at: expect.any(String) })
    expect(writes[2]?.payload).toEqual({ deleted_at: null })
  })

  test('a write that touches no row reports no rights', async () => {
    state.write = { data: [], error: null }
    expect(await deleteExpense('e1')).toBe(false)
    expect(toastError).toHaveBeenCalledWith('ไม่มีสิทธิ์')
  })

  test('setReimbursed updates by ids; empty list is a no-op', async () => {
    expect(await setReimbursed(['a', 'b'], true)).toBe(true)
    expect(writes[0]?.payload).toEqual({ reimbursed: true })
    expect(calls).toContain('in(id,["a","b"])')
    writes.length = 0
    expect(await setReimbursed([], true)).toBe(true)
    expect(writes).toHaveLength(0)
  })

  test('addCoinUse sends manual-row columns only; deleteCoinUse soft-deletes', async () => {
    expect(await addCoinUse({ teamId: 't1', platform: 'ridi', coins: -300, note: 'refund' })).toBe(true)
    expect(writes[0]).toEqual({ table: 'coin_usage', op: 'insert', payload: { team_id: 't1', platform: 'ridi', coins: -300, note: 'refund' } })
    await deleteCoinUse('c1')
    expect(writes[1]?.payload).toEqual({ deleted_at: expect.any(String) })
  })

  test('saveCoinPlatform: new inserts with key, existing updates without key', async () => {
    const p = { key: 'k', label: 'L', host: 'h.com', perEp: 3, unit: 'u', packs: [{ coins: 1, baht: null, note: 'n' }], sort: 5 }
    await saveCoinPlatform(p, true)
    expect(writes[0]).toEqual({ table: 'coin_platforms', op: 'insert', payload: { key: 'k', label: 'L', host: 'h.com', per_ep: 3, unit: 'u', packs: p.packs, sort: 5 } })
    await saveCoinPlatform(p)
    expect(writes[1]?.op).toBe('update')
    expect(writes[1]?.payload).not.toHaveProperty('key')
    expect(calls).toContain('eq(key,k)')
  })
})
