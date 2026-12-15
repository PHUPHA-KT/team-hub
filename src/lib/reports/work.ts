import { addDaysYmd, WEEKDAYS } from '@/lib/work/time'
import type { DayName } from '@/features/work/types'
import { inPeriod, monthOfInstant, monthOfYmd, type Period } from './period'
import type { REp, RStatus, RStory } from './types'

/** Every story_status row stands for one episode (the schema has no per-occurrence multiplier). */
export const EPS_PER_STATUS = 1

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/

/** The calendar date a status row is about: the date itself for by-date stories, else week_start + weekday offset. */
export function episodeDate(weekStart: string, day: string): string {
  if (DATE_KEY.test(day)) return day
  const i = WEEKDAYS.indexOf(day as DayName)
  return addDaysYmd(weekStart, i >= 0 ? i : 0)
}

export interface PersonWork {
  personId: string | null
  done: number
  skipped: number
  delayed: number
  /** Done episodes per month key (statuses and finished backlog together). */
  doneByMonth: Record<string, number>
}

interface WorkInput {
  stories: RStory[]
  statuses: RStatus[]
  eps: REp[]
  period: Period
  nameOf?: (personId: string | null) => string
}

/** Per story owner: done (status x eps + finished backlog episodes), skipped and delayed counts in the period. */
export function workByPerson({ stories, statuses, eps, period, nameOf }: WorkInput): PersonWork[] {
  const byStory = new Map(stories.map((s) => [s.id, s]))
  const rows = new Map<string | null, PersonWork>()
  const row = (id: string | null) => {
    let r = rows.get(id)
    if (!r) rows.set(id, (r = { personId: id, done: 0, skipped: 0, delayed: 0, doneByMonth: {} }))
    return r
  }
  const addDone = (r: PersonWork, month: string, n: number) => {
    r.done += n
    r.doneByMonth[month] = (r.doneByMonth[month] ?? 0) + n
  }
  for (const st of statuses) {
    const story = byStory.get(st.storyId)
    if (!story) continue
    const date = episodeDate(st.weekStart, st.day)
    if (!inPeriod(period, date)) continue
    const r = row(story.personId)
    if (st.status === 'done') addDone(r, monthOfYmd(date), EPS_PER_STATUS)
    else r[st.status] += 1
  }
  for (const ep of eps) {
    const story = byStory.get(ep.storyId)
    if (!story || !ep.doneAt || ep.deletedAt) continue
    if (ep.doneAt < period.fromUtc || ep.doneAt >= period.toUtc) continue
    addDone(row(ep.ownerPersonId ?? story.personId), monthOfInstant(ep.doneAt), 1)
  }
  const name = nameOf ?? (() => '')
  return [...rows.values()].sort(
    (a, b) => b.done - a.done || b.skipped + b.delayed - (a.skipped + a.delayed) || name(a.personId).localeCompare(name(b.personId), 'th'),
  )
}

export interface ProblemStory {
  story: RStory
  skipped: number
  delayed: number
  total: number
}

/** Stories ranked by skipped + delayed occurrences in the period; stories with none are left out. */
export function problemStories(stories: RStory[], statuses: RStatus[], period: Period, limit = 10): ProblemStory[] {
  const byStory = new Map(stories.map((s) => [s.id, s]))
  const acc = new Map<string, ProblemStory>()
  for (const st of statuses) {
    const story = byStory.get(st.storyId)
    if (!story || !inPeriod(period, episodeDate(st.weekStart, st.day))) continue
    let r = acc.get(story.id)
    if (!r) acc.set(story.id, (r = { story, skipped: 0, delayed: 0, total: 0 }))
    r.total += 1
    if (st.status !== 'done') r[st.status] += 1
  }
  return [...acc.values()]
    .filter((r) => r.skipped + r.delayed > 0)
    .sort(
      (a, b) =>
        b.skipped + b.delayed - (a.skipped + a.delayed) ||
        b.total - a.total ||
        a.story.code.localeCompare(b.story.code, 'th', { numeric: true }),
    )
    .slice(0, limit)
}
