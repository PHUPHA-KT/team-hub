import { WEEKDAYS } from '@/lib/work/time'
import type { ImportPayload, ImportReport, LegacySource } from '../types'
import { isObj, isTs, isYmd, list, nm, noteUnmatched, tsOrNull, ymdOrNull } from './core'
import { makeTeamResolver, type TeamResolver } from './teammap'

const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/
const PLATFORMS = new Set(['ridi', 'lezhin', 'toptoon', 'mrblue'])
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

/** Ruling 7: the single global note is copied to every imported team. */
export function buildTeamNotes(src: LegacySource, teams: ImportPayload['teams']): ImportPayload['teamNotes'] {
  const out = src.scheduleNote !== null && src.scheduleNote.trim() !== '' ? teams.map((t) => ({ teamLegacyId: t.legacyId, text: src.scheduleNote as string })) : []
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
    if (!isTs(s.savedAt)) {
      report.skipped.push({ kind: 'dayLinkArchive', legacyId: '', reason: `savedAt ไม่ถูกต้อง ${JSON.stringify(s.savedAt ?? null)}` })
      continue
    }
    dayLinksArchive.push({ savedAt: s.savedAt, savedByName: str(s.by), links })
  }
  return { dayLinks, dayLinksArchive }
}

export function buildExpenses(src: LegacySource, report: ImportReport): ImportPayload['expenses'] {
  const out: ImportPayload['expenses'] = []
  const seenExpense = new Set<string>()
  for (const e of list(src.appdata, 'expenses')) {
    const id = str(e.id)
    if (id === '' || seenExpense.has(id)) {
      report.skipped.push({ kind: 'expense', legacyId: id, reason: id === '' ? 'ไม่มี id' : 'id ซ้ำ' })
      continue
    }
    seenExpense.add(id)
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
      date: ymdOrNull(e.date, report, `date ของรายจ่าย ${id}`),
      note: str(e.note),
      coins: coins !== null && coins > 0 ? coins : null,
      reimbursed: e.reimbursed === true,
    })
  }
  return out
}

export function buildCoinUsage(
  src: LegacySource,
  ctx: { teams: ImportPayload['teams']; people: Set<string>; stories: ImportPayload['stories']; teamResolver?: TeamResolver },
  report: ImportReport,
): ImportPayload['coinUsage'] {
  const teamOf = ctx.teamResolver ?? makeTeamResolver(ctx.teams.map((t) => t.legacyId))
  const storyIds = new Set(ctx.stories.map((s) => s.legacyId))
  const out: ImportPayload['coinUsage'] = []
  const seenCoin = new Set<string>()
  for (const u of list(src.appdata, 'coin_usage')) {
    const id = str(u.id)
    if (id === '' || seenCoin.has(id)) {
      report.skipped.push({ kind: 'coinUsage', legacyId: id, reason: id === '' ? 'ไม่มี id' : 'id ซ้ำ' })
      continue
    }
    seenCoin.add(id)
    const rawTeam = u.team === undefined || u.team === null ? '1' : String(u.team)
    const teamId = teamOf.resolve(rawTeam)
    const coins = num(u.coins)
    const platform = str(u.platform)
    if (teamId === null) {
      report.skipped.push({ kind: 'coinUsage', legacyId: id, reason: `ไม่มีทีม ${rawTeam}` })
      continue
    }
    if (!PLATFORMS.has(platform) || coins === null || coins === 0 || !isYmd(u.date)) {
      report.skipped.push({ kind: 'coinUsage', legacyId: id, reason: 'แพลตฟอร์ม เหรียญ หรือวันที่ไม่ถูกต้อง' })
      continue
    }
    const by = nm(u.by)
    let byPerson: string | null = null
    if (by) {
      if (ctx.people.has(by)) byPerson = by
      else noteUnmatched(report, 'coin_usage.by', by)
    }
    teamOf.used(rawTeam)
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
      createdAt: tsOrNull(u.at, report, `at ของการใช้เหรียญ ${id}`),
    })
  }
  return out
}

/** Ruling 9: unknown story -> skipped; the last row per (story, month) wins. */
export function buildIncome(
  src: LegacySource,
  ctx: { teams: ImportPayload['teams']; stories: ImportPayload['stories']; teamResolver?: TeamResolver },
  report: ImportReport,
): ImportPayload['income'] {
  const teamOf = ctx.teamResolver ?? makeTeamResolver(ctx.teams.map((t) => t.legacyId))
  const storyIds = new Set(ctx.stories.map((s) => s.legacyId))
  const byKey = new Map<string, ImportPayload['income'][number]>()
  const rawTeamOf = new Map<string, string>()
  const seenIncome = new Set<string>()
  for (const r of list(src.appdata, 'income')) {
    const id = str(r.id)
    if (id === '' || seenIncome.has(id)) {
      report.skipped.push({ kind: 'income', legacyId: id, reason: id === '' ? 'ไม่มี id' : 'id ซ้ำ' })
      continue
    }
    seenIncome.add(id)
    const rawTeam = r.team === undefined || r.team === null ? '1' : String(r.team)
    const teamId = teamOf.resolve(rawTeam)
    const story = str(r.storyId)
    const amount = num(r.amount)
    const month = str(r.month)
    if (!storyIds.has(story)) {
      report.skipped.push({ kind: 'income', legacyId: id, reason: `ไม่มีเรื่อง ${story}` })
      continue
    }
    if (teamId === null || amount === null || amount === 0 || !MONTH.test(month)) {
      report.skipped.push({ kind: 'income', legacyId: id, reason: 'ทีม ยอด หรือเดือนไม่ถูกต้อง' })
      continue
    }
    const key = `${story}|${month}`
    byKey.delete(key)
    rawTeamOf.set(key, rawTeam)
    byKey.set(key, { legacyId: id, teamLegacyId: teamId, storyLegacyId: story, month, amount, createdAt: tsOrNull(r.at, report, `at ของรายได้ ${id}`) })
  }
  for (const key of byKey.keys()) teamOf.used(rawTeamOf.get(key)!)
  const out = [...byKey.values()]
  return out
}
