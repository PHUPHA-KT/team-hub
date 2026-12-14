// Schedule rules. Countdown uses the plain Bangkok calendar date (Ref §7.4): NO 20:00 work-day shift.
// Never use local-time getters; Bangkok is fixed UTC+7, read with getUTC* after the shift.
import { SCHEDULE_STATUS_COLORS, type Swatch } from '@/lib/work/colors'
import { fmtShortDate } from '@/lib/work/time'

export type ScheduleStatus = 'planned' | 'preparing' | 'firstout' | 'opened'

export interface ScheduleLike {
  openDate: string | null
  firstDate: string | null
  status: ScheduleStatus
}

export const SCHEDULE_STATUS: Record<ScheduleStatus, Swatch & { label: string }> = {
  planned: { label: 'วางแผนไว้', ...SCHEDULE_STATUS_COLORS.planned },
  preparing: { label: 'กำลังเตรียม', ...SCHEDULE_STATUS_COLORS.preparing },
  firstout: { label: 'ตอนแรกออกแล้ว', ...SCHEDULE_STATUS_COLORS.firstout },
  opened: { label: 'เปิดแล้ว', ...SCHEDULE_STATUS_COLORS.opened },
}

const DAY_MS = 86400e3
const ymdMs = (ymd: string) => {
  const [y, m, d] = ymd.split('-').map(Number)
  return Date.UTC(y!, m! - 1, d!)
}

/** Plain Bangkok calendar date YYYY-MM-DD. */
export function bkkToday(now: Date): string {
  return new Date(now.getTime() + 7 * 3600e3).toISOString().slice(0, 10)
}

export function daysUntil(ymd: string, now: Date): number {
  return Math.round((ymdMs(ymd) - ymdMs(bkkToday(now))) / DAY_MS)
}

/** first_date until the first episode is out, then open_date; null once opened. */
export function nextDate(e: ScheduleLike): string | null {
  if (e.status === 'opened') return null
  if (e.firstDate && e.status !== 'firstout') return e.firstDate
  return e.openDate
}

export type CountdownTone = 'overdue' | 'today' | 'soon' | 'plain'

export function countdown(e: ScheduleLike, now: Date): { text: string; tone: CountdownTone } | null {
  const target = nextDate(e)
  if (!target) return null
  const pre = e.firstDate ? (target === e.firstDate ? 'ตอนแรก ' : 'ที่เหลือ ') : ''
  const d = daysUntil(target, now)
  if (d < 0) return { text: `${pre}เลยมา ${-d} วัน`, tone: 'overdue' }
  if (d === 0) return { text: `${pre}วันนี้`, tone: 'today' }
  return { text: `${pre}อีก ${d} วัน`, tone: d <= 3 ? 'soon' : 'plain' }
}

const cmpNullLast = (a: string | null, b: string | null, dir: 1 | -1) => {
  if (a === b) return 0
  if (a === null) return 1
  if (b === null) return -1
  return a < b ? -dir : dir
}

export const byNextAsc = (a: ScheduleLike, b: ScheduleLike) => cmpNullLast(nextDate(a), nextDate(b), 1)
export const byOpenDesc = (a: ScheduleLike, b: ScheduleLike) => cmpNullLast(a.openDate, b.openDate, -1)

/** "2 พ.ย. 69" from a YYYY-MM-DD (or ISO) string. */
export const shortDate = (iso: string): string => fmtShortDate(iso)
