import { epKey } from '@/lib/work/episodes'
import { DAY_ORDER, EXCLUSIVE_DAYS, weekStart, weekStartOf } from '@/lib/work/time'
import type { ImportPayload, ImportReport, LegacySource } from '../types'
import { makeTeamResolver, type TeamResolver } from './teammap'

type Obj = Record<string, unknown>
export const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)

export const newReport = (): ImportReport => ({ counts: {}, warnings: [], renamedCodes: [], skipped: [], unmatchedNames: [], teamMapped: [] })

/** Trimmed NFC name; non-strings and blanks give ''. */
export const nm = (v: unknown): string => (typeof v === 'string' ? v.normalize('NFC').trim() : '')

export const list = (appdata: Obj, key: string): Obj[] => {
  const v = appdata[key]
  return Array.isArray(v) ? v.filter(isObj) : []
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const keysOf = (v: unknown): string[] => (isObj(v) ? Object.keys(v) : [])
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

const YMD_RE = /^(\d{4})-(\d{2})-(\d{2})$/
const TS_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}(?::?\d{2})?)?)?$/

function realDate(y: string, m: string, d: string): boolean {
  const dt = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)))
  return dt.getUTCFullYear() === Number(y) && dt.getUTCMonth() === Number(m) - 1 && dt.getUTCDate() === Number(d)
}
/** A real calendar date written YYYY-MM-DD. */
export const isYmd = (v: unknown): v is string => {
  const m = typeof v === 'string' ? YMD_RE.exec(v) : null
  return !!m && realDate(m[1]!, m[2]!, m[3]!)
}
/** A date or ISO-style timestamp that Postgres will accept as timestamptz. */
export const isTs = (v: unknown): v is string => {
  const m = typeof v === 'string' ? TS_RE.exec(v) : null
  return !!m && realDate(m[1]!, m[2]!, m[3]!) && !Number.isNaN(Date.parse(v as string))
}

/** Empty/absent -> null silently; present but invalid -> null + warning naming the field. */
function checked(ok: (v: unknown) => v is string, v: unknown, report: ImportReport, where: string): string | null {
  if (v === undefined || v === null || v === '') return null
  if (ok(v)) return v
  report.warnings.push(`วันที่ไม่ถูกต้อง ${where}: ${JSON.stringify(v)} ใช้ค่าว่างแทน`)
  return null
}
export const ymdOrNull = (v: unknown, report: ImportReport, where: string): string | null => checked(isYmd, v, report, where)
export const tsOrNull = (v: unknown, report: ImportReport, where: string): string | null => checked(isTs, v, report, where)
/** Month-day numbers: integers 1-31 only. */
export const monthDays = (v: unknown): number[] => (Array.isArray(v) ? v.filter((n): n is number => Number.isInteger(n) && n >= 1 && n <= 31) : [])

export function noteUnmatched(report: ImportReport, field: string, name: string): void {
  const hit = report.unmatchedNames.find((u) => u.field === field && u.name === name)
  if (hit) hit.count++
  else report.unmatchedNames.push({ field, name, count: 1 })
}

/** Ruling 6: team members first, then every name used by an entity field. "By"-style fields are excluded. */
export function collectPeople(src: LegacySource): string[] {
  const out = new Set<string>()
  const add = (v: unknown) => {
    const n = nm(v)
    if (n) out.add(n)
  }
  const a = src.appdata
  for (const t of list(a, 'teams')) strs(t.members).forEach(add)
  for (const s of list(a, 'recurring_stories')) {
    add(s.person)
    if (isObj(s.pendingOwners)) Object.values(s.pendingOwners).forEach(add)
    add(s.seasonCheckedBy)
  }
  for (const c of [...list(a, 'new_stories'), ...list(a, 'new_story_history')]) {
    keysOf(c.contrib).forEach(add)
    keysOf(c.contribAt).forEach(add)
    if (isObj(c.split)) strs(c.split.order).forEach(add)
  }
  for (const e of list(a, 'schedule_entries')) add(e.person)
  return [...out]
}

