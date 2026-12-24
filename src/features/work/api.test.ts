import { beforeEach, describe, expect, test, vi } from 'vitest'

const toastError = vi.fn()
vi.mock('sonner', () => ({ toast: { error: (m: string) => toastError(m), success: vi.fn() } }))

const log: string[] = []
const rpcCalls: { name: string; args: unknown }[] = []
const updates: { table: string; payload: unknown }[] = []
const state = {
  rpc: { data: null as unknown, error: null as { message: string; code?: string } | null },
  insert: { data: { id: 's1' } as unknown, error: null as { message: string; code?: string } | null },
  siblings: [] as { id: string; sort: number }[],
  storyPerson: 'old-owner' as string | null,
  rows: [{ id: 'x' }] as { id: string }[],
}
const calls: string[] = []

function chain(table: string, op: string) {
  const c: Record<string, unknown> = {}
  const result = () => {
    if (op === 'select' && table === 'day_links') return { data: state.siblings, error: null }
    if (op === 'select' && table === 'stories') return { data: { person_id: state.storyPerson }, error: null }
    if (op === 'update' || op === 'delete') return { data: state.rows, error: null }
    if (op === 'select' && table === 'story_status') return { data: [], error: null }
    return { data: null, error: null }
  }
  for (const m of ['eq', 'is', 'order', 'limit', 'select', 'gte', 'lte'])
    c[m] = (...a: unknown[]) => {
      calls.push(`${table}.${m}(${a.join(',')})`)
      return c
    }
  c.single = () => Promise.resolve(op === 'insert' ? state.insert : result())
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
      select: () => chain(table, 'select'),
      insert: () => chain(table, 'insert'),
      update: (payload: unknown) => {
        log.push(`update:${table}`)
        updates.push({ table, payload })
        return chain(table, 'update')
      },
      delete: () => chain(table, 'delete'),
    }),
  },
}))

