// Asia/Bangkok is fixed UTC+7 (no DST). The work day named D runs D 19:00 -> D+1 18:59.
// Never use local-time getters: everything reads a shifted Date with getUTC*.
import type { DayName } from '@/features/work/types'

export const DAY_ORDER: readonly DayName[] = [
  'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์', 'อาทิตย์', 'ตามวันที่', 'ไม่ระบุวัน', 'จบแล้ว',
]
export const WEEKDAYS: readonly DayName[] = DAY_ORDER.slice(0, 7)
export const EXCLUSIVE_DAYS: readonly DayName[] = ['ตามวันที่', 'ไม่ระบุวัน', 'จบแล้ว']
export const TH_MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'] as const
/** Indexed by getUTCDay(): 0 = Sunday. */
export const TH_DOW = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'] as const

const HOUR = 3600e3
const DAY_MS = 86400e3

const pad = (n: number) => String(n).padStart(2, '0')
const fmt = (y: number, m0: number, d: number) => `${y}-${pad(m0 + 1)}-${pad(d)}`
const ymdOfUtc = (d: Date) => fmt(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
const parseYmd = (ymd: string) => {
  const [y, m, d] = ymd.split('-').map(Number)
  return new Date(Date.UTC(y!, m! - 1, d!))
}
const daysIn = (y: number, m0: number) => new Date(Date.UTC(y, m0 + 1, 0)).getUTCDate()

/** Bangkok wall clock (no work-day shift), read with getUTC*. */
const wall = (now: Date) => new Date(now.getTime() + 7 * HOUR)
/** Effective (work-day) clock: Bangkok wall minus 19h, read with getUTC*. */
const eff = (now: Date) => new Date(now.getTime() + 7 * HOUR - 19 * HOUR)

export function workDay(now: Date = new Date()): { ymd: string; weekdayIndex: number; weekday: DayName } {
  const e = eff(now)
  const weekdayIndex = (e.getUTCDay() + 6) % 7
  return { ymd: ymdOfUtc(e), weekdayIndex, weekday: WEEKDAYS[weekdayIndex]! }
}

export function weekStartOf(ymd: string): string {
  const d = parseYmd(ymd)
  return ymdOfUtc(new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * DAY_MS))
}

export function weekStart(now: Date = new Date()): string {
  return weekStartOf(workDay(now).ymd)
}

/** True when the weekday is earlier in the work week than today. False for non-weekday names. */
export function dayHasPassed(day: DayName, now: Date = new Date()): boolean {
  const i = WEEKDAYS.indexOf(day)
  return i >= 0 && i < workDay(now).weekdayIndex
}

const cleanDates = (monthDates: number[]) =>
  [...new Set(monthDates.filter((n) => Number.isInteger(n) && n >= 1 && n <= 31))].sort((a, b) => a - b)

/** Latest real date (skipping day-of-month that does not exist) <= effective today, looking back 3 months. */
export function currentOccurrence(monthDates: number[], now: Date = new Date()): string | null {
  const dates = cleanDates(monthDates)
  if (dates.length === 0) return null
  const today = workDay(now).ymd
  const [ty, tm] = today.split('-').map(Number) as [number, number]
  for (let k = 0; k <= 3; k++) {
    const t = new Date(Date.UTC(ty, tm - 1 - k, 1))
    const y = t.getUTCFullYear()
    const m0 = t.getUTCMonth()
    const dim = daysIn(y, m0)
    for (let i = dates.length - 1; i >= 0; i--) {
      const d = dates[i]!
      if (d > dim) continue
      const s = fmt(y, m0, d)
      if (s <= today) return s
    }
  }
  return null
}

/** First real date > effective today within 3 months ahead. */
export function nextOccurrence(monthDates: number[], now: Date = new Date()): string | null {
  const dates = cleanDates(monthDates)
  if (dates.length === 0) return null
  const today = workDay(now).ymd
  const [ty, tm] = today.split('-').map(Number) as [number, number]
  for (let k = 0; k <= 3; k++) {
    const t = new Date(Date.UTC(ty, tm - 1 + k, 1))
    const y = t.getUTCFullYear()
    const m0 = t.getUTCMonth()
    const dim = daysIn(y, m0)
    for (const d of dates) {
      if (d > dim) continue
      const s = fmt(y, m0, d)
      if (s > today) return s
    }
  }
  return null
}

type ByDate = { days: readonly DayName[]; monthDates: number[]; monthDatesSince: string | null }

const isByDate = (s: Pick<ByDate, 'days'>) => s.days.includes('ตามวันที่')

export function isDateToday(s: Pick<ByDate, 'days' | 'monthDates'>, now: Date = new Date()): boolean {
  return isByDate(s) && currentOccurrence(s.monthDates, now) === workDay(now).ymd
}

/** Occurrence exists, is before today, and is not older than monthDatesSince (anti back-warn). */
export function dateOccPassed(s: ByDate, now: Date = new Date()): boolean {
  if (!isByDate(s)) return false
  const occ = currentOccurrence(s.monthDates, now)
  if (!occ || occ >= workDay(now).ymd) return false
  return !s.monthDatesSince || occ >= s.monthDatesSince
}

export function isPaused(pauseUntil: string | null | undefined, now: Date = new Date()): boolean {
  return !!pauseUntil && workDay(now).ymd < pauseUntil
}

/** Plain Bangkok calendar month, no work-day shift. */
export function bangkokMonthKey(now: Date = new Date()): string {
  const w = wall(now)
  return `${w.getUTCFullYear()}-${pad(w.getUTCMonth() + 1)}`
}

/** Plain 24h days since the LC check; null when never/invalid. */
export function lcDaysAgo(at: string | null | undefined, now: Date = new Date()): number | null {
  if (!at) return null
  const t = new Date(at).getTime()
  if (Number.isNaN(t)) return null
  return Math.max(0, Math.floor((now.getTime() - t) / DAY_MS))
}

export const LC_RECHECK_DAYS = 30

export function lcIsDue(at: string | null | undefined, now: Date = new Date()): boolean {
  const d = lcDaysAgo(at, now)
  return d === null || d >= LC_RECHECK_DAYS
}

const be2 = (year: number) => pad((year + 543) % 100)

/** "ส. 12 ก.ย." (+ Buddhist 2-digit year when not the current effective year). */
export function thaiDateLabel(ymd: string, now: Date = new Date()): string {
  const d = parseYmd(ymd)
  const base = `${TH_DOW[d.getUTCDay()]} ${d.getUTCDate()} ${TH_MON[d.getUTCMonth()]}`
  return d.getUTCFullYear() === eff(now).getUTCFullYear() ? base : `${base} ${be2(d.getUTCFullYear())}`
}

/** "2 พ.ย. 69" on the plain Bangkok calendar. */
export function fmtShortDate(iso: string): string {
  const w = wall(new Date(iso))
  return `${w.getUTCDate()} ${TH_MON[w.getUTCMonth()]} ${be2(w.getUTCFullYear())}`
}

/** Calendar arithmetic on a YYYY-MM-DD string (no timezone involved). */
export function addDaysYmd(ymd: string, days: number): string {
  return ymdOfUtc(new Date(parseYmd(ymd).getTime() + days * DAY_MS))
}
