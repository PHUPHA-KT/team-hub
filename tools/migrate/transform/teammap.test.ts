import { describe, expect, it } from 'vitest'
import type { LegacySource } from '../types'
import { buildPayload, formatReport } from './index'
import { parseTeamMap } from './teammap'

const NOW = new Date('2026-12-03T05:00:00Z')
type Obj = Record<string, unknown>
const src = (extra: Obj = {}): LegacySource => ({
  appdata: {
    teams: [{ id: 1, name: 'ทีมหนึ่ง', members: ['คนเอ'] }],
    recurring_stories: [
      { id: 'r1', code: '18-101', day: 'จันทร์', team: 1 },
      { id: 'r2', code: '18-102', day: 'อังคาร', team: 2 },
      { id: 'r3', code: '18-103', day: 'พุธ', team: 3 },
      { id: 'r4', code: '18-104', day: 'พฤหัส', team: 9 },
    ],
    ...extra,
  },
  splitNext: {},
  scheduleNote: null,
  lastResetWeek: '2026-11-30',
  format: 'raw',
})
const MAP = { teamMap: { '2': 'ทีม 2', '3': 'ทีม 2' } }

describe('team map', () => {
  it('maps stories of unknown legacy teams to one alias; unmapped ones stay skipped', () => {
    const { payload, report } = buildPayload(src(), NOW, MAP)
    expect(payload.stories.map((s) => [s.legacyId, s.teamLegacyId])).toEqual([['r1', '1'], ['r2', 'alias:ทีม 2'], ['r3', 'alias:ทีม 2']])
    expect(payload.teamAliases).toEqual([{ legacyId: 'alias:ทีม 2', name: 'ทีม 2' }])
    expect(report.skipped).toEqual([{ kind: 'story', legacyId: 'r4', reason: 'ไม่มีทีม 9' }])
  })
  it('never remaps a real legacy team', () => {
    const s = src({ teams: [{ id: 1, name: 'ทีมหนึ่ง', members: [] }, { id: 2, name: 'ทีมสอง', members: [] }] })
    const { payload } = buildPayload(s, NOW, MAP)
    expect(payload.stories.find((x) => x.legacyId === 'r2')?.teamLegacyId).toBe('2')
    expect(payload.stories.find((x) => x.legacyId === 'r3')?.teamLegacyId).toBe('alias:ทีม 2')
    expect(payload.teamAliases).toHaveLength(1)
  })
  it('maps cards, history, coin usage and income', () => {
    const s = src({
      new_stories: [{ id: 'n1', code: '18-201', team: 2, createdAt: '2026-11-01T00:00:00Z', contrib: {} }],
      new_story_history: [{ id: 'h1', code: '18-202', team: 3, promotedCode: '18-102', createdAt: '2026-11-01T00:00:00Z' }],
      coin_usage: [{ id: 'c1', date: '2026-11-01', team: 3, platform: 'ridi', coins: 10, eps: ['1'] }],
      income: [{ id: 'i1', team: 2, storyId: 'r2', month: '2026-11', amount: 50 }],
    })
    const { payload, report } = buildPayload(s, NOW, MAP)
    expect(payload.newStories.map((n) => [n.legacyId, n.teamLegacyId])).toEqual([['n1', 'alias:ทีม 2'], ['h1', 'alias:ทีม 2']])
    expect(payload.coinUsage[0]?.teamLegacyId).toBe('alias:ทีม 2')
    expect(payload.income[0]?.teamLegacyId).toBe('alias:ทีม 2')
    expect(report.teamMapped).toEqual([{ legacyId: '2', name: 'ทีม 2', count: 3 }, { legacyId: '3', name: 'ทีม 2', count: 3 }])
    const text = formatReport(report)
    expect(text).toContain('ทีมที่ map ไปทีมในเว็บใหม่')
    expect(text).toContain('2 -> ทีม 2 (3 รายการ)')
    expect(text).toContain('3 -> ทีม 2 (3 รายการ)')
  })
  it('lists only aliases actually used and no section without a map', () => {
    const none = buildPayload(src({ recurring_stories: [{ id: 'r1', code: '18-101', day: 'จันทร์' }] }), NOW, MAP)
    expect(none.payload.teamAliases).toEqual([])
    expect(formatReport(none.report)).not.toContain('ทีมที่ map')
    expect(buildPayload(src(), NOW).payload.teamAliases).toEqual([])
  })
})

describe('parseTeamMap', () => {
  it('parses pairs and trims', () => {
    expect(parseTeamMap(' 2 : ทีม 2 , 3:ทีม 2 ')).toEqual({ '2': 'ทีม 2', '3': 'ทีม 2' })
    expect(parseTeamMap(undefined)).toEqual({})
    expect(parseTeamMap('')).toEqual({})
  })
  it.each(['2', '2:', ':ทีม 2', '2:a,,3:b', '2:a,2:b'])('rejects %j', (v) => {
    expect(() => parseTeamMap(v)).toThrow(/TEAM_MAP/)
  })
})
