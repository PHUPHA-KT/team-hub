import { describe, expect, test } from 'vitest'
import type { Story } from '@/features/work/types'
import { planMove } from './moveRules'

const base: Story = {
  id: 's1', teamId: 't1', personId: 'p1', code: '7-1', name: 'เรื่องทดสอบ', origName: '', days: ['จันทร์'], monthDates: [], monthDatesSince: null,
  link: '', gdrive: '', lastEp: null, coinsPerEp: null, dropped: null, pauseUntil: null, note: '', lcCheckedAt: null, lcCheckedBy: null,
  lcFound: false, seasonCheckedAt: null, seasonCheckedBy: null, backlog: [],
}

describe('planMove', () => {
  test('same person and same day is a no-op', () => {
    expect(planMove(base, 'p1', 'จันทร์', 'จันทร์')).toEqual({ kind: 'noop' })
  })

  test('onto ตามวันที่ with no monthDates is an error', () => {
    expect(planMove(base, 'p1', 'ตามวันที่', 'จันทร์')).toEqual({
      kind: 'error',
      toast: 'ตั้งวันที่ของเดือนก่อน — ดับเบิลคลิกเรื่องเพื่อแก้ไข',
    })
  })

  test('same person, target day already in days: error', () => {
    const s = { ...base, days: ['จันทร์', 'พุธ'] as Story['days'] }
    expect(planMove(s, 'p1', 'พุธ', 'จันทร์')).toEqual({ kind: 'error', toast: '"เรื่องทดสอบ" ลงวันพุธอยู่แล้ว' })
  })

  test('different person, target day already in days: person changes, days unchanged', () => {
    const s = { ...base, days: ['จันทร์', 'พุธ'] as Story['days'] }
    expect(planMove(s, 'p2', 'พุธ', 'จันทร์')).toEqual({ kind: 'apply', personId: 'p2', days: ['จันทร์', 'พุธ'] })
  })

  test('multi-day story onto ไม่ระบุวัน asks to collapse', () => {
    const s = { ...base, days: ['จันทร์', 'พฤหัสบดี'] as Story['days'] }
    expect(planMove(s, 'p1', 'ไม่ระบุวัน', 'จันทร์')).toEqual({ kind: 'confirmCollapse', day: 'ไม่ระบุวัน' })
  })

  test('multi-day story จันทร์ → พุธ moves one day and carries its status', () => {
    const s = { ...base, days: ['จันทร์', 'พฤหัสบดี'] as Story['days'] }
    expect(planMove(s, 'p1', 'พุธ', 'จันทร์')).toEqual({
      kind: 'apply',
      personId: 'p1',
      days: ['พุธ', 'พฤหัสบดี'],
      statusCarry: { from: 'จันทร์', to: 'พุธ' },
    })
  })

  test('person-only change keeps days and carries no status', () => {
    expect(planMove(base, 'p2', 'จันทร์', 'จันทร์')).toEqual({ kind: 'apply', personId: 'p2', days: ['จันทร์'] })
  })

  test('fromDay not in the story falls back to its first day', () => {
    const s = { ...base, days: ['อังคาร'] as Story['days'] }
    expect(planMove(s, 'p1', 'ศุกร์', 'พุธ')).toEqual({
      kind: 'apply', personId: 'p1', days: ['ศุกร์'], statusCarry: { from: 'อังคาร', to: 'ศุกร์' },
    })
  })
})
