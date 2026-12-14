import { TH_MON } from '@/lib/work/time'

export const fmtNum = (n: number): string => n.toLocaleString('th-TH', { maximumFractionDigits: 3 })

/** Rounded to a whole baht, `฿` prefix, U+2212 minus. */
export function money(n: number): string {
  const v = Math.round(n || 0)
  return (v < 0 ? '\u2212฿' : '฿') + fmtNum(Math.abs(v))
}

/** '2026-03' -> 'มี.ค. 69'; 'ไม่ระบุ' -> 'ไม่ระบุเดือน'. */
export function monthLabel(key: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(key)
  if (!m) return key === 'ไม่ระบุ' ? 'ไม่ระบุเดือน' : key
  const mon = TH_MON[Number(m[2]) - 1]
  if (!mon) return key
  return `${mon} ${String((Number(m[1]) + 543) % 100).padStart(2, '0')}`
}

export const rateLabel = (rate: number): string => '฿' + rate.toFixed(rate < 1 ? 4 : 2)

export function shiftMonth(key: string, d: number): string {
  const [y, m] = key.split('-').map(Number) as [number, number]
  const t = new Date(Date.UTC(y, m - 1 + d, 1))
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}`
}

export const kLabel = (n: number): string => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n))
