import { describe, expect, it } from 'vitest'
import { parseSource } from './source'

const appdata = { recurring_stories: [], teams: [] }

describe('parseSource', () => {
  it('reads the raw app_kv backup shape', () => {
    const src = parseSource({
      keys: {
        appdata: { value: appdata },
        split_next: { value: '2' },
        split_next_3: { value: '1' },
        schedule_note: { value: 'โน้ตตัวอย่าง' },
        last_reset_week: { value: '2026-12-07' },
      },
    })
    expect(src.format).toBe('raw')
    expect(src.splitNext).toEqual({ '1': 2, '3': 1 })
    expect(src.scheduleNote).toBe('โน้ตตัวอย่าง')
    expect(src.lastResetWeek).toBe('2026-12-07')
    expect(src.appdata).toEqual(appdata)
  })

  it('parses stringified appdata', () => {
    const src = parseSource({ keys: { appdata: { value: JSON.stringify(appdata) } } })
    expect(src.appdata).toEqual(appdata)
    expect(src.scheduleNote).toBeNull()
    expect(src.lastResetWeek).toBeNull()
    expect(src.splitNext).toEqual({})
  })

  it('reads the export shape', () => {
    const src = parseSource({ data: appdata, resetWeek: '2026-12-07' })
    expect(src.format).toBe('export')
    expect(src.lastResetWeek).toBe('2026-12-07')
    expect(src.appdata).toEqual(appdata)
    expect(src.splitNext).toEqual({})
  })

  it('refuses a staging-only source', () => {
    expect(() => parseSource({ keys: { stg_appdata: { value: appdata } } })).toThrow(
      'ไฟล์นี้เป็นข้อมูล staging (stg_) ห้ามย้าย',
    )
  })

  it('throws when there is no appdata', () => {
    expect(() => parseSource({ foo: 1 })).toThrow('ไม่พบ appdata')
    expect(() => parseSource({ keys: {} })).toThrow('ไม่พบ appdata')
    expect(() => parseSource(null)).toThrow('ไม่พบ appdata')
  })
})
