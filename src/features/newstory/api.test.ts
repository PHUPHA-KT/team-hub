import { beforeEach, describe, expect, test, vi } from 'vitest'

const toastError = vi.fn()
vi.mock('sonner', () => ({ toast: { error: (m: string) => toastError(m), success: vi.fn() } }))

type Err = { message: string; code?: string } | null
const rpcCalls: { name: string; args: unknown }[] = []
const writes: { table: string; op: string; payload: unknown; opts?: unknown }[] = []
const calls: string[] = []
const state = {
  rpc: { data: null as unknown, error: null as Err },
  write: { data: [{ id: 'x' }] as unknown, error: null as Err },
  single: { data: { id: 'n1' } as unknown, error: null as Err },
  read: { data: [] as unknown, error: null as Err },
  maybe: { data: null as unknown, error: null as Err },
}

function chain(table: string, op: string) {
  const c: Record<string, unknown> = {}
  const result = () => (op === 'select' ? state.read : state.write)
  for (const m of ['eq', 'is', 'or', 'order', 'select', 'gte'])
    c[m] = (...a: unknown[]) => {
      calls.push(`${table}.${m}(${a.join(',')})`)
      return c
    }
  c.single = () => Promise.resolve(state.single)
  c.maybeSingle = () => Promise.resolve(state.maybe)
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
        calls.push(`${table}.select0(${a.join(',')})`)
        return chain(table, 'select')
      },
      insert: (payload: unknown) => {
        writes.push({ table, op: 'insert', payload })
        return chain(table, 'insert')
      },
      update: (payload: unknown) => {
        writes.push({ table, op: 'update', payload })
        return chain(table, 'update')
      },
      upsert: (payload: unknown, opts?: unknown) => {
        writes.push({ table, op: 'upsert', payload, opts })
        return chain(table, 'upsert')
      },
    }),
  },
}))

import { queryClient } from '@/lib/queryClient'
import { QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'
import type { StoryInput } from '@/features/work/api'
import {
  codeConflicts, createNewStory, createSchedule, deleteNewStory, deleteSchedule, markSchedule, newStoryFromSchedule,
  promoteNewStory, saveSplit, updateSchedule, saveTeamNote, setTick, updateNewStory, useNewStories, useNewStoryTray, useSchedule,
  useSerials, useTeamNote,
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
  state.single = { data: { id: 'n1' }, error: null }
  state.read = { data: [], error: null }
  state.maybe = { data: null, error: null }
})

