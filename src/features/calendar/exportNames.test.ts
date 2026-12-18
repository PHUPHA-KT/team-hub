import { describe, expect, test } from 'vitest'
import { exportFileName, exportHeader, weekRangeLabel } from './exportNames'

const MON_EVENING = new Date('2026-12-14T14:00:00Z') // Mon 21:00 Bangkok -> Monday work day
const SUN_NIGHT = new Date('2026-12-20T14:00:00Z') // Sun 21:00 Bangkok

describe('export helpers', () => {
  test('week range is Monday to Sunday', () => {
    expect(weekRangeLabel(MON_EVENING)).toBe('14/12–20/12')
    expect(weekRangeLabel(SUN_NIGHT)).toBe('14/12–20/12')
  })

  test('week range crosses a month boundary', () => {
    expect(weekRangeLabel(new Date('2026-12-30T14:00:00Z'))).toBe('28/12–3/1')
  })

  test('header for the team and for one person', () => {
    expect(exportHeader({ teamName: 'ทีม1', now: MON_EVENING })).toBe('ตารางงาน · ทีม1 · สัปดาห์ 14/12–20/12')
    expect(exportHeader({ teamName: null, now: MON_EVENING })).toBe('ตารางงาน · ทุกทีม · สัปดาห์ 14/12–20/12')
    expect(exportHeader({ teamName: 'ทีม1', personName: 'สมชาย', now: MON_EVENING })).toBe('ตารางงาน · ทีม1 · สัปดาห์ 14/12–20/12 · สมชาย')
  })

  test('file names use the Bangkok work day and strip unsafe characters', () => {
    expect(exportFileName('team', null, MON_EVENING)).toBe('ตารางงาน-ทีม-2026-12-14.png')
    expect(exportFileName('mine', 'สมชาย', MON_EVENING)).toBe('ตารางงาน-สมชาย-2026-12-14.png')
    expect(exportFileName('mine', 'a/b:c', MON_EVENING)).toBe('ตารางงาน-abc-2026-12-14.png')
    // 01:00 Bangkok Tuesday is still Monday's work day
    expect(exportFileName('team', null, new Date('2026-12-14T18:00:00Z'))).toBe('ตารางงาน-ทีม-2026-12-14.png')
  })
})
