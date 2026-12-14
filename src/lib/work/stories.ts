import type { BacklogEp, DayName, Status, StatusMap, Story } from '@/features/work/types'
import {
  bangkokMonthKey,
  currentOccurrence,
  dateOccPassed,
  dayHasPassed,
  isDateToday,
  isPaused,
  WEEKDAYS,
  workDay,
} from './time'
import { sortEpisodes } from './episodes'

// ── names ────────────────────────────────────────────────────────────────────
type Named = Pick<Story, 'name' | 'origName'>

export const displayName = (s: Named): string => s.name || s.origName || ''

export const copyNameText = (s: Pick<Story, 'code' | 'name' | 'origName'>): string =>
  [s.code, displayName(s)].filter(Boolean).join(' · ')

/** Search match on code, translated name or original name (case-insensitive). Empty query matches all. */
export function nameMatches(s: Pick<Story, 'code' | 'name' | 'origName'>, q: string): boolean {
  const needle = q.trim().toLowerCase()
  if (!needle) return true
  return [s.code, s.name, s.origName].some((v) => v.toLowerCase().includes(needle))
}

// ── days and status ──────────────────────────────────────────────────────────
export const itemDays = (s: Pick<Story, 'days'>): DayName[] => (s.days.length > 0 ? s.days : ['ไม่ระบุวัน'])

/** StatusMap key: weekday name for weekly rows, the current occurrence date for a by-date row (null if none yet). */
export function statusKey(s: Pick<Story, 'monthDates'>, day: DayName, now: Date = new Date()): string | null {
  return day === 'ตามวันที่' ? currentOccurrence(s.monthDates, now) : day
}

export function dayStatus(
  s: Pick<Story, 'id' | 'monthDates'>,
  day: DayName,
  statuses: StatusMap,
  now: Date = new Date(),
): Status {
  const key = statusKey(s, day, now)
  return (key && statuses[s.id]?.[key]) || 'pending'
}

// ── drop ─────────────────────────────────────────────────────────────────────
export const isEffectivelyDropped = (s: Pick<Story, 'dropped' | 'backlog'>): boolean =>
  !!s.dropped && s.backlog.length === 0

