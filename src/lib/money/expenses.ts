import type { Expense } from '@/features/money/types'
import { kLabel } from '@/lib/money/format'

const UNDATED = 'ไม่ระบุ'

export interface MonthTotals {
  total: number
  reimbursed: number
}

export interface ExpenseSummary {
  grandTotal: number
  reimbursedTotal: number
  byMonth: Record<string, MonthTotals>
  /** Real months only, ascending. */
  datedMonths: string[]
  outstandingMonths: number
  avgPerMonth: number
}

export interface ChartBar {
  month: string
  total: number
  cleared: boolean
  heightPct: number
  label: string
  active: boolean
}

export const expenseMonthKey = (e: Pick<Expense, 'date'>): string => (e.date ? e.date.slice(0, 7) : UNDATED)

export const isCleared = (m: MonthTotals): boolean => m.total > 0 && m.reimbursed >= m.total

export function summarizeExpenses(list: Expense[]): ExpenseSummary {
  let grandTotal = 0
  let reimbursedTotal = 0
  const byMonth: Record<string, MonthTotals> = {}
  for (const e of list) {
    const k = expenseMonthKey(e)
    const m = (byMonth[k] ??= { total: 0, reimbursed: 0 })
    m.total += e.amount
    grandTotal += e.amount
    if (e.reimbursed) {
      m.reimbursed += e.amount
      reimbursedTotal += e.amount
    }
  }
  const datedMonths = Object.keys(byMonth).filter((k) => k !== UNDATED).sort()
  const outstandingMonths = Object.values(byMonth).filter((m) => !isCleared(m)).length
  const datedSum = datedMonths.reduce((s, k) => s + byMonth[k]!.total, 0)
  return {
    grandTotal,
    reimbursedTotal,
    byMonth,
    datedMonths,
    outstandingMonths,
    avgPerMonth: datedMonths.length ? Math.round(datedSum / datedMonths.length) : 0,
  }
}

/** Last 12 dated months; height is relative to the max of those shown (min 3%). */
export function chartBars(s: ExpenseSummary, selected: string): ChartBar[] {
  const months = s.datedMonths.slice(-12)
  const max = Math.max(0, ...months.map((k) => s.byMonth[k]!.total))
  return months.map((k) => {
    const m = s.byMonth[k]!
    return {
      month: k,
      total: m.total,
      cleared: isCleared(m),
      heightPct: Math.max(max ? Math.round((m.total / max) * 100) : 0, 3),
      label: kLabel(m.total),
      active: k === selected,
    }
  })
}

/** Date descending (string compare), undated last; ties keep input order. */
export function sortExpenses(list: Expense[]): Expense[] {
  return [...list].sort((a, b) => {
    if (a.date && b.date) return a.date < b.date ? 1 : a.date > b.date ? -1 : 0
    if (a.date) return -1
    if (b.date) return 1
    return 0
  })
}

export function platformChips(list: Expense[]): { platform: string; total: number }[] {
  const t: Record<string, number> = {}
  for (const e of list) t[e.platform] = (t[e.platform] ?? 0) + e.amount
  return Object.keys(t).sort().map((platform) => ({ platform, total: t[platform]! }))
}

