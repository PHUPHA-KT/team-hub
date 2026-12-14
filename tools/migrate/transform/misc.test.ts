import { describe, expect, it } from 'vitest'
import type { ImportPayload, LegacySource } from '../types'
import { newReport } from './core'
import { buildCoinUsage, buildDayLinks, buildExpenses, buildIncome, buildTeamNotes } from './misc'

type Obj = Record<string, unknown>
const src = (appdata: Obj, over: Partial<LegacySource> = {}): LegacySource => ({ appdata, splitNext: {}, scheduleNote: null, lastResetWeek: null, format: 'raw', ...over })
const teams = (n: number): ImportPayload['teams'] =>
  Array.from({ length: n }, (_, i) => ({ legacyId: String(i + 1), name: `t${i}`, sort: i, members: [], splitRotate: [], splitLast: null, splitNext: 0 }))
const story = { legacyId: 'r1' } as ImportPayload['stories'][number]

describe('team notes', () => {
  it('one per team, none when absent', () => {
    expect(buildTeamNotes(src({}, { scheduleNote: 'โน้ต' }), teams(2))).toEqual([
      { teamLegacyId: '1', text: 'โน้ต' },
      { teamLegacyId: '2', text: 'โน้ต' },
    ])
    expect(buildTeamNotes(src({}), teams(2))).toEqual([])
  })
})

describe('day links', () => {
  it('sorts by array order and keeps archive by raw', () => {
    const out = buildDayLinks(src({
      day_links: [{ day: 'จันทร์', url: 'u1' }, { day: 'อังคาร', url: 'u2', label: 'L' }, { day: 'จันทร์', url: 'u3' }],
      day_links_archive: [{ savedAt: '2026-11-01T00:00:00Z', by: 'ไม่ระบุ', links: [{ day: 'จันทร์', url: 'u1' }] }],
    }), newReport())
    expect(out.dayLinks.map((l) => [l.url, l.sort])).toEqual([['u1', 0], ['u2', 1], ['u3', 2]])
    expect(out.dayLinksArchive[0]).toEqual({ savedAt: '2026-11-01T00:00:00Z', savedByName: 'ไม่ระบุ', links: [{ day: 'จันทร์', url: 'u1', label: '' }] })
  })
})

describe('expenses', () => {
  it('defaults', () => {
    const [e] = buildExpenses(src({ expenses: [{ id: 'x1', platform: 'Ridi', amount: 5, date: '', note: 'n' }] }), newReport())
    expect(e).toMatchObject({ date: null, reimbursed: false, coins: null })
  })
})

describe('coin usage and income', () => {
  const ctx = { teams: teams(1), people: new Set(['คนเอ']), stories: [story] }
  it('keeps coin usage with unknown story', () => {
    const [u] = buildCoinUsage(src({ coin_usage: [{ id: 'c1', date: '2026-11-01', team: 1, platform: 'ridi', coins: 10, eps: ['1'], storyId: 'gone', by: 'login.x' }] }), ctx, newReport())
    expect(u).toMatchObject({ storyLegacyId: null, byPerson: null })
  })
  it('skips unknown story income and keeps the last duplicate', () => {
    const report = newReport()
    const out = buildIncome(src({
      income: [
        { id: 'i1', month: '2026-11', storyId: 'r1', team: 1, amount: 1 },
        { id: 'i2', month: '2026-11', storyId: 'r1', team: 1, amount: 2 },
        { id: 'i3', month: '2026-11', storyId: 'gone', team: 1, amount: 3 },
      ],
    }), ctx, report)
    expect(out.map((i) => i.legacyId)).toEqual(['i2'])
    expect(report.skipped).toMatchObject([{ kind: 'income', legacyId: 'i3' }])
  })
})

describe('hardening', () => {
  const ctx = { teams: teams(1), people: new Set(['คนเอ']), stories: [story] }
  it('archive row with an invalid savedAt is skipped and reported', () => {
    const report = newReport()
    const out = buildDayLinks(src({ day_links_archive: [{ savedAt: 'เมื่อวาน', by: 'x', links: [] }, { savedAt: '2026-11-01T00:00:00Z', by: 'x', links: [] }] }), report)
    expect(out.dayLinksArchive).toHaveLength(1)
    expect(report.skipped).toMatchObject([{ kind: 'dayLinkArchive' }])
  })
  it('invalid expense date -> null + warning; empty or duplicate id skipped', () => {
    const report = newReport()
    const out = buildExpenses(src({ expenses: [
      { id: 'x1', platform: 'Ridi', amount: 5, date: '2026-02-30' },
      { id: 'x1', platform: 'Ridi', amount: 6 },
      { id: '', platform: 'Ridi', amount: 7 },
    ] }), report)
    expect(out).toHaveLength(1)
    expect(out[0]!.date).toBeNull()
    expect(report.warnings).toHaveLength(1)
    expect(report.skipped.map((s) => s.reason)).toEqual(['id ซ้ำ', 'ไม่มี id'])
  })
  it('coin usage: duplicate id skipped, bad at -> null', () => {
    const report = newReport()
    const row = { id: 'c1', date: '2026-11-01', team: 1, platform: 'ridi', coins: 10, at: 'ไม่ใช่เวลา' }
    const out = buildCoinUsage(src({ coin_usage: [row, { ...row, coins: 20 }, { ...row, id: '' }] }), ctx, report)
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({ coins: 10, createdAt: null })
    expect(report.skipped.map((s) => s.reason)).toEqual(['id ซ้ำ', 'ไม่มี id'])
  })
  it('income: duplicate or empty id skipped (first kept)', () => {
    const report = newReport()
    const out = buildIncome(src({ income: [
      { id: 'i1', month: '2026-11', storyId: 'r1', team: 1, amount: 1 },
      { id: 'i1', month: '2026-12', storyId: 'r1', team: 1, amount: 2 },
      { id: '', month: '2026-10', storyId: 'r1', team: 1, amount: 3 },
    ] }), ctx, report)
    expect(out.map((i) => i.month)).toEqual(['2026-11'])
    expect(report.skipped.map((s) => s.reason)).toEqual(['id ซ้ำ', 'ไม่มี id'])
  })
})
