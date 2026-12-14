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
}

function chain(table: string, op: string) {
  const c: Record<string, unknown> = {}
  const result = () => {
    if (op === 'select' && table === 'day_links') return { data: state.siblings, error: null }
    if (op === 'select' && table === 'stories') return { data: { person_id: state.storyPerson }, error: null }
    if (op === 'update') return { data: [{ id: 'x' }], error: null }
    return { data: null, error: null }
  }
  for (const m of ['eq', 'is', 'order', 'limit', 'select']) c[m] = () => c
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
import { addBacklog, createStory, moveDayLink, reassignStory, setStatus, type StoryInput } from './api'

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
})

describe('work api', () => {
  test('setStatus calls the RPC and invalidates story_status', async () => {
    const spy = vi.spyOn(queryClient, 'invalidateQueries')
    expect(await setStatus('s1', 'จันทร์', 'done')).toBe(true)
    expect(rpcCalls).toEqual([{ name: 'set_story_status', args: { p_story: 's1', p_key: 'จันทร์', p_status: 'done' } }])
    expect(spy).toHaveBeenCalledWith({ queryKey: ['story_status'] })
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

  test('createStory maps unique violation to the Thai message', async () => {
    state.insert = { data: null, error: { message: 'duplicate key', code: '23505' } }
    expect(await createStory(input)).toBeNull()
    expect(toastError).toHaveBeenCalledWith('รหัสนี้มีอยู่แล้ว')
  })

  test('createStory returns the new id', async () => {
    expect(await createStory(input)).toBe('s1')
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
})
