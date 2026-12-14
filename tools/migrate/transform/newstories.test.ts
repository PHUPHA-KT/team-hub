import { describe, expect, it } from 'vitest'
import type { LegacySource } from '../types'
import { buildStories, buildTeamsAndPeople, newReport } from './core'
import { buildNewStories, buildSchedule } from './newstories'

const NOW = new Date('2026-12-03T05:00:00Z')
type Obj = Record<string, unknown>
const src = (extra: Obj): LegacySource => ({
  appdata: { teams: [{ id: 1, name: 'ทีมหนึ่ง', members: ['คนเอ', 'คนบี'] }], recurring_stories: [], ...extra },
  splitNext: {},
  scheduleNote: null,
  lastResetWeek: '2026-11-30',
  format: 'raw',
})
const run = (s: LegacySource) => {
  const report = newReport()
  const { teams, people } = buildTeamsAndPeople(s, report)
  const names = new Set(people.map((p) => p.name))
  const { stories } = buildStories(s, NOW, report)
  const schedule = buildSchedule(s, names, report)
  const out = buildNewStories(s, { teams, people: names, stories, schedule }, NOW, report)
  return { ...out, schedule, report }
}
const card = (o: Obj): Obj => ({ id: 'n1', code: '18-101', link: '', gdrive: '', createdAt: '2026-11-01T00:00:00Z', contrib: {}, ...o })

describe('ticks', () => {
  it('follows the time chain', () => {
    const h = { id: 'n1', contribAt: { คนบี: '2026-11-10T00:00:00Z' }, doneAt: '2026-11-20T00:00:00Z' }
    const { ticks } = run(src({
      new_stories: [card({ contrib: { คนเอ: true, คนบี: true }, contribAt: { คนเอ: '2026-11-05T00:00:00Z' } })],
      new_story_history: [h],
    }))
    const t = Object.fromEntries(ticks.map((x) => [x.person, x.tickedAt]))
    expect(t).toEqual({ คนเอ: '2026-11-05T00:00:00Z', คนบี: '2026-11-10T00:00:00Z' })

    const doneOnly = run(src({ new_stories: [card({ contrib: { คนเอ: true } })], new_story_history: [{ id: 'n1', doneAt: '2026-11-20T00:00:00Z' }] }))
    expect(doneOnly.ticks[0]!.tickedAt).toBe('2026-11-20T00:00:00Z')
    const created = run(src({ new_stories: [card({ contrib: { คนเอ: true } })] }))
    expect(created.ticks[0]!.tickedAt).toBe('2026-11-01T00:00:00Z')
    const none = run(src({ new_stories: [card({ createdAt: undefined, contrib: { คนเอ: true } })] }))
    expect(none.ticks[0]!.tickedAt).toBe(NOW.toISOString())
  })
})

describe('buildNewStories', () => {
  it('imports history-only promoted records as finished cards', () => {
    const { newStories, ticks } = run(src({
      recurring_stories: [{ id: 'r1', code: '18-101', day: 'จันทร์', person: 'คนเอ' }],
      new_story_history: [{ id: 'h1', code: '18-101', promotedCode: '18-101', doneAt: '2026-11-20T00:00:00Z', contribAt: { คนเอ: '2026-11-15T00:00:00Z' } }],
    }))
    expect(newStories).toHaveLength(1)
    expect(newStories[0]).toMatchObject({ legacyId: 'h1', promotedStoryLegacyId: 'r1', doneAt: '2026-11-20T00:00:00Z', teamLegacyId: '1' })
    expect(ticks).toEqual([{ newStoryLegacyId: 'h1', person: 'คนเอ', tickedAt: '2026-11-15T00:00:00Z' }])
  })

  it('maps split.order and nulls a non-member split.by', () => {
    const { newStories, report } = run(src({
      new_stories: [card({ split: { from: 1, to: 20, order: ['คนบี', 'คนเอ'], at: '2026-11-02T00:00:00Z', by: 'login.x' } })],
    }))
    expect(newStories[0]!.split).toEqual({ from: 1, to: 20, order: ['คนบี', 'คนเอ'], at: '2026-11-02T00:00:00Z', by: null })
    expect(report.unmatchedNames).toEqual([{ field: 'split.by', name: 'login.x', count: 1 }])
  })

  it('skips cards of an unknown team', () => {
    const { newStories, report } = run(src({ new_stories: [card({ team: 9 })] }))
    expect(newStories).toEqual([])
    expect(report.skipped).toEqual([{ kind: 'newStory', legacyId: 'n1', reason: 'ไม่มีทีม 9' }])
  })
})

describe('buildSchedule', () => {
  it('applies defaults', () => {
    const { schedule } = run(src({ schedule_entries: [{ id: 'e1', title: 'x', date: '', firstDate: '', person: '' }] }))
    expect(schedule[0]).toMatchObject({ openDate: null, firstDate: null, status: 'planned', sentToNew: false, person: null })
  })
})

