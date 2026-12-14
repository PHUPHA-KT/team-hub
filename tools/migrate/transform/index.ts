import type { ImportPayload, ImportReport, LegacySource } from '../types'
import { assignChains } from './chains'
import { buildStories, buildTeamsAndPeople, list, newReport } from './core'
import { buildCoinUsage, buildDayLinks, buildExpenses, buildIncome, buildTeamNotes } from './misc'
import { buildNewStories, buildSchedule } from './newstories'
import { makeTeamResolver, type TeamMap } from './teammap'

/** The single place that names the report count keys (they match the import_legacy RPC and the DataPage rows). */
const COUNT_KEYS: Record<string, string> = {
  backlog: 'backlog_episodes',
  storyStatus: 'story_status',
  newStories: 'new_stories',
  ticks: 'new_story_ticks',
  schedule: 'schedule_entries',
  teamNotes: 'team_notes',
  dayLinks: 'day_links',
  dayLinksArchive: 'day_links_archive',
  coinUsage: 'coin_usage',
}

export function buildPayload(src: LegacySource, now: Date, opts: { teamMap?: TeamMap } = {}): { payload: ImportPayload; report: ImportReport } {
  const report = newReport()
  if (src.format === 'export') {
    if (Object.keys(src.splitNext).length === 0) report.warnings.push('ไม่มี split_next ในไฟล์')
    if (src.scheduleNote === null) report.warnings.push('ไม่มี schedule_note ในไฟล์')
    if (src.lastResetWeek === null) report.warnings.push('ไม่มี last_reset_week ในไฟล์')
  }
  const { teams, people } = buildTeamsAndPeople(src, report)
  const names = new Set(people.map((p) => p.name))
  const teamResolver = makeTeamResolver(teams.map((t) => t.legacyId), opts.teamMap)
  const { stories, storyStatus, backlog } = buildStories(src, now, report, teamResolver)
  const schedule = buildSchedule(src, names, report)
  const { newStories, ticks } = buildNewStories(src, { teams, people: names, stories, schedule, teamResolver }, now, report)
  const { dayLinks, dayLinksArchive } = buildDayLinks(src, report)
  const payload: ImportPayload = {
    version: 1,
    teams,
    people,
    stories,
    storyStatus,
    backlog,
    schedule,
    newStories,
    ticks,
    teamNotes: buildTeamNotes(src, teams),
    dayLinks,
    dayLinksArchive,
    expenses: buildExpenses(src, report),
    coinUsage: buildCoinUsage(src, { teams, people: names, stories, teamResolver }, report),
    income: buildIncome(src, { teams, stories, teamResolver }, report),
    teamAliases: [],
  }
  payload.teamAliases = teamResolver.aliases()
  report.teamMapped = teamResolver.usage()
  assignChains(payload, list(src.appdata, 'new_story_history'))
  for (const [k, v] of Object.entries(payload)) {
    if (Array.isArray(v) && k !== 'teamAliases') report.counts[COUNT_KEYS[k] ?? k] = v.length
  }
  return { payload, report }
}

export function formatReport(report: ImportReport): string {
  const sections: string[] = []
  const counts = Object.entries(report.counts)
  if (counts.length) sections.push(['จำนวนที่จะนำเข้า', ...counts.map(([k, v]) => `  ${k}: ${v}`)].join('\n'))
  if (report.warnings.length) sections.push(['คำเตือน', ...report.warnings.map((w) => `  - ${w}`)].join('\n'))
  if (report.renamedCodes.length)
    sections.push(['โค้ดที่ถูกเปลี่ยนชื่อ (ซ้ำ)', ...report.renamedCodes.map((r) => `  - ${r.legacyId}: ${r.from} -> ${r.to}`)].join('\n'))
  if (report.skipped.length)
    sections.push(['รายการที่ข้าม', ...report.skipped.map((s) => `  - ${s.kind} ${s.legacyId}: ${s.reason}`)].join('\n'))
  if (report.teamMapped.length)
    sections.push(['ทีมที่ map ไปทีมในเว็บใหม่', ...report.teamMapped.map((m) => `  ${m.legacyId} -> ${m.name} (${m.count} รายการ)`)].join('\n'))
  if (report.unmatchedNames.length)
    sections.push(['ชื่อที่ไม่ตรงกับสมาชิก', ...report.unmatchedNames.map((u) => `  - ${u.field}: ${u.name} (${u.count} ครั้ง)`)].join('\n'))
  return sections.join('\n\n')
}