describe('newstory mutations', () => {
  test('setTick calls the RPC with the exact arguments', async () => {
    expect(await setTick('n1', 'p1', true)).toBe(true)
    expect(rpcCalls).toEqual([{ name: 'set_new_story_tick', args: { p_id: 'n1', p_person: 'p1', p_on: true } }])
  })

  test('setTick toasts the server message', async () => {
    state.rpc = { data: null, error: { message: 'ไม่มีสมาชิกในทีมนี้' } }
    expect(await setTick('n1', 'p1', true)).toBe(false)
    expect(toastError).toHaveBeenCalledWith('ไม่มีสมาชิกในทีมนี้')
  })

  test('saveSplit calls save_split', async () => {
    expect(await saveSplit('n1', 1, 5, ['a', 'b'])).toBe(true)
    expect(rpcCalls[0]).toEqual({ name: 'save_split', args: { p_id: 'n1', p_from: 1, p_to: 5, p_order: ['a', 'b'], p_mode: 'zigzag' } })
  })

  test('promoteNewStory sends snake_case story columns as p_story', async () => {
    state.rpc = { data: 's9', error: null }
    const story: StoryInput = {
      teamId: 't1', personId: 'p1', code: 'A1', name: 'n', origName: 'o', days: ['จันทร์'], monthDates: [3],
      monthDatesSince: null, link: 'l', gdrive: 'g', lastEp: null, coinsPerEp: null,
    }
    expect(await promoteNewStory('n1', story)).toBe('s9')
    expect(rpcCalls[0]).toEqual({
      name: 'promote_new_story',
      args: {
        p_id: 'n1',
        p_story: {
          team_id: 't1', person_id: 'p1', code: 'A1', name: 'n', orig_name: 'o', days: ['จันทร์'], month_dates: [3],
          month_dates_since: null, link: 'l', gdrive: 'g', last_ep: null, coins_per_ep: null,
        },
      },
    })
  })

  test('promoteNewStory toasts the server message and returns null', async () => {
    state.rpc = { data: null, error: { message: 'เรื่องนี้อยู่ในงานประจำแล้ว', code: 'P0001' } }
    expect(await promoteNewStory('n1', { teamId: 't1' } as StoryInput)).toBeNull()
    expect(toastError).toHaveBeenCalledWith('เรื่องนี้อยู่ในงานประจำแล้ว')
  })

  test('newStoryFromSchedule passes p_new in snake_case', async () => {
    state.rpc = { data: 'n7', error: null }
    const id = await newStoryFromSchedule('sc1', { teamId: 't1', code: 'c', link: 'l', gdrive: '', dlLink: 'd', days: ['พุธ'], monthDates: [] })
    expect(id).toBe('n7')
    expect(rpcCalls[0]).toEqual({
      name: 'new_story_from_schedule',
      args: { p_schedule: 'sc1', p_new: { team_id: 't1', code: 'c', link: 'l', gdrive: '', dl_link: 'd', days: ['พุธ'], month_dates: [] } },
    })
  })

  test('createNewStory maps a 23505 to the Thai duplicate message', async () => {
    state.single = { data: null, error: { message: 'duplicate key', code: '23505' } }
    expect(await createNewStory({ teamId: 't1', code: 'x', link: '', gdrive: '', dlLink: '', days: [], monthDates: [] })).toBeNull()
    expect(toastError).toHaveBeenCalledWith('รหัสนี้มีอยู่แล้ว')
  })

  test('create/update/delete/promote new story invalidate schedule (serials)', async () => {
    const spy = vi.spyOn(queryClient, 'invalidateQueries')
    await createNewStory({ teamId: 't1', code: 'x', link: '', gdrive: '', dlLink: '', days: [], monthDates: [] })
    await updateNewStory('n1', { code: 'y' })
    await deleteNewStory('n1')
    state.rpc = { data: 's9', error: null }
    await promoteNewStory('n1', { teamId: 't1' } as StoryInput)
    expect(spy.mock.calls.filter((c) => (c[0] as { queryKey: string[] }).queryKey[0] === 'schedule')).toHaveLength(4)
  })

  test('updateNewStory/updateSchedule with an empty patch do nothing', async () => {
    expect(await updateNewStory('n1', {})).toBe(true)
    expect(await updateSchedule('sc1', {})).toBe(true)
    expect(writes).toEqual([])
  })

  test('saveTeamNote maps a 42501 RLS error to ไม่มีสิทธิ์', async () => {
    state.write = { data: null, error: { message: 'new row violates row-level security policy', code: '42501' } }
    expect(await saveTeamNote('t1', 'x')).toBe(false)
    expect(toastError).toHaveBeenCalledWith('ไม่มีสิทธิ์')
  })

  test('createNewStory returns the id and inserts snake_case', async () => {
    expect(await createNewStory({ teamId: 't1', code: 'x', link: 'l', gdrive: 'g', dlLink: 'd', days: ['จันทร์'], monthDates: [2] })).toBe('n1')
    expect(writes[0]).toEqual({
      table: 'new_stories', op: 'insert',
      payload: { team_id: 't1', code: 'x', link: 'l', gdrive: 'g', dl_link: 'd', days: ['จันทร์'], month_dates: [2] },
    })
  })

  test('updateNewStory only sends the patched columns', async () => {
    expect(await updateNewStory('n1', { link: 'z' })).toBe(true)
    expect(writes[0]).toEqual({ table: 'new_stories', op: 'update', payload: { link: 'z' } })
  })

  test('updateNewStory maps 23505 to the duplicate message', async () => {
    state.write = { data: null, error: { message: 'dup', code: '23505' } }
    expect(await updateNewStory('n1', { code: 'x' })).toBe(false)
    expect(toastError).toHaveBeenCalledWith('รหัสนี้มีอยู่แล้ว')
  })

  test('deleteNewStory soft-deletes with .select() and invalidates', async () => {
    const spy = vi.spyOn(queryClient, 'invalidateQueries')
    expect(await deleteNewStory('n1')).toBe(true)
    expect(calls).toContain('new_stories.select(id)')
    expect(writes[0].payload).toHaveProperty('deleted_at')
    expect(spy).toHaveBeenCalledWith({ queryKey: ['newStories'] })
  })

  test('deleteNewStory toasts ไม่มีสิทธิ์ when RLS drops the row', async () => {
    state.write = { data: [], error: null }
    expect(await deleteNewStory('n1')).toBe(false)
    expect(toastError).toHaveBeenCalledWith('ไม่มีสิทธิ์')
  })

  test('createSchedule inserts snake_case with null-safe fields', async () => {
    state.single = { data: { id: 'sc1' }, error: null }
    const id = await createSchedule({
      teamId: null, code: '18-29-x', openDate: '2026-12-20', firstDate: null, personId: null, link: '', note: '', status: 'planned',
    })
    expect(id).toBe('sc1')
    expect(writes[0]).toEqual({
      table: 'schedule_entries', op: 'insert',
      payload: { team_id: null, code: '18-29-x', open_date: '2026-12-20', first_date: null, person_id: null, link: '', note: '', status: 'planned' },
    })
  })

  test('createSchedule maps 23505', async () => {
    state.single = { data: null, error: { message: 'dup', code: '23505' } }
    expect(await createSchedule({ code: 'a' } as never)).toBeNull()
    expect(toastError).toHaveBeenCalledWith('รหัสนี้มีอยู่แล้ว')
  })

  test('updateSchedule and deleteSchedule toast ไม่มีสิทธิ์ on 0 rows', async () => {
    state.write = { data: [], error: null }
    expect(await updateSchedule('sc1', { note: 'n' })).toBe(false)
    expect(await deleteSchedule('sc1')).toBe(false)
    expect(toastError).toHaveBeenCalledTimes(2)
    expect(toastError).toHaveBeenCalledWith('ไม่มีสิทธิ์')
  })

  test('markSchedule calls schedule_mark', async () => {
    expect(await markSchedule('sc1', 'opened')).toBe(true)
    expect(rpcCalls[0]).toEqual({ name: 'schedule_mark', args: { p_id: 'sc1', p_status: 'opened' } })
  })

  test('saveTeamNote upserts on team_id; 0 rows toasts ไม่มีสิทธิ์', async () => {
    expect(await saveTeamNote('t1', 'hi')).toBe(true)
    expect(writes[0]).toEqual({ table: 'team_notes', op: 'upsert', payload: { team_id: 't1', text: 'hi' }, opts: { onConflict: 'team_id' } })
    state.write = { data: [], error: null }
    expect(await saveTeamNote('t1', 'hi')).toBe(false)
    expect(toastError).toHaveBeenCalledWith('ไม่มีสิทธิ์')
  })

  test('codeConflicts maps rows, passes the chain, and swallows errors silently', async () => {
    state.rpc = { data: [{ kind: 'story', code: '18-7', team_name: 'ก' }, { kind: 'new', code: '18-07', team_name: null }], error: null }
    expect(await codeConflicts('18-07', 'c1')).toEqual([
      { kind: 'story', code: '18-7', teamName: 'ก' },
      { kind: 'new', code: '18-07', teamName: null },
    ])
    expect(rpcCalls[0]).toEqual({ name: 'code_conflicts', args: { p_code: '18-07', p_chain: 'c1' } })
    await codeConflicts('x')
    expect(rpcCalls[1]).toEqual({ name: 'code_conflicts', args: { p_code: 'x' } })
    state.rpc = { data: null, error: { message: 'boom' } }
    expect(await codeConflicts('x')).toEqual([])
    expect(toastError).not.toHaveBeenCalled()
  })
})

