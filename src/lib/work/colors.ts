// The only place hard-coded colours are allowed (legacy badge / status / day-pill maps, Ref §1).
import type { DayName, DropReason, Status } from '@/features/work/types'

export interface Swatch {
  bg: string
  fg: string
}

export const STATUS_META: Record<Status, Swatch & { label: string }> = {
  pending: { label: 'ยังไม่ทำ', bg: '#f1f3f6', fg: '#5b6472' },
  done: { label: 'ทำแล้ว', bg: '#e6f7ee', fg: '#1a9c6b' },
  skipped: { label: 'งด', bg: '#fdf3e3', fg: '#b9791b' },
  delayed: { label: 'เลื่อน', bg: '#f1eafd', fg: '#7b3fd4' },
}

export const DROP_META: Record<DropReason, Swatch & { label: string }> = {
  ended: { label: 'จบซีซั่น', bg: '#eef1f6', fg: '#5b6472' },
  lc: { label: 'LC (ถูกลิขสิทธิ์)', bg: '#fdeaea', fg: '#c0392b' },
  hiatus: { label: 'งดไม่มีกำหนด', bg: '#f1eafd', fg: '#7b3fd4' },
  finished: { label: 'จบแล้ว', bg: '#e6f7ee', fg: '#1a9c6b' },
}

/** Order of the "change reason" picker. */
export const DROP_ORDER_CHANGE: DropReason[] = ['ended', 'lc', 'hiatus', 'finished']
/** Order of the "drop story" picker. */
export const DROP_ORDER_DROP: DropReason[] = ['ended', 'finished', 'lc', 'hiatus']

export const DAY_PILL: Record<DayName, Swatch> = {
  จันทร์: { bg: '#fdecec', fg: '#c0392b' },
  อังคาร: { bg: '#fdf3e3', fg: '#b9791b' },
  พุธ: { bg: '#eafaf0', fg: '#1a9c6b' },
  พฤหัสบดี: { bg: '#f1eafd', fg: '#7b3fd4' },
  ศุกร์: { bg: '#eaf2fd', fg: '#1c6fd1' },
  เสาร์: { bg: '#fdf1e6', fg: '#e07a29' },
  อาทิตย์: { bg: '#fdecec', fg: '#c0392b' },
  ตามวันที่: { bg: '#e4f5f7', fg: '#0e7c86' },
  ไม่ระบุวัน: { bg: '#f1f3f6', fg: '#8a94a3' },
  จบแล้ว: { bg: '#f1f3f6', fg: '#5b6472' },
}

/** Source-site badges, keyed by the label sourceInfo() returns for known hosts. */
export const SOURCE_COLORS: Record<string, Swatch> = {
  LZ: { bg: '#fdecec', fg: '#c0392b' },
  RIDI: { bg: '#e6f0fb', fg: '#1f5fbf' },
  KKO: { bg: '#fff6d6', fg: '#9a6d00' },
  TT: { bg: '#e8f7f1', fg: '#1a7f57' },
  MRB: { bg: '#eaf2ff', fg: '#2b4c8c' },
  MD: { bg: '#fdeee6', fg: '#b3541e' },
  THS: { bg: '#f1ecfa', fg: '#6a3fb3' },
  VTX: { bg: '#f1ecfa', fg: '#6a3fb3' },
  ASR: { bg: '#e4f5f7', fg: '#0e7c86' },
}
export const SOURCE_UNKNOWN: Swatch = { bg: '#f1f3f6', fg: '#5b6472' }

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
  { bg: '#e6f0fb', fg: '#1f5fbf' },
  { bg: '#e6f7ee', fg: '#1a9c6b' },
  { bg: '#f1eafd', fg: '#7b3fd4' },
  { bg: '#fdf1e6', fg: '#e07a29' },
]
export const PERSON_UNASSIGNED: Swatch = { bg: '#f1f3f6', fg: '#5b6472' }

/** Schedule entry status colours (Ref §7.2). */
export const SCHEDULE_STATUS_COLORS = {
  planned: { bg: '#eaf2fd', fg: '#1c6fd1' },
  preparing: { bg: '#fdf3e3', fg: '#b9791b' },
  firstout: { bg: '#f1ecfa', fg: '#6a3fb3' },
  opened: { bg: '#e6f7ee', fg: '#1a9c6b' },
} as const satisfies Record<'planned' | 'preparing' | 'firstout' | 'opened', Swatch>

/** Countdown badge backgrounds (Ref §7.4); 'plain' has no badge. */
export const COUNTDOWN_BADGE = {
  overdue: '#e0403a',
  today: '#e07a29',
  soon: '#b9791b',
} as const
