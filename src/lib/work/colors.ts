// The only place hard-coded colours are allowed (legacy badge / status / day-pill maps, Ref §1).
import type { DayName, DropReason, Status } from '@/features/work/types'

export interface Swatch {
  bg: string
  fg: string
}

/**
 * A badge / pill / header colour pair that suits both themes. Light theme keeps the legacy
 * pale background + strong text; dark theme uses a translucent tint of the text colour and a
 * lighter text, so badges don't glare on the dark page. Relies on `color-scheme` set per theme.
 */
function tone(bg: string, fg: string): Swatch {
  return {
    bg: `light-dark(${bg}, color-mix(in srgb, ${fg} 22%, transparent))`,
    fg: `light-dark(${fg}, color-mix(in srgb, ${fg} 55%, white))`,
  }
}

export const STATUS_META: Record<Status, Swatch & { label: string }> = {
  pending: { label: 'ยังไม่ทำ', ...tone('#f1f3f6', '#5b6472') },
  done: { label: 'ทำแล้ว', ...tone('#e6f7ee', '#1a9c6b') },
  skipped: { label: 'งด', ...tone('#fdf3e3', '#b9791b') },
  delayed: { label: 'เลื่อน', ...tone('#f1eafd', '#7b3fd4') },
}

export const DROP_META: Record<DropReason, Swatch & { label: string }> = {
  ended: { label: 'จบซีซั่น', ...tone('#eef1f6', '#5b6472') },
  lc: { label: 'LC (ถูกลิขสิทธิ์)', ...tone('#fdeaea', '#c0392b') },
  hiatus: { label: 'งดไม่มีกำหนด', ...tone('#f1eafd', '#7b3fd4') },
  finished: { label: 'จบแล้ว', ...tone('#e6f7ee', '#1a9c6b') },
}

/** Order of the "change reason" picker. */
export const DROP_ORDER_CHANGE: DropReason[] = ['ended', 'lc', 'hiatus', 'finished']
/** Order of the "drop story" picker. */
export const DROP_ORDER_DROP: DropReason[] = ['ended', 'finished', 'lc', 'hiatus']

export const DAY_PILL: Record<DayName, Swatch> = {
  จันทร์: { ...tone('#fdecec', '#c0392b') },
  อังคาร: { ...tone('#fdf3e3', '#b9791b') },
  พุธ: { ...tone('#eafaf0', '#1a9c6b') },
  พฤหัสบดี: { ...tone('#f1eafd', '#7b3fd4') },
  ศุกร์: { ...tone('#eaf2fd', '#1c6fd1') },
  เสาร์: { ...tone('#fdf1e6', '#e07a29') },
  อาทิตย์: { ...tone('#fdecec', '#c0392b') },
  ตามวันที่: { ...tone('#e4f5f7', '#0e7c86') },
  ไม่ระบุวัน: { ...tone('#f1f3f6', '#8a94a3') },
  จบแล้ว: { ...tone('#f1f3f6', '#5b6472') },
}

/** Source-site badges, keyed by the label sourceInfo() returns for known hosts. */
export const SOURCE_COLORS: Record<string, Swatch> = {
  LZ: { ...tone('#fdecec', '#c0392b') },
  RIDI: { ...tone('#e6f0fb', '#1f5fbf') },
  KKO: { ...tone('#fff6d6', '#9a6d00') },
  TT: { ...tone('#e8f7f1', '#1a7f57') },
  MRB: { ...tone('#eaf2ff', '#2b4c8c') },
  MD: { ...tone('#fdeee6', '#b3541e') },
  THS: { ...tone('#f1ecfa', '#6a3fb3') },
  VTX: { ...tone('#f1ecfa', '#6a3fb3') },
  ASR: { ...tone('#e4f5f7', '#0e7c86') },
}
export const SOURCE_UNKNOWN: Swatch = { ...tone('#f1f3f6', '#5b6472') }

/** Text colour on the backlog count badge. */
export const BACKLOG_COUNT_FG = '#ffffff'

/** Backlog count badge colour: >=10, >=6, >=3, else. */
export function backlogCountColor(n: number): string {
  if (n >= 10) return '#641e16'
  if (n >= 6) return '#922b21'
  if (n >= 3) return '#c0392b'
  return '#e0403a'
}

/** Person group-header colours, cycling by member index across all teams (Ref §2). */
export const PERSON_COLORS: Swatch[] = [
  { ...tone('#e6f0fb', '#1f5fbf') },
  { ...tone('#e6f7ee', '#1a9c6b') },
  { ...tone('#f1eafd', '#7b3fd4') },
  { ...tone('#fdf1e6', '#e07a29') },
]
export const PERSON_UNASSIGNED: Swatch = { ...tone('#f1f3f6', '#5b6472') }

/** Schedule entry status colours (Ref §7.2). */
export const SCHEDULE_STATUS_COLORS = {
  planned: { ...tone('#eaf2fd', '#1c6fd1') },
  preparing: { ...tone('#fdf3e3', '#b9791b') },
  firstout: { ...tone('#f1ecfa', '#6a3fb3') },
  opened: { ...tone('#e6f7ee', '#1a9c6b') },
} as const satisfies Record<'planned' | 'preparing' | 'firstout' | 'opened', Swatch>

/** Countdown badge backgrounds (Ref §7.4); 'plain' has no badge. */
export const COUNTDOWN_BADGE = {
  overdue: '#e0403a',
  today: '#e07a29',
  soon: '#b9791b',
} as const
