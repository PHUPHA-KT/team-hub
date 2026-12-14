import { describe, expect, test, vi, afterEach } from 'vitest'
import { fmtNum, kLabel, money, monthLabel, rateLabel, shiftMonth } from '@/lib/money/format'
import { bangkokMonthKey } from '@/lib/work/time'

describe('format', () => {
  test('fmtNum', () => {
    expect(fmtNum(1234567)).toBe('1,234,567')
    expect(fmtNum(1.23456)).toBe('1.235')
  })
  test('money', () => {
    expect(money(-1234.6)).toBe('\u2212฿1,235')
    expect(money(0)).toBe('฿0')
    expect(money(1500.4)).toBe('฿1,500')
  })
  test('monthLabel', () => {
    expect(monthLabel('2026-03')).toBe('มี.ค. 69')
    expect(monthLabel('2026-12')).toBe('ธ.ค. 69')
    expect(monthLabel('ไม่ระบุ')).toBe('ไม่ระบุเดือน')
  })
  test('rateLabel', () => {
    expect(rateLabel(0.035)).toBe('฿0.0350')
    expect(rateLabel(35.25)).toBe('฿35.25')
    expect(rateLabel(1)).toBe('฿1.00')
  })
  test('shiftMonth', () => {
    expect(shiftMonth('2026-01', -1)).toBe('2025-12')
    expect(shiftMonth('2026-12', 1)).toBe('2027-01')
    expect(shiftMonth('2026-03', 0)).toBe('2026-03')
  })
  test('kLabel', () => {
    expect(kLabel(1500)).toBe('1.5k')
    expect(kLabel(900)).toBe('900')
    expect(kLabel(1000)).toBe('1.0k')
  })
})

describe('bangkok month', () => {
  afterEach(() => vi.useRealTimers())
  test('rolls over at 00:30 Bangkok', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-02-28T17:30:00Z'))
    expect(bangkokMonthKey()).toBe('2026-03')
  })
  test('still the old month at 23:30 Bangkok on the last day', () => {
    vi.useFakeTimers()
    vi.setSystemTime('2026-02-28T16:30:00Z')
    expect(bangkokMonthKey()).toBe('2026-02')
  })
})
