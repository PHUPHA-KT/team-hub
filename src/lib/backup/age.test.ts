import { describe, expect, test } from 'vitest'
import { backupAgeLabel, bkkStamp, fmtBkkDateTime } from './age'

const now = new Date('2026-12-20T00:00:00Z')
const ago = (h: number) => new Date(now.getTime() - h * 3600e3).toISOString()

describe('backupAgeLabel', () => {
  test('null for no status and for fresh backups', () => {
    expect(backupAgeLabel(null, now)).toBeNull()
    expect(backupAgeLabel(ago(35), now)).toBeNull()
  })
  test('hours from 36 to 47', () => {
    expect(backupAgeLabel(ago(36), now)).toBe('backup ล่าสุด 36 ชม.ก่อน')
    expect(backupAgeLabel(ago(47), now)).toBe('backup ล่าสุด 47 ชม.ก่อน')
  })
  test('days from 48, floored', () => {
    expect(backupAgeLabel(ago(49), now)).toBe('backup ล่าสุด 2 วันก่อน')
    expect(backupAgeLabel(ago(95), now)).toBe('backup ล่าสุด 3 วันก่อน')
  })
})

describe('Bangkok formatting', () => {
  test('date time and file stamp use UTC+7', () => {
    expect(fmtBkkDateTime('2026-12-04T18:30:00Z')).toBe('5 ธ.ค. 01:30')
    expect(bkkStamp(new Date('2026-12-04T18:30:00Z'))).toBe('20261205-0130')
  })
})