import { queryClient } from '@/lib/queryClient'
import { QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'
import {
  addBacklog, createStory, inv, deleteArchive, deleteDayLink, deleteStory, moveDayLink, reassignStory, setStatus, setStoryLinks, updateDayLink, updateStory,
  useStatuses, type StoryInput,
} from './api'
import { weekStart, workDay } from '@/lib/work/time'

const input: StoryInput = {
  teamId: 't1', personId: null, code: 'A1', name: 'n', origName: '', days: ['จันทร์'], monthDates: [],
  monthDatesSince: null, link: '', gdrive: '', lastEp: null, coinsPerEp: null,
}

beforeEach(() => {
  log.length = 0
  rpcCalls.length = 0
  updates.length = 0
  toastError.mockClear()
  state.rpc = { data: null, error: null }
  state.insert = { data: { id: 's1' }, error: null }
  state.siblings = []
  state.storyPerson = 'old-owner'
  state.rows = [{ id: 'x' }]
  calls.length = 0
})

describe('work api', () => {
  test('setStatus calls the RPC and invalidates story_status', async () => {
    const spy = vi.spyOn(queryClient, 'invalidateQueries')
    expect(await setStatus('s1', 'จันทร์', 'done')).toBe(true)
    expect(rpcCalls).toEqual([{ name: 'set_story_status', args: { p_story: 's1', p_key: 'จันทร์', p_status: 'done' } }])
    expect(spy).toHaveBeenCalledWith({ queryKey: ['story_status'] })
  })

  test('setStatus updates the cached map before the server answers', async () => {
    const key = ['story_status', 'w-test']
    queryClient.setQueryData(key, { s1: { อังคาร: 'skipped' } })
    let release!: () => void
    state.rpc = { data: null, error: null }
    const gate = new Promise<void>((r) => (release = r))
    const rpcSpy = vi.spyOn(await import('@/lib/supabase').then((m) => m.supabase), 'rpc').mockImplementationOnce(
      (name: string, args: unknown) => {
        rpcCalls.push({ name, args })
        return gate.then(() => state.rpc) as never
      },
    )
    const done = setStatus('s1', 'จันทร์', 'done')
    await waitFor(() => expect(queryClient.getQueryData(key)).toEqual({ s1: { อังคาร: 'skipped', จันทร์: 'done' } }))
    release()
    expect(await done).toBe(true)
    rpcSpy.mockRestore()
    queryClient.removeQueries({ queryKey: key })
  })

  test('setStatus rolls the cache back when the server refuses', async () => {
    const key = ['story_status', 'w-test']
    queryClient.setQueryData(key, { s1: { จันทร์: 'done' } })
    state.rpc = { data: null, error: { message: 'ไม่มีสิทธิ์ในทีมนี้' } }
    expect(await setStatus('s1', 'จันทร์', 'pending')).toBe(false)
    expect(queryClient.getQueryData(key)).toEqual({ s1: { จันทร์: 'done' } })
    queryClient.removeQueries({ queryKey: key })
  })

  test('a refused setStatus keeps other cells changed meanwhile', async () => {
    const key = ['story_status', 'w-test']
    queryClient.setQueryData(key, { s1: { จันทร์: 'done' } })
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    const rpcSpy = vi.spyOn(await import('@/lib/supabase').then((m) => m.supabase), 'rpc').mockImplementationOnce(
      () => gate.then(() => ({ data: null, error: { message: 'ไม่มีสิทธิ์ในทีมนี้' } })) as never,
    )
    const first = setStatus('s1', 'จันทร์', 'pending')
    await waitFor(() => expect(queryClient.getQueryData(key)).toEqual({ s1: {} }))
    // Another tick lands while the first call is still in flight.
    queryClient.setQueryData(key, { s1: {}, s2: { พุธ: 'done' } })
    release()
    expect(await first).toBe(false)
    expect(queryClient.getQueryData(key)).toEqual({ s1: { จันทร์: 'done' }, s2: { พุธ: 'done' } })
    rpcSpy.mockRestore()
    queryClient.removeQueries({ queryKey: key })
  })

  test('writes to report sources also invalidate reports', async () => {
    const spy = vi.spyOn(queryClient, 'invalidateQueries')
    await inv('income')
    expect(spy).toHaveBeenCalledWith({ queryKey: ['reports'] })
    spy.mockClear()
    await inv('day_links')
    expect(spy).not.toHaveBeenCalledWith({ queryKey: ['reports'] })
  })

  test('setStatus toasts the server message on error', async () => {
    state.rpc = { data: null, error: { message: 'ไม่มีสิทธิ์ในทีมนี้' } }
    expect(await setStatus('s1', 'จันทร์', 'done')).toBe(false)
    expect(toastError).toHaveBeenCalledWith('ไม่มีสิทธิ์ในทีมนี้')
  })

  test('addBacklog returns the RPC number', async () => {
    state.rpc = { data: 3, error: null }
    expect(await addBacklog('s1', ['1', '2', '3'])).toBe(3)
    expect(rpcCalls[0]).toEqual({ name: 'add_backlog', args: { p_story: 's1', p_eps: ['1', '2', '3'] } })
  })

  test('addBacklog sends p_free only for free episodes', async () => {
    state.rpc = { data: 1, error: null }
    await addBacklog('s1', ['พิเศษ'], true)
    expect(rpcCalls[0]).toEqual({ name: 'add_backlog', args: { p_story: 's1', p_eps: ['พิเศษ'], p_free: true } })
  })

  test('createStory maps unique violation to the Thai message', async () => {
    state.insert = { data: null, error: { message: 'duplicate key', code: '23505' } }
    expect(await createStory(input)).toBeNull()
    expect(toastError).toHaveBeenCalledWith('รหัสนี้มีอยู่แล้ว')
  })

  test('createStory returns the new id', async () => {
    expect(await createStory(input)).toBe('s1')
  })

  test('creating, updating and deleting a story also refreshes new stories and the schedule (shared code claims)', async () => {
    const spy = vi.spyOn(queryClient, 'invalidateQueries')
    for (const run of [() => createStory(input), () => updateStory('s1', { code: '18-2' }), () => deleteStory('s1')]) {
      spy.mockClear()
      await run()
      const keys = spy.mock.calls.map((c) => (c[0] as { queryKey: string[] }).queryKey[0])
      expect(keys).toEqual(expect.arrayContaining(['stories', 'newStories', 'schedule']))
    }
  })

  test('moveDayLink between sort 1 and 2 sends 1.5', async () => {
    state.siblings = [{ id: 'a', sort: 1 }, { id: 'b', sort: 2 }]
    expect(await moveDayLink('c', 'จันทร์', 'b')).toBe(true)
    expect(updates[0]).toEqual({ table: 'day_links', payload: { day: 'จันทร์', sort: 1.5 } })
  })

  test('reassignStory with keepOldOwnerEps updates backlog owners before the story', async () => {
    expect(await reassignStory('s1', { personId: 'new', teamId: 't1', days: ['จันทร์'], keepOldOwnerEps: true })).toBe(true)
    expect(log).toEqual(['update:backlog_episodes', 'update:stories'])
    expect(updates[0].payload).toEqual({ owner_person_id: 'old-owner' })
  })

  test('reassignStory without keepOldOwnerEps leaves backlog alone', async () => {
    await reassignStory('s1', { personId: 'new', teamId: 't1', days: ['จันทร์'], keepOldOwnerEps: false })
    expect(log).toEqual(['update:stories'])
  })

  test('setStoryLinks sends every argument, null meaning unchanged', async () => {
    await setStoryLinks('s1', { link: 'https://x' })
    await setStoryLinks('s1', { gdrive: 'https://d' })
    expect(rpcCalls[0]).toEqual({ name: 'set_story_links', args: { p_story: 's1', p_link: 'https://x', p_gdrive: null } })
    expect(rpcCalls[1].args).toEqual({ p_story: 's1', p_link: null, p_gdrive: 'https://d' })
  })

  test('useStatuses filters weekly rows by this week and by-date rows by a date-bounded day', async () => {
    const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: queryClient }, children)
    queryClient.clear()
    const { result } = renderHook(() => useStatuses(), { wrapper })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    const [y, m, d] = workDay().ymd.split('-').map(Number)
    const cutoff = new Date(Date.UTC(y, m - 1, d - 100)).toISOString().slice(0, 10)
    expect(calls).toContain(`story_status.eq(week_start,${weekStart()})`)
    expect(calls).toContain(`story_status.gte(day,${cutoff})`)
    expect(calls).toContain('story_status.lte(day,9999-12-31)')
  })

  test.each([
    ['deleteDayLink', () => deleteDayLink('l1')],
    ['moveDayLink', () => moveDayLink('l1', 'จันทร์', null)],
    ['deleteArchive', () => deleteArchive('a1')],
    ['updateDayLink', () => updateDayLink('l1', { url: 'u', label: 'l' })],
  ])('%s treats an RLS-filtered empty result as failure', async (_n, run) => {
    state.rows = []
    expect(await run()).toBe(false)
    expect(toastError).toHaveBeenCalledWith('ไม่มีสิทธิ์')
  })
})
