import { TH_MON } from '@/lib/work/time'

const HOUR = 3600e3
export const BACKUP_STALE_HOURS = 36

/** Warning copy for a stale backup; null when there is no status or it is under 36 hours old. */
export function backupAgeLabel(at: string | null, now: Date): string | null {
  if (!at) return null
  const t = new Date(at).getTime()
  if (Number.isNaN(t)) return null
  const hours = Math.floor((now.getTime() - t) / HOUR)
  if (hours < BACKUP_STALE_HOURS) return null
  return hours < 48 ? `backup ล่าสุด ${hours} ชม.ก่อน` : `backup ล่าสุด ${Math.floor(hours / 24)} วันก่อน`
}

const pad = (n: number) => String(n).padStart(2, '0')
const bkk = (iso: string) => new Date(new Date(iso).getTime() + 7 * HOUR)

/** "5 ธ.ค. 14:30" in Bangkok time. */
export function fmtBkkDateTime(iso: string): string {
  const w = bkk(iso)
  return `${w.getUTCDate()} ${TH_MON[w.getUTCMonth()]} ${pad(w.getUTCHours())}:${pad(w.getUTCMinutes())}`
}

/** "YYYYMMDD-HHmm" in Bangkok time, for file names. */
export function bkkStamp(now: Date): string {
  const w = new Date(now.getTime() + 7 * HOUR)
  return `${w.getUTCFullYear()}${pad(w.getUTCMonth() + 1)}${pad(w.getUTCDate())}-${pad(w.getUTCHours())}${pad(w.getUTCMinutes())}`
}
