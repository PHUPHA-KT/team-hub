import { bangkokDayStartUtc } from '@/lib/audit/summary'
import { shiftMonth } from '@/lib/money/format'
import { addDaysYmd, bangkokMonthKey } from '@/lib/work/time'

export type PeriodKey = 'this' | 'last' | '3' | '6'

export const PERIODS: { key: PeriodKey; label: string }[] = [
  { key: 'this', label: 'เดือนนี้' },
  { key: 'last', label: 'เดือนที่แล้ว' },
  { key: '3', label: '3 เดือน' },
  { key: '6', label: '6 เดือน' },
]

export interface Period {
  /** Bangkok calendar months, oldest first, YYYY-MM. */
  months: string[]
  /** First and last Bangkok day, inclusive. */
  fromYmd: string
  toYmd: string
  /** UTC instants: from is inclusive, to is exclusive. */
  fromUtc: string
  toUtc: string
}

export function periodOf(key: PeriodKey, now: Date = new Date()): Period {
  const cur = bangkokMonthKey(now)
  const last = key === 'last' ? shiftMonth(cur, -1) : cur
  const span = key === '3' ? 3 : key === '6' ? 6 : 1
  const months = Array.from({ length: span }, (_, i) => shiftMonth(last, i - span + 1))
  const fromYmd = `${months[0]}-01`
  const toYmd = addDaysYmd(`${shiftMonth(last, 1)}-01`, -1)
  return { months, fromYmd, toYmd, fromUtc: bangkokDayStartUtc(fromYmd), toUtc: bangkokDayStartUtc(toYmd, 1) }
}

/** Bangkok calendar date of an instant, YYYY-MM-DD (no work-day shift). */
export function bangkokYmd(at: Date | string): string {
  return new Date(new Date(at).getTime() + 7 * 3600e3).toISOString().slice(0, 10)
}

export const monthOfYmd = (ymd: string): string => ymd.slice(0, 7)
export const monthOfInstant = (at: string): string => bangkokYmd(at).slice(0, 7)
export const inPeriod = (p: Period, ymd: string): boolean => ymd >= p.fromYmd && ymd <= p.toYmd
