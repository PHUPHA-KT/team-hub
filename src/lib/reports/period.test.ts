import { describe, expect, test } from 'vitest'
import { bangkokYmd, inPeriod, monthOfInstant, periodOf } from './period'

const NOW = new Date('2026-12-15T05:00:00Z')

describe('periodOf', () => {
  test('เดือนนี้ covers the whole Bangkok month as UTC bounds', () => {
    expect(periodOf('this', NOW)).toEqual({
      months: ['2026-12'], fromYmd: '2026-12-01', toYmd: '2026-12-31',
      fromUtc: '2026-11-30T17:00:00.000Z', toUtc: '2026-12-31T17:00:00.000Z',
    })
  })
  test('uses the Bangkok month, not UTC: 18:00Z on the 30th is already 1 December', () => {
    expect(periodOf('this', new Date('2026-11-30T18:00:00Z')).months).toEqual(['2026-12'])
    expect(periodOf('this', new Date('2026-11-30T16:59:00Z')).months).toEqual(['2026-11'])
  })
  test('เดือนที่แล้ว is only the previous month', () => {
    const p = periodOf('last', NOW)
    expect(p.months).toEqual(['2026-11'])
    expect(p.fromYmd).toBe('2026-11-01')
    expect(p.toYmd).toBe('2026-11-30')
    expect(p.toUtc).toBe('2026-11-30T17:00:00.000Z')
  })
  test('3 and 6 months end at the current month and cross the year boundary', () => {
    expect(periodOf('3', NOW).months).toEqual(['2026-10', '2026-11', '2026-12'])
    const p = periodOf('6', new Date('2027-02-10T05:00:00Z'))
    expect(p.months).toEqual(['2026-09', '2026-10', '2026-11', '2026-12', '2027-01', '2027-02'])
    expect(p.fromYmd).toBe('2026-09-01')
    expect(p.toYmd).toBe('2027-02-28')
  })
  test('last day of February in a leap year', () => {
    expect(periodOf('this', new Date('2028-02-10T05:00:00Z')).toYmd).toBe('2028-02-29')
    expect(periodOf('last', new Date('2028-03-01T05:00:00Z')).toYmd).toBe('2028-02-29')
  })
})

describe('helpers', () => {
  test('bangkokYmd / monthOfInstant shift by +7h', () => {
    expect(bangkokYmd('2026-12-14T17:00:00Z')).toBe('2026-12-15')
    expect(monthOfInstant('2026-11-30T17:30:00Z')).toBe('2026-12')
  })
  test('inPeriod is inclusive on both ends', () => {
    const p = periodOf('this', NOW)
    expect(inPeriod(p, '2026-12-01')).toBe(true)
    expect(inPeriod(p, '2026-12-31')).toBe(true)
    expect(inPeriod(p, '2026-11-30')).toBe(false)
    expect(inPeriod(p, '2027-01-01')).toBe(false)
  })
})