describe('newstory queries', () => {
  const row = (over: Record<string, unknown> = {}) => ({
    id: 'n1', team_id: 't1', code: 'c', link: '', gdrive: '', days: ['จันทร์'], month_dates: [], split: null,
    promoted_story_id: null, from_schedule_id: null, done_at: null, created_at: '2026-12-01T00:00:00Z', deleted_at: null,
    chain_id: 'ch1', new_story_ticks: [], promoted: null, ...over,
  })

  test('useNewStories maps ticks, split and promoted code', async () => {
    state.read = {
      data: [
        row({
          new_story_ticks: [{ person_id: 'p1', ticked_at: '2026-12-02T00:00:00Z' }, { person_id: 'p2', ticked_at: '2026-12-03T00:00:00Z' }],
          split: { from: 1, to: 6, order: ['p1', 'p2'], at: '2026-12-01', by: 'u' },
          promoted_story_id: 's1', promoted: { code: 'S-1', deleted_at: null },
        }),
        row({ id: 'n2', promoted_story_id: 's2', promoted: { code: 'S-2', deleted_at: '2026-12-05T00:00:00Z' } }),
      ],
      error: null,
    }
    const { result } = renderHook(() => useNewStories(), { wrapper })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    const [a, b] = result.current.data!
    expect(a.ticks).toEqual({ p1: '2026-12-02T00:00:00Z', p2: '2026-12-03T00:00:00Z' })
    expect(a.split).toEqual({ from: 1, to: 6, order: ['p1', 'p2'], mode: 'zigzag', at: '2026-12-01', by: 'u' })
    expect(a.promotedStoryId).toBe('s1')
    expect(a.promotedCode).toBe('S-1')
    expect(a.monthDates).toEqual([])
    expect(b.promotedStoryId).toBeNull()
    expect(b.promotedCode).toBeNull()
    expect(calls.some((c) => c.startsWith('new_stories.or(deleted_at.is.null,deleted_at.gte.'))).toBe(true)
  })

  test('useSchedule maps rows and coerces unknown status to planned', async () => {
    state.read = {
      data: [
        { id: 'e1', team_id: null, code: 'c', open_date: '2026-12-20', first_date: null, person_id: null, link: '', note: '', status: 'weird', sent_to_new: false, chain_id: 'ch' },
        { id: 'e2', team_id: 't', code: 'd', open_date: null, first_date: null, person_id: 'p', link: 'l', note: 'n', status: 'opened', sent_to_new: true, chain_id: 'ch2' },
      ],
      error: null,
    }
    const { result } = renderHook(() => useSchedule(), { wrapper })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data![0]).toEqual({
      id: 'e1', teamId: null, code: 'c', openDate: '2026-12-20', firstDate: null, personId: null, link: '', note: '',
      status: 'planned', sentToNew: false, chainId: 'ch',
    })
    expect(result.current.data![1].status).toBe('opened')
    expect(calls).toContain('schedule_entries.is(deleted_at,)')
  })

  test('useSerials maps the RPC', async () => {
    state.rpc = { data: [{ series: '18', max_serial: 29, reserved: [30] }], error: null }
    const { result } = renderHook(() => useSerials(), { wrapper })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data).toEqual([{ series: '18', maxSerial: 29, reserved: [30] }])
  })

  test('useNewStoryTray maps the RPC', async () => {
    state.rpc = { data: [{ id: 'n1', code: '1-2', team_id: 't', team_name: 'ก', days: ['จันทร์'], month_dates: [4] }], error: null }
    const { result } = renderHook(() => useNewStoryTray(), { wrapper })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data).toEqual([{ id: 'n1', code: '1-2', teamId: 't', teamName: 'ก', days: ['จันทร์'], monthDates: [4] }])
  })

  test('useTeamNote returns the text, or empty when there is no note', async () => {
    state.maybe = { data: { text: 'hello' }, error: null }
    const a = renderHook(() => useTeamNote('t1'), { wrapper })
    await waitFor(() => expect(a.result.current.isSuccess).toBe(true))
    expect(a.result.current.data).toBe('hello')
    queryClient.clear()
    state.maybe = { data: null, error: null }
    const b = renderHook(() => useTeamNote('t1'), { wrapper })
    await waitFor(() => expect(b.result.current.isSuccess).toBe(true))
    expect(b.result.current.data).toBe('')
  })

  test('useTeamNote does not fetch without a team', () => {
    const { result } = renderHook(() => useTeamNote(null), { wrapper })
    expect(result.current.fetchStatus).toBe('idle')
  })
})
