import { describe, expect, test } from 'vitest'
import { periodOf } from './period'
import type { REp, RStatus, RStory } from './types'
import { episodeDate, problemStories, workByPerson } from './work'

const NOW = new Date('2026-12-15T05:00:00Z')
const story = (id: string, personId: string | null, code = id): RStory => ({ id, code, name: `เรื่อง ${id}`, teamId: 't1', personId, deletedAt: null })
const st = (storyId: string, weekStart: string, day: string, status: RStatus['status']): RStatus => ({ storyId, weekStart, day, status })
const ep = (o: Partial<REp> & Pick<REp, 'id' | 'storyId'>): REp => ({ ep: '1', ownerPersonId: null, addedAt: '2026-11-01T00:00:00Z', doneAt: null, deletedAt: null, ...o })

describe('episodeDate', () => {
  test('weekday name is offset from week_start (Monday)', () => {
    expect(episodeDate('2026-12-07', 'จันทร์')).toBe('2026-12-07')
    expect(episodeDate('2026-12-07', 'พุธ')).toBe('2026-12-09')
    expect(episodeDate('2026-12-07', 'อาทิตย์')).toBe('2026-12-13')
  })
  test('by-date rows carry the date itself', () => {
    expect(episodeDate('2026-11-30', '2026-12-02')).toBe('2026-12-02')
  })
  test('a week_start in November can land in December', () => {
    expect(episodeDate('2026-11-30', 'พฤหัสบดี')).toBe('2026-12-03')
  })
  test('unknown day names fall back to week_start', () => {
    expect(episodeDate('2026-12-07', 'ไม่ระบุวัน')).toBe('2026-12-07')
  })
})

describe('workByPerson', () => {
  const stories = [story('a', 'p1'), story('b', 'p2'), story('c', null)]

  test('counts done, skipped and delayed per story owner, sorted by done desc', () => {
    const statuses = [
      st('a', '2026-12-07', 'จันทร์', 'done'),
      st('a', '2026-12-07', 'อังคาร', 'skipped'),
      st('b', '2026-12-07', 'จันทร์', 'done'),
      st('b', '2026-12-07', 'พุธ', 'done'),
      st('b', '2026-12-07', 'พฤหัสบดี', 'delayed'),
    ]
    const r = workByPerson({ stories, statuses, eps: [], period: periodOf('this', NOW) })
    expect(r.map((x) => [x.personId, x.done, x.skipped, x.delayed])).toEqual([['p2', 2, 0, 1], ['p1', 1, 1, 0]])
  })

  test('rows outside the period (by occurrence date, not week_start) are ignored', () => {
    const statuses = [
      st('a', '2026-11-30', 'ศุกร์', 'done'), // 4 Dec -> in December
      st('a', '2026-11-23', 'อาทิตย์', 'done'), // 29 Nov -> out
      st('a', '2026-11-30', 'จันทร์', 'done'), // 30 Nov -> out
      st('a', '2026-12-28', 'พุธ', 'done'), // 30 Dec in
      st('a', '2026-12-28', 'ศุกร์', 'done'), // 1 Jan -> out
    ]
    const r = workByPerson({ stories, statuses, eps: [], period: periodOf('this', NOW) })
    expect(r[0]!.done).toBe(2)
  })

  test('finished backlog episodes count for owner_person_id, falling back to the story owner', () => {
    const eps = [
      ep({ id: '1', storyId: 'a', doneAt: '2026-12-10T05:00:00Z' }),
      ep({ id: '2', storyId: 'a', ownerPersonId: 'p3', doneAt: '2026-12-11T05:00:00Z' }),
      ep({ id: '3', storyId: 'a', doneAt: '2026-12-12T05:00:00Z', deletedAt: '2026-12-13T05:00:00Z' }), // deleted -> no
      ep({ id: '4', storyId: 'a', doneAt: null }), // open -> no
      ep({ id: '5', storyId: 'a', doneAt: '2026-11-20T05:00:00Z' }), // other month -> no
    ]
    const r = workByPerson({ stories, statuses: [], eps, period: periodOf('this', NOW) })
    expect(Object.fromEntries(r.map((x) => [x.personId, x.done]))).toEqual({ p1: 1, p3: 1 })
  })

  test('backlog done_at is bucketed by Bangkok time: 17:30Z on 30 Nov is already December', () => {
    const eps = [ep({ id: '1', storyId: 'a', doneAt: '2026-11-30T17:30:00Z' })]
    expect(workByPerson({ stories, statuses: [], eps, period: periodOf('this', NOW) })[0]!.done).toBe(1)
    expect(workByPerson({ stories, statuses: [], eps, period: periodOf('last', NOW) })).toEqual([])
  })

  test('per-month breakdown merges statuses and backlog', () => {
    const statuses = [st('a', '2026-11-23', 'จันทร์', 'done'), st('a', '2026-12-07', 'จันทร์', 'done')]
    const eps = [ep({ id: '1', storyId: 'a', doneAt: '2026-12-10T05:00:00Z' })]
    const r = workByPerson({ stories, statuses, eps, period: periodOf('3', NOW) })
    expect(r[0]).toMatchObject({ personId: 'p1', done: 3, doneByMonth: { '2026-11': 1, '2026-12': 2 } })
  })

  test('stories without an owner group under null; unknown stories are ignored', () => {
    const r = workByPerson({ stories, statuses: [st('c', '2026-12-07', 'จันทร์', 'done'), st('zzz', '2026-12-07', 'จันทร์', 'done')], eps: [], period: periodOf('this', NOW) })
    expect(r.map((x) => [x.personId, x.done])).toEqual([[null, 1]])
  })

  test('ties on done fall back to more skipped+delayed, then name', () => {
    const statuses = [
      st('a', '2026-12-07', 'จันทร์', 'done'), st('b', '2026-12-07', 'จันทร์', 'done'), st('b', '2026-12-07', 'อังคาร', 'skipped'),
    ]
    const r = workByPerson({ stories, statuses, eps: [], period: periodOf('this', NOW) })
    expect(r.map((x) => x.personId)).toEqual(['p2', 'p1'])
  })
})

describe('problemStories', () => {
  test('ranks by skipped + delayed, hides stories with none, limits to 10', () => {
    const many = Array.from({ length: 12 }, (_, i) => story(`s${i}`, 'p1', `C${String(i).padStart(2, '0')}`))
    const statuses: RStatus[] = [
      st('s0', '2026-12-07', 'จันทร์', 'done'), // clean story: hidden
      st('s1', '2026-12-07', 'จันทร์', 'skipped'), st('s1', '2026-12-07', 'อังคาร', 'delayed'), st('s1', '2026-12-07', 'พุธ', 'done'),
      ...many.slice(2).map((s) => st(s.id, '2026-12-07', 'จันทร์', 'skipped')),
    ]
    const r = problemStories(many, statuses, periodOf('this', NOW))
    expect(r).toHaveLength(10)
    expect(r[0]).toMatchObject({ skipped: 1, delayed: 1, total: 3 })
    expect(r[0]!.story.id).toBe('s1')
    expect(r.map((x) => x.story.id)).not.toContain('s0')
  })

  test('only counts occurrences inside the period', () => {
    const r = problemStories([story('a', 'p1')], [st('a', '2026-11-23', 'จันทร์', 'skipped'), st('a', '2026-12-07', 'จันทร์', 'delayed')], periodOf('this', NOW))
    expect(r).toHaveLength(1)
    expect(r[0]).toMatchObject({ skipped: 0, delayed: 1, total: 1 })
  })
})
