import { bangkokDayStartUtc } from '@/lib/audit/summary'
import { addDaysYmd } from '@/lib/work/time'
import { bangkokYmd, type Period } from './period'
import type { REp, RStory } from './types'

const DAY_MS = 86400e3

const isOpen = (e: REp) => !e.doneAt && !e.deletedAt

export interface OpenNow {
  total: number
  byPerson: { personId: string | null; open: number }[]
}

/** Open backlog today (not done, not deleted) of stories that are still alive, per episode owner. */
export function openNow(stories: RStory[], eps: REp[]): OpenNow {
  const byStory = new Map(stories.filter((s) => !s.deletedAt).map((s) => [s.id, s]))
  const counts = new Map<string | null, number>()
  let total = 0
  for (const e of eps) {
    const s = byStory.get(e.storyId)
    if (!s || !isOpen(e)) continue
    const owner = e.ownerPersonId ?? s.personId
    counts.set(owner, (counts.get(owner) ?? 0) + 1)
    total += 1
  }
  const byPerson = [...counts].map(([personId, open]) => ({ personId, open })).sort((a, b) => b.open - a.open)
  return { total, byPerson }
}

export interface OldestEp {
  story: RStory
  ep: string
  ownerId: string | null
  ageDays: number
}

/** The longest-waiting open episodes (age in whole 24h days since added_at). Episodes with no added_at are skipped. */
export function oldestOpen(stories: RStory[], eps: REp[], now: Date = new Date(), limit = 10): OldestEp[] {
  const byStory = new Map(stories.filter((s) => !s.deletedAt).map((s) => [s.id, s]))
  const out: (OldestEp & { at: number })[] = []
  for (const e of eps) {
    const s = byStory.get(e.storyId)
    if (!s || !isOpen(e) || !e.addedAt) continue
    const at = new Date(e.addedAt).getTime()
    if (Number.isNaN(at)) continue
    out.push({ story: s, ep: e.ep, ownerId: e.ownerPersonId ?? s.personId, ageDays: Math.max(0, Math.floor((now.getTime() - at) / DAY_MS)), at })
  }
  return out
    .sort((a, b) => a.at - b.at || a.story.code.localeCompare(b.story.code, 'th', { numeric: true }))
    .slice(0, limit)
    .map(({ at: _at, ...rest }) => rest)
}

export interface WeekPoint {
  /** Bangkok date the count is taken at the end of (a Sunday, or today for the running week). */
  ymd: string
  open: number
}

/**
 * Open backlog at the end of each week of the period, rebuilt from added_at / done_at / deleted_at.
 * An episode is open at instant t when it was added by t and neither finished nor deleted by t.
 * The running week is measured at "now". Stories deleted today are still counted for past weeks.
 */
export function openSeries(stories: RStory[], eps: REp[], period: Period, now: Date = new Date()): WeekPoint[] {
  const known = new Set(stories.map((s) => s.id))
  const live = eps.filter((e) => known.has(e.storyId))
  const today = bangkokYmd(now)
  const last = period.toYmd < today ? period.toYmd : today
  const days: string[] = []
  const dow = new Date(`${period.fromYmd}T00:00:00Z`).getUTCDay()
  for (let d = addDaysYmd(period.fromYmd, (7 - dow) % 7); d <= last; d = addDaysYmd(d, 7)) days.push(d)
  if (last === today && today >= period.fromYmd && days[days.length - 1] !== today) days.push(today)

  return days.map((ymd) => {
    const endMs = Math.min(new Date(bangkokDayStartUtc(ymd, 1)).getTime(), now.getTime())
    const open = live.filter((e) => {
      if (e.addedAt && new Date(e.addedAt).getTime() > endMs) return false
      if (e.doneAt && new Date(e.doneAt).getTime() <= endMs) return false
      if (e.deletedAt && new Date(e.deletedAt).getTime() <= endMs) return false
      return true
    }).length
    return { ymd, open }
  })
}
