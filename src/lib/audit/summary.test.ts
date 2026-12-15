import { describe, expect, test } from 'vitest'
import { bangkokDayStartUtc, rawChanges, summarizeAudit } from './summary'

const s = (table_name: string, action: string, diff: Record<string, unknown>, names = {}) => summarizeAudit({ table_name, action, row_id: 'x', diff }, names)

describe('summarizeAudit: more tables', () => {
  test('new_story_ticks', () => {
    expect(s('new_story_ticks', 'insert', { person_id: 'p1', new_story_id: 'n' }, { p1: 'สมชาย' })).toBe('ติ๊ก สมชาย')
    expect(s('new_story_ticks', 'delete', { person_id: 'p1' }, { p1: 'สมชาย' })).toBe('ยกเลิกติ๊ก สมชาย')
  })
  test('new_stories and schedule_entries', () => {
    expect(s('new_stories', 'insert', { code: '7-18-300' })).toBe('เพิ่มเรื่องใหม่ 7-18-300')
    expect(s('new_stories', 'update', { deleted_at: [null, '2026-12-10T00:00:00Z'] })).toBe('ลบเรื่องใหม่')
    expect(s('new_stories', 'update', { link: ['a', 'b'] })).toBe('link: a → b')
    expect(s('schedule_entries', 'insert', { code: '7-1' })).toBe('เพิ่มกำหนดการ 7-1')
    expect(s('schedule_entries', 'update', { deleted_at: ['2026-12-10T00:00:00Z', null] })).toBe('กู้คืนกำหนดการ')
  })
  test('expenses and income', () => {
    expect(s('expenses', 'insert', { platform: 'Ridi', amount: 1250 })).toBe('เพิ่มค่าใช้จ่าย Ridi ฿1,250')
    expect(s('expenses', 'update', { amount: [100, 250] })).toBe('แก้ยอด ฿100 → ฿250')
    expect(s('expenses', 'update', { reimbursed: [false, true] })).toBe('เบิกคืนแล้ว')
    expect(s('income', 'insert', { month: '2026-12-01', amount: 5000 })).toBe('เพิ่มรายได้ 2026-12-01 ฿5,000')
  })
  test('team_members and people', () => {
    const names = { p1: 'สมชาย', t1: 'ทีม1' }
    expect(s('team_members', 'insert', { person_id: 'p1', team_id: 't1', role: 'lead' }, names)).toBe('เพิ่ม สมชาย เข้าทีม ทีม1 (หัวหน้าทีม)')
    expect(s('team_members', 'update', { role: ['member', 'lead'], person_id: 'p1', team_id: 't1' }, names)).toBe('สมชาย ทีม ทีม1: สมาชิก → หัวหน้าทีม')
    expect(s('team_members', 'delete', { person_id: 'p1', team_id: 't1' }, names)).toBe('เอา สมชาย ออกจากทีม ทีม1')
    expect(s('people', 'insert', { name: 'สมศรี' })).toBe('เพิ่มคน สมศรี')
    expect(s('people', 'update', { name: ['ก', 'ข'] })).toBe('เปลี่ยนชื่อ: ก → ข')
  })
  test('unknown tables fall back to the generic diff', () => {
    expect(s('teams', 'update', { name: ['a', 'b'] })).toBe('ชื่อ: a → b')
  })
})

describe('helpers', () => {
  test('rawChanges lists old → new for updates and plain values otherwise', () => {
    expect(rawChanges({ action: 'update', diff: { link: ['a', 'b'] } })).toEqual(['link: a → b'])
    expect(rawChanges({ action: 'insert', diff: { code: '7-1', team_id: 't1' } }, { t1: 'ทีม1' })).toEqual(['รหัส: 7-1', 'ทีม: ทีม1'])
  })
  test('Bangkok date to UTC bounds', () => {
    expect(bangkokDayStartUtc('2026-12-15')).toBe('2026-12-14T17:00:00.000Z')
    expect(bangkokDayStartUtc('2026-12-15', 1)).toBe('2026-12-15T17:00:00.000Z')
  })
})

describe('rowSummary (insert/delete fallback)', () => {
  test('lists meaningful fields and skips ids and metadata', () => {
    const s = summarizeAudit(
      { table_name: 'coin_usage', action: 'insert', row_id: 'x', diff: { id: 'e1000000-0000-0000-0000-000000000001', eps: 10, legacy_id: null, created_by: 'b0000000-0000-0000-0000-000000000002', team_id: 't1' } },
      { t1: 'ทีม1' },
    )
    expect(s).toMatch(/^เพิ่ม/)
    expect(s).toContain('ทีม1')
    expect(s).not.toContain('e1000000')
    expect(s).not.toContain('→')
  })
})
