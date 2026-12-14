import { describe, expect, it } from 'vitest'
import type { LegacySource } from '../types'
import { buildStories, buildTeamsAndPeople, newReport } from './core'

const NOW = new Date('2026-12-03T05:00:00Z') // Thu 12:00 Bangkok, week 2026-11-30

type Obj = Record<string, unknown>
const story = (o: Obj): Obj => ({ id: 'r_ex1', code: '18-101', name: 'ชื่อ', origName: 'orig', day: 'จันทร์', person: 'คนเอ', link: '', gdrive: '', ...o })
const src = (stories: Obj[], extra: Obj = {}, over: Partial<LegacySource> = {}): LegacySource => ({
  appdata: { teams: [{ id: 1, name: 'ทีมหนึ่ง', members: ['คนเอ', 'คนบี'] }], recurring_stories: stories, ...extra },
  splitNext: {},
  scheduleNote: null,
  lastResetWeek: '2026-11-30',
  format: 'raw',
  ...over,
})
const run = (s: LegacySource) => {
  const report = newReport()
  const out = buildStories(s, NOW, report)
  return { ...out, report }
}

describe('buildTeamsAndPeople', () => {
  it('maps teams, rotation, split next and collects people', () => {
    const s = src([story({ person: 'คนซี' })], {
      teams: [{ id: 1, name: ' ทีมหนึ่ง ', members: ['คนเอ', 'คนบี', 'คนดี'], splitRotate: ['คนบี', 'คนเอ', 'คนนอก'], splitLast: 'คนเอ' }],
    }, { splitNext: { '1': 4 } })
    const out = buildTeamsAndPeople(s, newReport())
    expect(out.teams).toEqual([
      { legacyId: '1', name: 'ทีมหนึ่ง', sort: 0, members: ['คนเอ', 'คนบี', 'คนดี'], splitRotate: ['คนบี', 'คนเอ'], splitLast: 'คนเอ', splitNext: 1 },
    ])
    expect(out.people.map((p) => p.name)).toEqual(['คนเอ', 'คนบี', 'คนดี', 'คนซี'])
  })

  it('does not add by-style names to people', () => {
    const s = src([story({ lcCheck: { at: '2026-12-01T00:00:00Z', by: 'login.x', found: true } })])
    const out = buildTeamsAndPeople(s, newReport())
    expect(out.people.map((p) => p.name)).not.toContain('login.x')
  })
})

describe('buildStories', () => {
  it('multi-day statusByDay becomes one row per non-pending day', () => {
    const { storyStatus } = run(src([story({ days: ['จันทร์', 'พุธ'], statusByDay: { จันทร์: 'done', พุธ: 'pending' } })]))
    expect(storyStatus).toEqual([{ storyLegacyId: 'r_ex1', weekStart: '2026-11-30', day: 'จันทร์', status: 'done' }])
  })

  it('date-type dateStatus uses the occurrence Monday', () => {
    const { storyStatus, stories } = run(src([
      story({ day: 'ตามวันที่', monthDates: [2], monthDatesSince: '2026-11-01', dateStatus: { '2026-12-02': 'done' } }),
    ]))
    expect(storyStatus).toEqual([{ storyLegacyId: 'r_ex1', weekStart: '2026-11-30', day: '2026-12-02', status: 'done' }])
    expect(stories[0]!.days).toEqual(['ตามวันที่'])
    expect(stories[0]!.monthDates).toEqual([2])
  })

  it('single-day status uses lastResetWeek, ignores pending', () => {
    const { storyStatus } = run(src([
      story({ status: 'skipped' }),
      story({ id: 'r_ex2', code: '18-102', status: 'pending' }),
    ], {}, { lastResetWeek: '2026-11-23' }))
    expect(storyStatus).toEqual([{ storyLegacyId: 'r_ex1', weekStart: '2026-11-23', day: 'จันทร์', status: 'skipped' }])
  })

  it('falls back to the current week when no reset week is known', () => {
    const { storyStatus, report } = run(src([story({ status: 'done' })], {}, { lastResetWeek: null }))
    expect(storyStatus[0]!.weekStart).toBe('2026-11-30')
    expect(report.warnings.join('\n')).not.toContain('ไม่ใช่สัปดาห์นี้')
  })

  it('warns on a stale week', () => {
    const { report } = run(src([story({ status: 'done' })], {}, { lastResetWeek: '2026-11-23' }))
    expect(report.warnings.some((w) => w.includes('สถานะเป็นของสัปดาห์ 2026-11-23 ไม่ใช่สัปดาห์นี้'))).toBe(true)
  })


  it('converts lastEp to text and defaults the team', () => {
    const { stories } = run(src([story({ lastEp: 9.5 }), story({ id: 'r_ex2', code: '18-102', lastEp: 12 }), story({ id: 'r_ex3', code: '18-103' })]))
    expect(stories.map((s) => s.lastEp)).toEqual(['9.5', '12', null])
    expect(stories[0]!.teamLegacyId).toBe('1')
  })

  it('renames duplicate codes, the active one keeps its code', () => {
    const { stories, report } = run(src([
      story({ id: 'r_ex1', code: 'A-1', dropped: 'ended' }),
      story({ id: 'r_ex2', code: 'a-1 ' }),
    ]))
    expect(stories.map((s) => s.code)).toEqual(['A-1 (ซ้ำ 2)', 'a-1 '])
    expect(report.renamedCodes).toEqual([{ legacyId: 'r_ex1', from: 'A-1', to: 'A-1 (ซ้ำ 2)' }])
  })

  it('backlog owners: foreign owner kept, own owner and unknown null', () => {
    const { backlog } = run(src([story({ pendingEpisodes: [12, 13, '14', 12], pendingOwners: { 'n:12': 'คนบี', 'n:13': 'คนเอ' } })]))
    expect(backlog).toEqual([
      { storyLegacyId: 'r_ex1', ep: '12', owner: 'คนบี' },
      { storyLegacyId: 'r_ex1', ep: '13', owner: null },
      { storyLegacyId: 'r_ex1', ep: '14', owner: null },
    ])
  })

  it('lcCheck.by that is no member is nulled and reported', () => {
    const { stories, report } = run(src([
      story({ lcCheck: { at: '2026-12-01T00:00:00Z', by: 'login.x', found: true } }),
      story({ id: 'r_ex2', code: '18-102', lcCheck: { at: '2026-12-01T00:00:00Z', by: 'คนบี' } }),
    ]))
    expect(stories[0]).toMatchObject({ lcCheckedBy: null, lcFound: true, lcCheckedAt: '2026-12-01T00:00:00Z' })
    expect(stories[1]).toMatchObject({ lcCheckedBy: 'คนบี', lcFound: false })
    expect(report.unmatchedNames).toEqual([{ field: 'lcCheck.by', name: 'login.x', count: 1 }])
  })

  it('skips stories of an unknown team', () => {
    const { stories, report } = run(src([story({ team: 2 }), story({ id: 'r_ex2', code: '18-102' })]))
    expect(stories.map((s) => s.legacyId)).toEqual(['r_ex2'])
    expect(report.skipped).toEqual([{ kind: 'story', legacyId: 'r_ex1', reason: 'ไม่มีทีม 2' }])
  })

})