export function buildTeamsAndPeople(src: LegacySource, report: ImportReport): Pick<ImportPayload, 'teams' | 'people'> {
  const teams: ImportPayload['teams'] = []
  for (const t of list(src.appdata, 'teams')) {
    if (t.id === undefined || t.id === null) continue
    const legacyId = String(t.id)
    if (teams.some((x) => x.legacyId === legacyId)) {
      report.warnings.push(`ทีม ${legacyId} ซ้ำ ข้ามอันหลัง`)
      continue
    }
    const members = [...new Set(strs(t.members).map(nm).filter(Boolean))]
    const rotate = [...new Set(strs(t.splitRotate).map(nm))].filter((n) => members.includes(n))
    const last = nm(t.splitLast)
    // effective rotation = listed members, then unlisted members in member order (old app 11:9-14)
    const len = new Set([...rotate, ...members]).size || 1
    const raw = src.splitNext[legacyId] ?? 0
    teams.push({
      legacyId,
      name: nm(t.name),
      sort: teams.length,
      members,
      splitRotate: rotate,
      splitLast: last && members.includes(last) ? last : null,
      splitNext: ((raw % len) + len) % len,
    })
  }
  const people = collectPeople(src).map((name) => ({ name }))
  return { teams, people }
}

const STATUS = new Set(['done', 'skipped', 'delayed'])
const DAYS = new Set<string>(DAY_ORDER)
const DROPPED = new Set(['ended', 'lc', 'hiatus', 'finished'])

export function storyDays(s: Obj, id: string, report: ImportReport): string[] {
  const raw = Array.isArray(s.days) && s.days.length > 0 ? strs(s.days) : [str(s.day)]
  let days = [...new Set(raw.filter((d) => DAYS.has(d)))]
  if (days.length === 0) days = ['ไม่ระบุวัน']
  if (days.length > 1 && days.some((d) => (EXCLUSIVE_DAYS as readonly string[]).includes(d))) {
    report.warnings.push(`วันของเรื่อง ${id} ปนวันพิเศษกับวันอื่น ใช้ ${days[0]} อย่างเดียว`)
    days = [days[0]!]
  }
  return days
}

function lastEpText(v: unknown): string | null {
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : null
  if (typeof v === 'string' && v.trim() !== '') return v.trim()
  return null
}

