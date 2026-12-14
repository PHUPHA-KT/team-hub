import type { LegacySource } from './types'

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** A backup row is `{value}`; the value is parsed JSON or a raw string. */
function rowValue(keys: Record<string, unknown>, key: string): unknown {
  if (!(key in keys)) return undefined
  const row = keys[key]
  const v = isObj(row) && 'value' in row ? row.value : row
  if (typeof v !== 'string') return v
  try {
    return JSON.parse(v) as unknown
  } catch {
    return v
  }
}

const rawText = (keys: Record<string, unknown>, key: string): string | null => {
  const row = keys[key]
  const v = isObj(row) && 'value' in row ? row.value : row
  return typeof v === 'string' || typeof v === 'number' ? String(v) : null
}

const YMD = /^\d{4}-\d{2}-\d{2}$/
const ymdOrNull = (v: unknown): string | null => (typeof v === 'string' && YMD.test(v.trim()) ? v.trim() : null)

export function parseSource(json: unknown): LegacySource {
  if (isObj(json) && isObj(json.keys)) {
    const keys = json.keys
    const appdata = rowValue(keys, 'appdata')
    if (!isObj(appdata)) {
      if ('stg_appdata' in keys) throw new Error('ไฟล์นี้เป็นข้อมูล staging (stg_) ห้ามย้าย')
      throw new Error('ไม่พบ appdata')
    }
    const splitNext: Record<string, number> = {}
    for (const k of Object.keys(keys)) {
      const m = /^split_next(?:_(\d+))?$/.exec(k)
      if (!m) continue
      const n = Number.parseInt(rawText(keys, k) ?? '', 10)
      if (Number.isFinite(n)) splitNext[m[1] ?? '1'] = n
    }
    const note = rawText(keys, 'schedule_note')
    return {
      appdata,
      splitNext,
      scheduleNote: note !== null && note.trim() !== '' ? note : null,
      lastResetWeek: ymdOrNull(rawText(keys, 'last_reset_week')),
      format: 'raw',
    }
  }
  if (isObj(json) && isObj(json.data)) {
    return { appdata: json.data, splitNext: {}, scheduleNote: null, lastResetWeek: ymdOrNull(json.resetWeek), format: 'export' }
  }
  throw new Error('ไม่พบ appdata')
}
