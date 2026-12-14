import { describe, expect, it } from 'vitest'
import {
  bangkokMonthKey,
  currentOccurrence,
  dateOccPassed,
  dayHasPassed,
  fmtShortDate,
  isDateToday,
  isPaused,
  lcDaysAgo,
  lcIsDue,
  nextOccurrence,
  thaiDateLabel,
  weekStart,
  weekStartOf,
  workDay,
} from './time'

const at = (iso: string) => new Date(iso)

describe('workDay / weekStart (19:00 Bangkok cut)', () => {
  it('Mon 18:59 BKK is still Sunday', () => {
    expect(workDay(at('2026-12-14T11:59:00Z'))).toEqual({ ymd: '2026-12-13', weekdayIndex: 6, weekday: 'อาทิตย์' })
  })
  it('Mon 19:00 BKK flips to Monday', () => {
    expect(workDay(at('2026-12-14T12:00:00Z'))).toEqual({ ymd: '2026-12-14', weekdayIndex: 0, weekday: 'จันทร์' })
  })
  it('weekStart flips at Monday 19:00', () => {
    expect(weekStart(at('2026-12-14T11:59:00Z'))).toBe('2026-12-07')
    expect(weekStart(at('2026-12-14T12:00:00Z'))).toBe('2026-12-14')
  })
  it('weekStartOf gives the Monday of any date', () => {
    expect(weekStartOf('2026-12-13')).toBe('2026-12-07')
    expect(weekStartOf('2026-12-14')).toBe('2026-12-14')
    expect(weekStartOf('2027-01-01')).toBe('2026-12-28')
  })
  it('dayHasPassed compares weekday index only for weekdays', () => {
    const wed = at('2026-12-16T14:00:00Z') // Wed 21:00 BKK
    expect(dayHasPassed('จันทร์', wed)).toBe(true)
    expect(dayHasPassed('พุธ', wed)).toBe(false)
    expect(dayHasPassed('ตามวันที่', wed)).toBe(false)
    expect(dayHasPassed('จบแล้ว', wed)).toBe(false)
  })
})

describe('by-date occurrences', () => {
  it('skips a 31st in a 30-day month and reaches back', () => {
    expect(currentOccurrence([31], at('2026-12-01T13:00:00Z'))).toBe('2026-10-31')
  })
  it('picks the latest date not after today', () => {
    expect(currentOccurrence([8, 18, 28], at('2026-12-14T13:00:00Z'))).toBe('2026-12-08')
    expect(nextOccurrence([8, 18, 28], at('2026-12-14T13:00:00Z'))).toBe('2026-12-18')
  })
  it('today itself counts as the current occurrence', () => {
    expect(currentOccurrence([14], at('2026-12-14T13:00:00Z'))).toBe('2026-12-14')
  })
  it('returns null for empty dates', () => {
    expect(currentOccurrence([], at('2026-12-14T13:00:00Z'))).toBeNull()
    expect(nextOccurrence([], at('2026-12-14T13:00:00Z'))).toBeNull()
  })
  it('wraps across year boundary', () => {
    expect(currentOccurrence([20], at('2027-01-05T13:00:00Z'))).toBe('2026-12-20')
    expect(nextOccurrence([2], at('2026-12-14T13:00:00Z'))).toBe('2027-01-02')
  })
  it('isDateToday / dateOccPassed', () => {
    const s = { days: ['ตามวันที่' as const], monthDates: [8, 18, 28], monthDatesSince: null }
    expect(isDateToday(s, at('2026-12-18T13:00:00Z'))).toBe(true)
    expect(isDateToday(s, at('2026-12-14T13:00:00Z'))).toBe(false)
    expect(dateOccPassed(s, at('2026-12-14T13:00:00Z'))).toBe(true) // 12-08 < today
    expect(dateOccPassed(s, at('2026-12-18T13:00:00Z'))).toBe(false) // occurrence is today
    expect(dateOccPassed({ ...s, monthDatesSince: '2026-12-10' }, at('2026-12-14T13:00:00Z'))).toBe(false)
    expect(dateOccPassed({ ...s, days: ['จันทร์' as const] }, at('2026-12-14T13:00:00Z'))).toBe(false)
  })
})

describe('pause', () => {
  it('is paused until the effective date reaches pauseUntil', () => {
    expect(isPaused('2026-12-15', at('2026-12-15T11:00:00Z'))).toBe(true)
    expect(isPaused('2026-12-15', at('2026-12-15T12:00:00Z'))).toBe(false)
    expect(isPaused(null, at('2026-12-15T11:00:00Z'))).toBe(false)
  })
})

describe('plain Bangkok calendar helpers (no work-day shift)', () => {
  it('bangkokMonthKey', () => {
    expect(bangkokMonthKey(at('2026-11-30T16:59:00Z'))).toBe('2026-11')
    expect(bangkokMonthKey(at('2026-11-30T17:00:00Z'))).toBe('2026-12')
  })
  it('lc days', () => {
    const now = at('2026-12-14T00:00:00Z')
    expect(lcDaysAgo(null, now)).toBeNull()
    expect(lcDaysAgo('garbage', now)).toBeNull()
    expect(lcDaysAgo('2026-12-14T01:00:00Z', now)).toBe(0)
    expect(lcDaysAgo('2026-11-14T00:00:00Z', now)).toBe(30)
    expect(lcIsDue(null, now)).toBe(true)
    expect(lcIsDue('2026-11-15T00:00:00Z', now)).toBe(false)
    expect(lcIsDue('2026-11-14T00:00:00Z', now)).toBe(true)
  })
  it('thaiDateLabel / fmtShortDate', () => {
    const now = at('2026-12-14T13:00:00Z')
    expect(thaiDateLabel('2026-12-19', now)).toBe('ส. 19 ธ.ค.')
    expect(thaiDateLabel('2027-01-02', now)).toBe('ส. 2 ม.ค. 70')
    expect(fmtShortDate('2026-11-02T03:00:00Z')).toBe('2 พ.ย. 69')
  })
})