export function buildStories(
  src: LegacySource,
  now: Date,
  report: ImportReport,
  teamResolver?: TeamResolver,
): Pick<ImportPayload, 'stories' | 'storyStatus' | 'backlog'> {
  const a = src.appdata
  const teams = teamResolver ?? makeTeamResolver(list(a, 'teams').map((t) => String(t.id)))
  const people = new Set(collectPeople(src))
  const week = src.lastResetWeek ?? weekStart(now)
  if (week !== weekStart(now)) report.warnings.push(`สถานะเป็นของสัปดาห์ ${week} ไม่ใช่สัปดาห์นี้`)

  const stories: ImportPayload['stories'] = []
  const status = new Map<string, ImportPayload['storyStatus'][number]>() // keep the last per key
  const backlog: ImportPayload['backlog'] = []
  const seenEp = new Set<string>()
  const seenStory = new Set<string>()

  const addStatus = (storyLegacyId: string, weekStartYmd: string, day: string, st: unknown) => {
    if (st === 'pending' || st === undefined || st === null || st === '') return
    if (typeof st !== 'string' || !STATUS.has(st)) {
      report.warnings.push(`สถานะไม่รู้จัก ${JSON.stringify(st)} ของเรื่อง ${storyLegacyId} (${day})`)
      return
    }
    status.set(`${storyLegacyId}|${weekStartYmd}|${day}`, { storyLegacyId, weekStart: weekStartYmd, day, status: st as 'done' | 'skipped' | 'delayed' })
  }

  const kept: { out: ImportPayload['stories'][number]; src: Obj }[] = []
  for (const s of list(a, 'recurring_stories')) {
    const id = str(s.id)
    if (id === '' || seenStory.has(id)) {
      report.skipped.push({ kind: 'story', legacyId: id, reason: id === '' ? 'ไม่มี id' : 'id ซ้ำ' })
      continue
    }
    seenStory.add(id)
    const rawTeam = s.team === undefined || s.team === null ? '1' : String(s.team)
    const teamId = teams.resolve(rawTeam)
    if (teamId === null) {
      report.skipped.push({ kind: 'story', legacyId: id, reason: `ไม่มีทีม ${rawTeam}` })
      continue
    }
    let storyName = str(s.name)
    if (storyName.trim() === '' && str(s.origName).trim() === '') {
      if (str(s.code).trim() === '') {
        report.skipped.push({ kind: 'story', legacyId: id, reason: 'ไม่มีชื่อและรหัส' })
        continue
      }
      storyName = str(s.code).trim()
      report.warnings.push(`เรื่อง ${id} ไม่มีชื่อ ใช้รหัสแทน`)
    }
    const days = storyDays(s, id, report)
    const person = nm(s.person) || null
    const lc = isObj(s.lcCheck) ? s.lcCheck : null
    let lcBy: string | null = null
    if (lc && nm(lc.by)) {
      if (people.has(nm(lc.by))) lcBy = nm(lc.by)
      else noteUnmatched(report, 'lcCheck.by', nm(lc.by))
    }
    const seasonBy = nm(s.seasonCheckedBy) || null
    const coins = typeof s.coinsPerEp === 'number' && s.coinsPerEp > 0 ? s.coinsPerEp : null
    const out: ImportPayload['stories'][number] = {
      legacyId: id,
      teamLegacyId: teamId,
      person,
      code: str(s.code),
      name: storyName,
      origName: str(s.origName),
      link: str(s.link),
      gdrive: str(s.gdrive),
      days,
      monthDates: days.includes('ตามวันที่') ? monthDays(s.monthDates) : [],
      monthDatesSince: days.includes('ตามวันที่') ? ymdOrNull(s.monthDatesSince, report, `monthDatesSince ของเรื่อง ${id}`) : null,
      lastEp: lastEpText(s.lastEp),
      coinsPerEp: coins,
      dropped: typeof s.dropped === 'string' && DROPPED.has(s.dropped) ? s.dropped : null,
      pauseUntil: ymdOrNull(s.pauseUntil, report, `pauseUntil ของเรื่อง ${id}`),
      lcCheckedAt: lc ? tsOrNull(lc.at, report, `lcCheck.at ของเรื่อง ${id}`) : null,
      lcCheckedBy: lcBy,
      lcFound: !!lc?.found,
      seasonCheckedAt: tsOrNull(s.seasonCheckedAt, report, `seasonCheckedAt ของเรื่อง ${id}`),
      seasonCheckedBy: seasonBy,
      chainId: '',
    }
    stories.push(out)
    teams.used(rawTeam)
    kept.push({ out, src: s })

    // weekly status (data shape §4.3)
    if (days.includes('ตามวันที่')) {
      if (isObj(s.dateStatus)) {
        for (const [ymd, st] of Object.entries(s.dateStatus)) {
          if (isYmd(ymd)) addStatus(id, weekStartOf(ymd), ymd, st)
        }
      }
    } else if (Array.isArray(s.days) && s.days.length > 1) {
      if (isObj(s.statusByDay)) {
        for (const [d, st] of Object.entries(s.statusByDay)) if (days.includes(d)) addStatus(id, week, d, st)
      }
    } else {
      addStatus(id, week, days[0]!, s.status)
    }

    // backlog (data shape §5.3)
    const owners = isObj(s.pendingOwners) ? s.pendingOwners : {}
    for (const raw of Array.isArray(s.pendingEpisodes) ? s.pendingEpisodes : []) {
      const ep = typeof raw === 'number' || typeof raw === 'string' ? String(raw).trim() : ''
      if (ep === '' || ep.length > 30) {
        if (ep !== '') report.warnings.push(`ตอน "${ep}" ของเรื่อง ${id} ยาวเกิน 30 ตัวอักษร ข้าม`)
        continue
      }
      const key = `${id}|${epKey(ep)}`
      if (seenEp.has(key)) continue
      seenEp.add(key)
      const owner = nm(owners[epKey(ep)])
      backlog.push({ storyLegacyId: id, ep, owner: owner && owner !== person ? owner : null })
    }
  }

  // ruling 2: exact duplicate live codes
  const groups = new Map<string, typeof kept>()
  for (const k of kept) {
    const key = k.out.code.replace(/^ +| +$/g, '').toLowerCase()
    if (key === '') continue
    const g = groups.get(key)
    if (g) g.push(k)
    else groups.set(key, [k])
  }
  const used = new Set(groups.keys())
  for (const g of groups.values()) {
    if (g.length < 2) continue
    const keeper = g.find((k) => !k.out.dropped) ?? g[0]!
    let n = 2
    for (const k of g) {
      if (k === keeper) continue
      let to = `${k.out.code} (ซ้ำ ${n})`
      while (used.has(to.replace(/^ +| +$/g, '').toLowerCase())) to = `${k.out.code} (ซ้ำ ${++n})`
      n++
      used.add(to.replace(/^ +| +$/g, '').toLowerCase())
      report.renamedCodes.push({ legacyId: k.out.legacyId, from: k.out.code, to })
      k.out.code = to
    }
  }

  const storyStatus = [...status.values()]
  return { stories, storyStatus, backlog }
}
