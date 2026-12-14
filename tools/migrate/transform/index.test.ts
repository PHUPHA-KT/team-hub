import { describe, expect, it } from 'vitest'
import type { ImportReport, LegacySource } from '../types'
import { buildPayload, formatReport } from './index'

const NOW = new Date('2026-12-03T05:00:00Z')
const src = (over: Partial<LegacySource> = {}): LegacySource => ({
  appdata: {
    teams: [{ id: 1, name: 'ทีมหนึ่ง', members: ['คนเอ'] }],
    recurring_stories: [{ id: 'r1', code: '18-101', day: 'จันทร์', person: 'คนเอ' }, { id: 'r2', code: '18-102', day: 'อังคาร' }],
  },
  splitNext: {},
  scheduleNote: null,
  lastResetWeek: null,
  format: 'export',
  ...over,
})

describe('buildPayload', () => {
  it('warns about rows missing from an export', () => {
    const { report } = buildPayload(src(), NOW)
    expect(report.warnings).toEqual(expect.arrayContaining(['ไม่มี split_next ในไฟล์', 'ไม่มี schedule_note ในไฟล์', 'ไม่มี last_reset_week ในไฟล์']))
  })
  it('fills counts from the payload', () => {
    const { payload, report } = buildPayload(src({ format: 'raw' }), NOW)
    expect(report.counts.stories).toBe(payload.stories.length)
    expect(report.counts.stories).toBe(2)
    expect(payload.stories.every((s) => s.chainId !== '')).toBe(true)
  })
})

describe('report counts', () => {
  it('uses the RPC / DataPage key names and one entry per key', () => {
    const { report } = buildPayload(src({ format: 'raw', appdata: {
      teams: [{ id: 1, name: 'ทีมหนึ่ง', members: ['คนเอ'] }],
      recurring_stories: [{ id: 'r1', code: '18-101', day: 'จันทร์', person: 'คนเอ', status: 'done', pendingEpisodes: [1, 2] }],
    } }), NOW)
    expect(report.counts).toMatchObject({ teams: 1, people: 1, stories: 1, story_status: 1, backlog_episodes: 2 })
    expect(report.counts).not.toHaveProperty('backlog')
    expect(report.counts).not.toHaveProperty('storyStatus')
  })
})

describe('formatReport', () => {
  it('prints only non-empty sections', () => {
    const r: ImportReport = { counts: {}, warnings: ['w1'], renamedCodes: [], skipped: [{ kind: 'income', legacyId: 'i3', reason: 'x' }], unmatchedNames: [], teamMapped: [] }
    const text = formatReport(r)
    expect(text).toContain('คำเตือน')
    expect(text).toContain('w1')
    expect(text).toContain('income i3')
    expect(text).not.toContain('ชื่อที่ไม่ตรง')
  })
})
