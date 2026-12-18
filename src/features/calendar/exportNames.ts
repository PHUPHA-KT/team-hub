import { addDaysYmd, weekStart, workDay } from '@/lib/work/time'

export type ExportKind = 'team' | 'mine'

/** "2026-12-14" -> "14/12" */
const dm = (ymd: string) => {
  const [, m, d] = ymd.split('-').map(Number)
  return `${d}/${m}`
}

export function weekRangeLabel(now: Date = new Date()): string {
  const start = weekStart(now)
  return `${dm(start)}–${dm(addDaysYmd(start, 6))}`
}

export function exportHeader(opts: { teamName?: string | null; personName?: string | null; now?: Date }): string {
  const head = `ตารางงาน · ${opts.teamName || 'ทุกทีม'} · สัปดาห์ ${weekRangeLabel(opts.now)}`
  return opts.personName ? `${head} · ${opts.personName}` : head
}

export function exportFileName(kind: ExportKind, personName?: string | null, now: Date = new Date()): string {
  const who = kind === 'mine' ? (personName ?? '').replace(/[\\/:*?"<>|]/g, '').trim() || 'ของฉัน' : 'ทีม'
  return `ตารางงาน-${who}-${workDay(now).ymd}.png`
}
