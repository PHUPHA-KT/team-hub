import { WEEKDAYS } from '@/lib/work/time'
import type { ImportPayload, ImportReport, LegacySource } from '../types'
import { isObj, list, nm, noteUnmatched } from './core'

const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const strOrNull = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null)
const YMD = /^\d{4}-\d{2}-\d{2}$/
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/
const PLATFORMS = new Set(['ridi', 'lezhin', 'toptoon', 'mrblue'])
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

/** Ruling 7: the single global note is copied to every imported team. */
export function buildTeamNotes(src: LegacySource, teams: ImportPayload['teams'], report: ImportReport): ImportPayload['teamNotes'] {
  const out = src.scheduleNote !== null && src.scheduleNote.trim() !== '' ? teams.map((t) => ({ teamLegacyId: t.legacyId, text: src.scheduleNote as string })) : []
  report.counts.team_notes = out.length
  return out
}

export function buildDayLinks(src: LegacySource, report: ImportReport): Pick<ImportPayload, 'dayLinks' | 'dayLinksArchive'> {
  const days = new Set<string>(WEEKDAYS)
  const dayLinks: ImportPayload['dayLinks'] = []
  for (const l of list(src.appdata, 'day_links')) {
    const day = str(l.day)
    if (!days.has(day)) {
      report.skipped.push({ kind: 'dayLink', legacyId: str(l.id), reason: `วัน "${day}" ไม่ถูกต้อง` })
      continue
    }
    dayLinks.push({ day, url: str(l.url), label: str(l.label), sort: dayLinks.length })
  }
  const dayLinksArchive: ImportPayload['dayLinksArchive'] = []
  for (const s of list(src.appdata, 'day_links_archive')) {
    const links = (Array.isArray(s.links) ? s.links : [])
      .filter(isObj)
      .filter((l) => days.has(str(l.day)))
      .map((l) => ({ day: str(l.day), url: str(l.url), label: str(l.label) }))
    dayLinksArchive.push({ savedAt: str(s.savedAt), savedByName: str(s.by), links })
  }
  report.counts.day_links = dayLinks.length
  report.counts.day_links_archive = dayLinksArchive.length
  return { dayLinks, dayLinksArchive }
}

export function buildExpenses(src: LegacySource, report: ImportReport): ImportPayload['expenses'] {
  const out: ImportPayload['expenses'] = []
  for (const e of list(src.appdata, 'expenses')) {
    const id = str(e.id)
    const amount = num(e.amount)
    const platform = str(e.platform).trim()
    if (amount === null || amount <= 0 || platform === '' || platform.length > 60) {
      report.skipped.push({ kind: 'expense', legacyId: id, reason: 'ยอดหรือแพลตฟอร์มไม่ถูกต้อง' })
      continue
    }
    const coins = num(e.coins)
    out.push({
      legacyId: id,
      platform,
      amount,
      date: typeof e.date === 'string' && YMD.test(e.date) ? e.date : null,
      note: str(e.note),
      coins: coins !== null && coins > 0 ? coins : null,
      reimbursed: e.reimbursed === true,
    })
  }
  report.counts.expenses = out.length
  return out
}

export function buildCoinUsage(
  src: LegacySource,
  ctx: { teams: ImportPayload['teams']; people: Set<string>; stories: ImportPayload['stories'] },
  report: ImportReport,
): ImportPayload['coinUsage'] {
  const teamIds = new Set(ctx.teams.map((t) => t.legacyId))
  const storyIds = new Set(ctx.stories.map((s) => s.legacyId))
  const out: ImportPayload['coinUsage'] = []
  for (const u of list(src.appdata, 'coin_usage')) {
    const id = str(u.id)
    const teamId = u.team === undefined || u.team === null ? '1' : String(u.team)
    const coins = num(u.coins)
    const platform = str(u.platform)
    if (!teamIds.has(teamId)) {
      report.skipped.push({ kind: 'coinUsage', legacyId: id, reason: `ไม่มีทีม ${teamId}` })
      continue
    }
    if (!PLATFORMS.has(platform) || coins === null || coins === 0 || typeof u.date !== 'string' || !YMD.test(u.date)) {
      report.skipped.push({ kind: 'coinUsage', legacyId: id, reason: 'แพลตฟอร์ม เหรียญ หรือวันที่ไม่ถูกต้อง' })
      continue
    }
    const by = nm(u.by)
    let byPerson: string | null = null
    if (by) {
      if (ctx.people.has(by)) byPerson = by
      else noteUnmatched(report, 'coin_usage.by', by)
    }
    out.push({
      legacyId: id,
      teamLegacyId: teamId,
      platform,
      coins,
      eps: (Array.isArray(u.eps) ? u.eps : []).filter((x): x is string => typeof x === 'string'),
      storyLegacyId: typeof u.storyId === 'string' && storyIds.has(u.storyId) ? u.storyId : null,
      date: u.date,
      note: str(u.note),
      byPerson,
      createdAt: strOrNull(u.at),
    })
  }
  report.counts.coin_usage = out.length
  return out
}

/** Ruling 9: unknown story -> skipped; the last row per (story, month) wins. */
export function buildIncome(
  src: LegacySource,
  ctx: { teams: ImportPayload['teams']; stories: ImportPayload['stories'] },
  report: ImportReport,
): ImportPayload['income'] {
  const teamIds = new Set(ctx.teams.map((t) => t.legacyId))
  const storyIds = new Set(ctx.stories.map((s) => s.legacyId))
  const byKey = new Map<string, ImportPayload['income'][number]>()
  for (const r of list(src.appdata, 'income')) {
    const id = str(r.id)
    const teamId = r.team === undefined || r.team === null ? '1' : String(r.team)
    const story = str(r.storyId)
    const amount = num(r.amount)
    const month = str(r.month)
    if (!storyIds.has(story)) {
      report.skipped.push({ kind: 'income', legacyId: id, reason: `ไม่มีเรื่อง ${story}` })
      continue
    }
    if (!teamIds.has(teamId) || amount === null || amount === 0 || !MONTH.test(month)) {
      report.skipped.push({ kind: 'income', legacyId: id, reason: 'ทีม ยอด หรือเดือนไม่ถูกต้อง' })
      continue
    }
    const key = `${story}|${month}`
    byKey.delete(key)
    byKey.set(key, { legacyId: id, teamLegacyId: teamId, storyLegacyId: story, month, amount, createdAt: strOrNull(r.at) })
  }
  const out = [...byKey.values()]
  report.counts.income = out.length
  return out
}