describe('buildStories hardening', () => {
  it('skips an empty or duplicate id and keeps the first', () => {
    const { stories, report } = run(src([story({ id: '' }), story({ name: 'แรก' }), story({ name: 'ซ้ำ', code: '18-102' })]))
    expect(stories.map((s) => s.name)).toEqual(['แรก'])
    expect(report.skipped).toEqual([
      { kind: 'story', legacyId: '', reason: 'ไม่มี id' },
      { kind: 'story', legacyId: 'r_ex1', reason: 'id ซ้ำ' },
    ])
  })
  it('nulls invalid dates with a warning and keeps month dates 1-31', () => {
    const { stories, report } = run(src([
      story({
        day: 'ตามวันที่',
        monthDates: [0, 5, 31, 32, 2.5],
        monthDatesSince: '2026-13-45',
        pauseUntil: 'พรุ่งนี้',
        seasonCheckedAt: 'x',
        lcCheck: { at: '2026-02-30T00:00:00Z', by: 'คนเอ' },
      }),
    ]))
    expect(stories[0]).toMatchObject({ monthDates: [5, 31], monthDatesSince: null, pauseUntil: null, seasonCheckedAt: null, lcCheckedAt: null })
    expect(report.warnings.filter((w) => w.startsWith('วันที่ไม่ถูกต้อง'))).toHaveLength(4)
  })
  it('keeps valid dates', () => {
    const { stories, report } = run(src([story({ pauseUntil: '2026-12-31', seasonCheckedAt: '2026-12-01T00:00:00Z' })]))
    expect(stories[0]).toMatchObject({ pauseUntil: '2026-12-31', seasonCheckedAt: '2026-12-01T00:00:00Z' })
    expect(report.warnings).toEqual([])
  })
})

describe('buildStories unnamed stories', () => {
  it('falls back to the code and warns', () => {
    const { stories, report } = run(src([story({ name: ' ', origName: '' })]))
    expect(stories[0]!.name).toBe('18-101')
    expect(report.warnings).toContain('เรื่อง r_ex1 ไม่มีชื่อ ใช้รหัสแทน')
  })
  it('skips a story with no name and no code', () => {
    const { stories, report } = run(src([story({ name: '', origName: '', code: ' ' })]))
    expect(stories).toEqual([])
    expect(report.skipped).toContainEqual({ kind: 'story', legacyId: 'r_ex1', reason: 'ไม่มีชื่อและรหัส' })
  })
})
