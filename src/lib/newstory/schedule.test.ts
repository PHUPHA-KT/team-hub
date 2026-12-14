import { describe, expect, test } from 'vitest'
import {
  SCHEDULE_STATUS, bkkToday, byNextAsc, byOpenDesc, countdown, daysUntil, nextDate, shortDate,
  type ScheduleStatus,
} from '@/lib/newstory/schedule'

const e = (o: Partial<{ openDate: string | null; firstDate: string | null; status: ScheduleStatus }> = {}) => ({
  openDate: null, firstDate: null, status: 'planned' as ScheduleStatus, ...o,
})

describe('bkkToday / daysUntil (fixed instants, TZ independent)', () => {
  const late = new Date('2026-12-20T16:30:00Z') // 23:30 Bangkok on the 20th
  const next = new Date('2026-12-20T17:00:00Z') // 00:00 Bangkok on the 21st
  test('bkkToday', () => {
    expect(bkkToday(late)).toBe('2026-12-20')
    expect(bkkToday(next)).toBe('2026-12-21')
  })
  test('daysUntil at the boundary', () => {
    expect(daysUntil('2026-12-20', late)).toBe(0)
    expect(daysUntil('2026-12-20', next)).toBe(-1)
    expect(daysUntil('2027-01-02', late)).toBe(13)
  })
  test('countdown at the boundary', () => {
    const entry = e({ openDate: '2026-12-20' })
    expect(countdown(entry, late)).toEqual({ text: 'วันนี้', tone: 'today' })
    expect(countdown(entry, next)).toEqual({ text: 'เลยมา 1 วัน', tone: 'overdue' })
  })
})

describe('countdown', () => {
  const now = new Date('2026-12-10T05:00:00Z')
  test('tones and text', () => {
    expect(countdown(e({ openDate: '2026-12-12' }), now)).toEqual({ text: 'อีก 2 วัน', tone: 'soon' })
    expect(countdown(e({ openDate: '2026-12-13' }), now)).toEqual({ text: 'อีก 3 วัน', tone: 'soon' })
    expect(countdown(e({ openDate: '2026-12-14' }), now)).toEqual({ text: 'อีก 4 วัน', tone: 'plain' })
    expect(countdown(e({ openDate: '2026-12-01' }), now)).toEqual({ text: 'เลยมา 9 วัน', tone: 'overdue' })
  })
  test('prefixes when firstDate is set', () => {
    expect(countdown(e({ firstDate: '2026-12-12', openDate: '2026-12-30' }), now)).toEqual({
      text: 'ตอนแรก อีก 2 วัน', tone: 'soon',
    })
    expect(countdown(e({ firstDate: '2026-12-12', openDate: '2026-12-30', status: 'firstout' }), now)).toEqual({
      text: 'ที่เหลือ อีก 20 วัน', tone: 'plain',
    })
  })
  test('null when opened or undated', () => {
    expect(countdown(e({ openDate: '2026-12-12', status: 'opened' }), now)).toBeNull()
    expect(countdown(e(), now)).toBeNull()
  })
})

describe('nextDate', () => {
  test('first_date until firstout', () => {
    expect(nextDate(e({ firstDate: '2026-12-01', openDate: '2026-12-20' }))).toBe('2026-12-01')
    expect(nextDate(e({ firstDate: '2026-12-01', openDate: '2026-12-20', status: 'preparing' }))).toBe('2026-12-01')
    expect(nextDate(e({ firstDate: '2026-12-01', openDate: '2026-12-20', status: 'firstout' }))).toBe('2026-12-20')
  })
  test('falls back to openDate / null', () => {
    expect(nextDate(e({ openDate: '2026-12-20' }))).toBe('2026-12-20')
    expect(nextDate(e())).toBeNull()
  })
  test('opened is null', () => expect(nextDate(e({ openDate: '2026-12-20', status: 'opened' }))).toBeNull())
})

describe('comparators', () => {
  test('byNextAsc: ascending, undated last', () => {
    const list = [e(), e({ openDate: '2026-12-20' }), e({ firstDate: '2026-12-01', openDate: '2027-01-01' })]
    expect(list.sort(byNextAsc).map(nextDate)).toEqual(['2026-12-01', '2026-12-20', null])
  })
  test('byOpenDesc: descending, undated last', () => {
    const list = [e(), e({ openDate: '2026-12-01' }), e({ openDate: '2026-12-20' })]
    expect(list.sort(byOpenDesc).map((x) => x.openDate)).toEqual(['2026-12-20', '2026-12-01', null])
  })
})

describe('meta and shortDate', () => {
  test('status meta', () => {
    expect(SCHEDULE_STATUS.planned.label).toBe('วางแผนไว้')
    expect(SCHEDULE_STATUS.planned.bg).toContain('#eaf2fd')
    expect(SCHEDULE_STATUS.planned.fg).toContain('#1c6fd1')
    expect(SCHEDULE_STATUS.preparing.label).toBe('กำลังเตรียม')
    expect(SCHEDULE_STATUS.preparing.bg).toContain('#fdf3e3')
    expect(SCHEDULE_STATUS.preparing.fg).toContain('#b9791b')
    expect(SCHEDULE_STATUS.firstout.label).toBe('ตอนแรกออกแล้ว')
    expect(SCHEDULE_STATUS.firstout.bg).toContain('#f1ecfa')
    expect(SCHEDULE_STATUS.firstout.fg).toContain('#6a3fb3')
    expect(SCHEDULE_STATUS.opened.label).toBe('เปิดแล้ว')
    expect(SCHEDULE_STATUS.opened.bg).toContain('#e6f7ee')
    expect(SCHEDULE_STATUS.opened.fg).toContain('#1a9c6b')
  })
  test('shortDate', () => {
    expect(shortDate('2026-11-02')).toBe('2 พ.ย. 69')
    expect(shortDate('2026-12-31')).toBe('31 ธ.ค. 69')
  })
})
