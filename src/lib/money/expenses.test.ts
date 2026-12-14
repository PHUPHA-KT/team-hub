import { describe, expect, test } from 'vitest'
import type { Expense } from '@/features/money/types'
import { chartBars, expenseMonthKey, isCleared, platformChips, sortExpenses, summarizeExpenses } from '@/lib/money/expenses'

let n = 0
const ex = (date: string | null, amount: number, reimbursed = false, platform = 'Ridi'): Expense => ({
  id: `e${n++}`, platform, amount, date, note: '', coins: null, reimbursed, createdBy: null, deletedAt: null,
})

describe('expenses', () => {
  const list = [ex('2026-01-05', 100, true), ex('2026-01-20', 50), ex('2026-02-01', 300, true), ex(null, 40)]
  test('expenseMonthKey', () => {
    expect(expenseMonthKey({ date: '2026-01-05' })).toBe('2026-01')
    expect(expenseMonthKey({ date: null })).toBe('ไม่ระบุ')
  })
  test('summarize', () => {
    const s = summarizeExpenses(list)
    expect(s.grandTotal).toBe(490)
    expect(s.reimbursedTotal).toBe(400)
    expect(s.outstandingMonths).toBe(2)
    expect(s.avgPerMonth).toBe(225)
    expect(s.datedMonths).toEqual(['2026-01', '2026-02'])
    expect(s.byMonth['2026-01']).toEqual({ total: 150, reimbursed: 100 })
    expect(s.byMonth['ไม่ระบุ']).toEqual({ total: 40, reimbursed: 0 })
  })
  test('empty', () => {
    const s = summarizeExpenses([])
    expect(s).toMatchObject({ grandTotal: 0, outstandingMonths: 0, avgPerMonth: 0, datedMonths: [] })
  })
  test('isCleared', () => {
    expect(isCleared({ total: 100, reimbursed: 100 })).toBe(true)
    expect(isCleared({ total: 100, reimbursed: 50 })).toBe(false)
    expect(isCleared({ total: 0, reimbursed: 0 })).toBe(false)
  })
  test('chartBars last 12, relative to shown max, min 3%', () => {
    const months = Array.from({ length: 14 }, (_, i) => {
      const d = new Date(Date.UTC(2025, i, 1))
      return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
    })
    const data = months.map((m, i) => ex(`${m}-10`, i === 0 ? 100000 : i === 13 ? 1000 : i === 5 ? 20 : 500, i % 2 === 0))
    const bars = chartBars(summarizeExpenses(data), months[13]!)
    expect(bars).toHaveLength(12)
    expect(bars[0]!.month).toBe(months[2])
    expect(Math.max(...bars.map((b) => b.heightPct))).toBe(100)
    expect(bars.find((b) => b.month === months[5])!.heightPct).toBe(3)
    expect(bars[11]).toMatchObject({ month: months[13], total: 1000, label: '1.0k', active: true })
    expect(bars[0]!.cleared).toBe(true)
    expect(bars[1]!.cleared).toBe(false)
  })
  test('sortExpenses: dated desc then undated, stable', () => {
    const a = ex('2026-01-01', 1), b = ex('2026-03-01', 1), c = ex(null, 1), d = ex(null, 2), e = ex('2026-01-01', 3)
    expect(sortExpenses([a, c, b, d, e])).toEqual([b, a, e, c, d])
  })
  test('platformChips sorted by name', () => {
    const chips = platformChips([ex(null, 10, false, 'Toptoon'), ex(null, 5, false, 'Ridi'), ex(null, 7, false, 'Ridi')])
    expect(chips).toEqual([{ platform: 'Ridi', total: 12 }, { platform: 'Toptoon', total: 10 }])
  })
})
