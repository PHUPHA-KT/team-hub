import type { ImportPayload, ImportReport, LegacySource } from '../types'
import { isObj, list, nm, noteUnmatched } from './core'

type Obj = Record<string, unknown>
const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const strOrNull = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null)
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
const YMD = /^\d{4}-\d{2}-\d{2}$/
const SCHEDULE_STATUS = new Set(['planned', 'preparing', 'firstout', 'opened'])

export function buildSchedule(src: LegacySource, people: Set<string>, report: ImportReport): ImportPayload['schedule'] {
  const out: ImportPayload['schedule'] = []
  const seen = new Set<string>()
  for (const e of list(src.appdata, 'schedule_entries')) {
    const id = str(e.id)
    if (id === '' || seen.has(id)) {
      report.skipped.push({ kind: 'schedule', legacyId: id, reason: id === '' ? 'ไม่มี id' : 'id ซ้ำ' })
      continue
    }
    seen.add(id)
    const person = nm(e.person)
    out.push({
      legacyId: id,
      code: str(e.title),
      openDate: typeof e.date === 'string' && YMD.test(e.date) ? e.date : null,
      firstDate: typeof e.firstDate === 'string' && YMD.test(e.firstDate) ? e.firstDate : null,
      person: person && people.has(person) ? person : null,
      status: typeof e.status === 'string' && SCHEDULE_STATUS.has(e.status) ? e.status : 'planned',
      link: str(e.link),
      note: str(e.note),
      sentToNew: e.sentToNew === true,
      chainId: '',
    })
  }
  report.counts.schedule_entries = out.length
  return out
}

type Split = NonNullable<ImportPayload['newStories'][number]['split']>