// ── links ────────────────────────────────────────────────────────────────────
export function safeUrl(url: string): string {
  const u = (url ?? '').trim()
  if (!u) return '#'
  if (/^(https?:|mailto:)/i.test(u)) return u
  if (/^[A-Za-z0-9][A-Za-z0-9.-]*\.[A-Za-z]{2,}([/?#]|$)/.test(u)) return `https://${u}`
  return '#'
}

const KNOWN_HOSTS = new Map<string, string>(Object.entries({
  'lezhin.com': 'LZ',
  'ridibooks.com': 'RIDI',
  'page.kakao.com': 'KKO',
  'toptoon.com': 'TT',
  'mrblue.com': 'MRB',
  'mangadex.org': 'MD',
  'en-thunderscans.com': 'THS',
  'vortexscans.org': 'VTX',
  'asurascans.com': 'ASR',
}))
const SECOND_LEVEL = new Set(['co', 'com', 'net', 'org', 'ac', 'go', 'or', 'ne'])

function hostOf(url: string): string | null {
  try {
    return new URL(url.trim()).hostname.replace(/^www\./, '').toLowerCase() || null
  } catch {
    return null
  }
}

export function sourceInfo(url: string): { label: string; known: boolean } | null {
  const host = hostOf(url)
  if (!host) return null
  const known = KNOWN_HOSTS.get(host)
  if (known) return { label: known, known: true }
  const parts = host.split('.')
  parts.pop() // TLD
  if (parts.length > 1 && SECOND_LEVEL.has(parts[parts.length - 1]!)) parts.pop()
  return { label: (parts[parts.length - 1] ?? host).slice(0, 8), known: false }
}

export const linkHostLabel = (url: string): string => hostOf(url) ?? 'เปิดโฟลเดอร์โหลด'

// ── backlog ownership ────────────────────────────────────────────────────────
/** Owner of an episode: its recorded old owner, else the story's current owner. */
export const epOwner = (s: Pick<Story, 'personId'>, ep: Pick<BacklogEp, 'ownerPersonId'>): string | null =>
  ep.ownerPersonId ?? s.personId

export function pendingEpsByPerson(s: Pick<Story, 'personId' | 'backlog'>): Record<string, number> {
  const out: Record<string, number> = {}
  for (const ep of s.backlog) {
    const o = epOwner(s, ep)
    if (o) out[o] = (out[o] ?? 0) + 1
  }
  return out
}

export const isPersonInvolved = (s: Pick<Story, 'personId' | 'backlog'>, personId: string): boolean =>
  s.personId === personId || s.backlog.some((ep) => ep.ownerPersonId === personId)

// ── counts and labels ────────────────────────────────────────────────────────
/** Days per week this story runs: 0 when paused; ตามวันที่ counts once; จบแล้ว not at all. */
export function weekEpCount(s: Pick<Story, 'days' | 'pauseUntil'>, now: Date = new Date()): number {
  if (isPaused(s.pauseUntil, now)) return 0
  return itemDays(s).filter((d) => d !== 'จบแล้ว').length
}

export const monthDatesLabel = (s: Pick<Story, 'monthDates'>): string =>
  s.monthDates.length > 0 ? `วันที่ ${s.monthDates.join('·')}` : 'ตามวันที่ (ยังไม่ตั้ง)'

/** Parked on จบแล้ว, not a permanently-ended `0-` code, and not yet checked this Bangkok month. */
export function endCheckDue(
  s: Pick<Story, 'dropped' | 'backlog' | 'days' | 'code' | 'seasonCheckedAt'>,
  now: Date = new Date(),
): boolean {
  if (isEffectivelyDropped(s)) return false
  if (!itemDays(s).includes('จบแล้ว')) return false
  if (s.code.trim().startsWith('0-')) return false
  if (!s.seasonCheckedAt) return true
  const at = new Date(s.seasonCheckedAt)
  if (Number.isNaN(at.getTime())) return true
  return bangkokMonthKey(at) !== bangkokMonthKey(now)
}

// ── missed ───────────────────────────────────────────────────────────────────
export interface MissedRow {
  story: Story
  day: DayName
}

/** Rows for days already passed whose status is still pending. statuses must hold the current week and by-date keys. */
export function missedRows(
  stories: readonly Story[],
  statuses: StatusMap,
  now: Date = new Date(),
  personId?: string,
): MissedRow[] {
  const rows: (MissedRow & { idx: number })[] = []
  for (const story of stories) {
    if (isEffectivelyDropped(story) || isPaused(story.pauseUntil, now)) continue
    if (personId && !isPersonInvolved(story, personId)) continue
    for (const day of itemDays(story)) {
      const passed = day === 'ตามวันที่' ? dateOccPassed(story, now) : dayHasPassed(day, now)
      if (passed && dayStatus(story, day, statuses, now) === 'pending') {
        rows.push({ story, day, idx: day === 'ตามวันที่' ? -1 : WEEKDAYS.indexOf(day) })
      }
    }
  }
  return rows.sort((a, b) => a.idx - b.idx).map(({ story, day }) => ({ story, day }))
}

// ── workload ─────────────────────────────────────────────────────────────────
export interface Workload {
  stories: number
  week: number
  eps: number
}

/**
 * Per person: stories they own, weekly runs, and backlog episodes they owe (foreign eps go to the old owner).
 * Uses the EFFECTIVE drop (pending-drop stories stay counted), unlike legacy's raw flag.
 */
export function workload(
  stories: readonly Story[],
  peopleIds: readonly string[],
  now: Date = new Date(),
): Record<string, Workload> {
  const out: Record<string, Workload> = {}
  for (const p of peopleIds) out[p] = { stories: 0, week: 0, eps: 0 }
  for (const s of stories) {
    if (isEffectivelyDropped(s)) continue
    const own = s.personId ? out[s.personId] : undefined
    if (own) {
      own.stories++
      own.week += weekEpCount(s, now)
    }
    for (const [p, n] of Object.entries(pendingEpsByPerson(s))) {
      const w = out[p]
      if (w) w.eps += n
    }
  }
  return out
}

// ── filter ───────────────────────────────────────────────────────────────────
export interface RecurringFilter {
  /** null = all teams */
  teamId: string | null
  dayFilter: DayName | 'ทั้งหมด'
  personFilter: string | 'ทั้งหมด'
  showDropped: boolean
  showOnlyPending: boolean
  search: string
}

export function filterStories(stories: readonly Story[], f: RecurringFilter, now: Date = new Date()): Story[] {
  const today = workDay(now).weekday
  return stories.filter((s) => {
    if (f.teamId && s.teamId !== f.teamId) return false
    if (isEffectivelyDropped(s) !== f.showDropped) return false
    if (f.showOnlyPending) {
      if (f.personFilter === 'ทั้งหมด' ? s.backlog.length === 0 : !pendingEpsByPerson(s)[f.personFilter]) return false
    }
    // Deliberate change from legacy: the day filter does not apply when browsing dropped stories.
    if (!f.showDropped && f.dayFilter !== 'ทั้งหมด') {
      if (!itemDays(s).includes(f.dayFilter) && !(f.dayFilter === today && isDateToday(s, now))) return false
    }
    if (f.personFilter !== 'ทั้งหมด' && !isPersonInvolved(s, f.personFilter)) return false
    return nameMatches(s, f.search)
  })
}

export interface OwnerGroup { ownerId: string | null; eps: BacklogEp[] }

/** Backlog episodes grouped by owner (current owner first), each group sorted per Ref §5. */
export function backlogByOwner(s: Pick<Story, 'personId' | 'backlog'>): OwnerGroup[] {
  const groups = new Map<string | null, BacklogEp[]>()
  for (const ep of s.backlog) {
    const o = epOwner(s, ep)
    groups.set(o, [...(groups.get(o) ?? []), ep])
  }
  const rank = new Map(sortEpisodes(s.backlog.map((e) => e.ep)).map((e, i) => [e, i]))
  const out = [...groups].map(([ownerId, eps]) => ({ ownerId, eps: eps.sort((a, b) => rank.get(a.ep)! - rank.get(b.ep)!) }))
  return out.sort((a, b) => Number(b.ownerId === s.personId) - Number(a.ownerId === s.personId))
}

export const hasForeignBacklog = (s: Pick<Story, 'personId' | 'backlog'>): boolean =>
  s.backlog.some((ep) => ep.ownerPersonId && ep.ownerPersonId !== s.personId)

/** Ref §3: split on non-digits, keep 1..31, unique, ascending. */
export function parseMonthDates(raw: string): number[] {
  const nums = raw.split(/\D+/).filter(Boolean).map(Number).filter((n) => n >= 1 && n <= 31)
  return [...new Set(nums)].sort((a, b) => a - b)
}