export function buildNewStories(
  src: LegacySource,
  ctx: { teams: ImportPayload['teams']; people: Set<string>; stories: ImportPayload['stories']; schedule: ImportPayload['schedule'] },
  now: Date,
  report: ImportReport,
): Pick<ImportPayload, 'newStories' | 'ticks'> {
  const a = src.appdata
  const teamIds = new Set(ctx.teams.map((t) => t.legacyId))
  const storyIds = new Set(ctx.stories.map((s) => s.legacyId))
  const scheduleIds = new Set(ctx.schedule.map((s) => s.legacyId))
  const storyByCode = new Map<string, string>()
  for (const s of ctx.stories) if (!storyByCode.has(s.code)) storyByCode.set(s.code, s.legacyId)
  const history = new Map<string, Obj>()
  for (const h of list(a, 'new_story_history')) if (typeof h.id === 'string') history.set(h.id, h)
  const nowIso = now.toISOString()

  const teamOf = (v: unknown) => (v === undefined || v === null ? '1' : String(v))

  const buildSplit = (raw: unknown): Split | null => {
    if (!isObj(raw)) return null
    const order: string[] = []
    for (const n of strs(raw.order).map(nm)) {
      if (!n) continue
      if (ctx.people.has(n)) {
        if (!order.includes(n)) order.push(n)
      } else noteUnmatched(report, 'split.order', n)
    }
    const by = nm(raw.by)
    let byOk: string | null = null
    if (by) {
      if (ctx.people.has(by)) byOk = by
      else noteUnmatched(report, 'split.by', by)
    }
    const int = (v: unknown) => (Number.isInteger(v) ? (v as number) : 0)
    return { from: int(raw.from), to: int(raw.to), order, at: strOrNull(raw.at), by: byOk }
  }

  const newStories: ImportPayload['newStories'] = []
  const ticks: ImportPayload['ticks'] = []
  const seen = new Set<string>()

  const addTicks = (id: string, names: string[], timeOf: (name: string) => string) => {
    const done = new Set<string>()
    for (const raw of names) {
      const name = nm(raw)
      if (!name || done.has(name)) continue
      done.add(name)
      if (!ctx.people.has(name)) {
        noteUnmatched(report, 'tick', name)
        continue
      }
      ticks.push({ newStoryLegacyId: id, person: name, tickedAt: timeOf(name) })
    }
  }
  const tickTimes = (c: Obj, h: Obj | undefined, fallback: string) => {
    const at = isObj(c.contribAt) ? c.contribAt : {}
    const hat = h && isObj(h.contribAt) ? h.contribAt : {}
    const pick = (obj: Obj, name: string): string | null => {
      for (const [k, v] of Object.entries(obj)) if (nm(k) === name && typeof v === 'string' && v !== '') return v
      return null
    }
    return (name: string) => pick(at, name) ?? pick(hat, name) ?? strOrNull(h?.doneAt) ?? fallback
  }

  for (const c of list(a, 'new_stories')) {
    const id = str(c.id)
    const teamId = teamOf(c.team)
    if (id === '' || seen.has(id)) {
      report.skipped.push({ kind: 'newStory', legacyId: id, reason: id === '' ? 'ไม่มี id' : 'id ซ้ำ' })
      continue
    }
    if (!teamIds.has(teamId)) {
      report.skipped.push({ kind: 'newStory', legacyId: id, reason: `ไม่มีทีม ${teamId}` })
      continue
    }
    seen.add(id)
    const h = history.get(id)
    const createdAt = strOrNull(c.createdAt) ?? strOrNull(h?.createdAt)
    const timeOf = tickTimes(c, h, createdAt ?? nowIso)
    const ticked = isObj(c.contrib) ? Object.entries(c.contrib).filter(([, v]) => v === true).map(([k]) => k) : []
    const before = ticks.length
    addTicks(id, ticked, timeOf)
    let doneAt = strOrNull(h?.doneAt)
    if (!doneAt) {
      // every current member ticked -> latest tick time
      const mine = ticks.slice(before)
      const members = ctx.teams.find((t) => t.legacyId === teamId)?.members ?? []
      if (members.length > 0 && members.every((m) => mine.some((t) => t.person === m))) {
        doneAt = mine.map((t) => t.tickedAt).sort().at(-1) ?? null
      }
    }
    const promotedById = typeof c.promotedId === 'string' && storyIds.has(c.promotedId) ? c.promotedId : null
    const code = str(c.code)
    const promotedCode = str(h?.promotedCode)
    newStories.push({
      legacyId: id,
      teamLegacyId: teamId,
      code,
      link: str(c.link),
      gdrive: str(c.gdrive),
      days: strs(c.days),
      monthDates: Array.isArray(c.monthDates) ? c.monthDates.filter((n): n is number => Number.isInteger(n)) : [],
      createdAt,
      split: buildSplit(c.split),
      promotedStoryLegacyId: promotedById ?? (promotedCode ? (storyByCode.get(promotedCode) ?? null) : null),
      fromScheduleLegacyId: typeof c.fromScheduleId === 'string' && scheduleIds.has(c.fromScheduleId) ? c.fromScheduleId : null,
      doneAt,
      chainId: '',
    })
  }

  // ruling 3: history-only records that were promoted
  for (const h of history.values()) {
    const id = str(h.id)
    const promotedCode = str(h.promotedCode)
    if (seen.has(id) || promotedCode === '') continue
    const teamId = teamOf(h.team)
    if (!teamIds.has(teamId)) {
      report.skipped.push({ kind: 'newStory', legacyId: id, reason: `ไม่มีทีม ${teamId}` })
      continue
    }
    seen.add(id)
    const createdAt = strOrNull(h.createdAt)
    const timeOf = tickTimes({}, h, createdAt ?? nowIso)
    const before = ticks.length
    addTicks(id, isObj(h.contribAt) ? Object.keys(h.contribAt) : [], timeOf)
    const latest = ticks.slice(before).map((t) => t.tickedAt).sort().at(-1)
    newStories.push({
      legacyId: id,
      teamLegacyId: teamId,
      code: str(h.code),
      link: str(h.link),
      gdrive: '',
      days: [],
      monthDates: [],
      createdAt,
      split: buildSplit(h.split),
      promotedStoryLegacyId: storyByCode.get(promotedCode) ?? null,
      fromScheduleLegacyId: null,
      doneAt: strOrNull(h.doneAt) ?? latest ?? createdAt ?? nowIso,
      chainId: '',
    })
  }

  report.counts.new_stories = newStories.length
  report.counts.new_story_ticks = ticks.length
  return { newStories, ticks }
}
