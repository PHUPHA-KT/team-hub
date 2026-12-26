import { describe, expect, it } from 'vitest'
import type { BacklogEp, Story, StatusMap } from '@/features/work/types'
import {
  copyNameText,
  dayStatus,
  displayName,
  endCheckDue,
  epOwner,
  filterStories,
  isEffectivelyDropped,
  isPersonInvolved,
  itemDays,
  linkHostLabel,
  missedRows,
  monthDatesLabel,
  nameMatches,
  pendingEpsByPerson,
  safeUrl,
  sourceInfo,
  statusKey,
  weekEpCount,
  workload,
  type RecurringFilter,
} from './stories'

let n = 0
const ep = (e: string, owner: string | null = null): BacklogEp => ({ id: `e${++n}`, ep: e, epKey: `n:${e}`, ownerPersonId: owner })
const story = (o: Partial<Story> = {}): Story => ({
  id: `s${++n}`, teamId: 't1', personId: 'pA', code: '7-1', name: 'ชื่อ', origName: '',
  days: ['จันทร์'], monthDates: [], monthDatesSince: null, link: '', gdrive: '', lastEp: null,
  coinsPerEp: null, dropped: null, pauseUntil: null, note: '', lcCheckedAt: null, lcCheckedBy: null, lcFound: false,
  seasonCheckedAt: null, seasonCheckedBy: null, backlog: [], ...o,
})
const WED_21 = new Date('2026-12-16T14:00:00Z') // Wed 21:00 BKK, week of 2026-12-14? (effective Wed)
const noFilter: RecurringFilter = {
  teamId: null, dayFilter: 'ทั้งหมด', personFilter: 'ทั้งหมด', showDropped: false, showOnlyPending: false, search: '',
}

describe('names and copy', () => {
  it('copyNameText / displayName / nameMatches', () => {
    expect(copyNameText({ code: '7-18-44', name: '', origName: '원제' })).toBe('7-18-44 · 원제')
    expect(copyNameText({ code: '', name: 'ไทย', origName: 'x' })).toBe('ไทย')
    expect(displayName({ name: '', origName: '' })).toBe('')
    const s = story({ code: 'AB-9', name: 'เรื่อง', origName: 'Orig' })
    expect(nameMatches(s, 'orig')).toBe(true)
    expect(nameMatches(s, 'ab-9')).toBe(true)
    expect(nameMatches(s, 'zzz')).toBe(false)
    expect(nameMatches(s, '')).toBe(true)
  })
})

describe('urls', () => {
  it('sourceInfo', () => {
    expect(sourceInfo('https://www.lezhin.com/x')).toEqual({ label: 'LZ', known: true })
    expect(sourceInfo('https://foo.co.kr/a')).toEqual({ label: 'foo', known: false })
    expect(sourceInfo('https://page.kakao.com/a')).toEqual({ label: 'KKO', known: true })
    expect(sourceInfo('not a url')).toBeNull()
    expect(sourceInfo('')).toBeNull()
  })
  it('safeUrl', () => {
    expect(safeUrl('javascript:alert(1)')).toBe('#')
    expect(safeUrl('example.com/a')).toBe('https://example.com/a')
    expect(safeUrl('  https://a.b/c ')).toBe('https://a.b/c')
    expect(safeUrl('mailto:a@b.c')).toBe('mailto:a@b.c')
    expect(safeUrl('data:text/html,x')).toBe('#')
    expect(safeUrl('')).toBe('#')
  })
  it('linkHostLabel', () => {
    expect(linkHostLabel('https://www.example.com/x')).toBe('example.com')
    expect(linkHostLabel('')).toBe('เปิดโฟลเดอร์โหลด')
  })
})

describe('days and statuses', () => {
  it('itemDays / weekEpCount / monthDatesLabel', () => {
    expect(itemDays(story({ days: [] }))).toEqual(['ไม่ระบุวัน'])
    expect(weekEpCount(story({ days: ['จันทร์', 'พุธ'] }), WED_21)).toBe(2)
    expect(weekEpCount(story({ days: ['จบแล้ว'] }), WED_21)).toBe(0)
    expect(weekEpCount(story({ days: ['ตามวันที่'], monthDates: [1, 2, 3] }), WED_21)).toBe(1)
    expect(weekEpCount(story({ pauseUntil: '2026-12-20' }), WED_21)).toBe(0)
    expect(monthDatesLabel(story({ monthDates: [8, 18, 28] }))).toBe('วันที่ 8·18·28')
    expect(monthDatesLabel(story({ monthDates: [] }))).toBe('ตามวันที่ (ยังไม่ตั้ง)')
  })
  it('statusKey: weekday name for weekly, occurrence date for by-date', () => {
    const w = story({ days: ['จันทร์', 'พฤหัสบดี'] })
    expect(statusKey(w, 'พฤหัสบดี', WED_21)).toBe('พฤหัสบดี')
    const d = story({ days: ['ตามวันที่'], monthDates: [8, 18, 28] })
    expect(statusKey(d, 'ตามวันที่', WED_21)).toBe('2026-12-08')
    expect(statusKey(story({ days: ['ตามวันที่'], monthDates: [] }), 'ตามวันที่', WED_21)).toBeNull()
  })
  it('dayStatus defaults to pending', () => {
    const w = story({ id: 'w1' })
    const d = story({ id: 'd1', days: ['ตามวันที่'], monthDates: [31] })
    const st: StatusMap = { w1: { จันทร์: 'done' }, d1: { '2026-10-31': 'delayed' } }
    expect(dayStatus(w, 'จันทร์', st, WED_21)).toBe('done')
    expect(dayStatus(w, 'พุธ', st, WED_21)).toBe('pending')
    expect(dayStatus(d, 'ตามวันที่', st, new Date('2026-12-01T13:00:00Z'))).toBe('delayed')
    expect(dayStatus(d, 'ตามวันที่', {}, WED_21)).toBe('pending')
  })
})

describe('drop', () => {
  it('effective drop needs empty backlog', () => {
    expect(isEffectivelyDropped(story({ dropped: 'ended' }))).toBe(true)
    expect(isEffectivelyDropped(story({ dropped: 'ended', backlog: [ep('1')] }))).toBe(false)
    expect(isEffectivelyDropped(story())).toBe(false)
  })
})

describe('backlog ownership', () => {
  const s = story({ personId: 'pB', backlog: [ep('12', 'pA'), ep('13'), ep('14', null)] })
  it('epOwner', () => {
    expect(epOwner(s, s.backlog[0]!)).toBe('pA')
    expect(epOwner(s, s.backlog[1]!)).toBe('pB')
  })
  it('pendingEpsByPerson splits between owners', () => {
    expect(pendingEpsByPerson(s)).toEqual({ pA: 1, pB: 2 })
    expect(pendingEpsByPerson(story({ personId: null, backlog: [ep('1')] }))).toEqual({})
  })
  it('isPersonInvolved', () => {
    expect(isPersonInvolved(s, 'pA')).toBe(true)
    expect(isPersonInvolved(s, 'pB')).toBe(true)
    expect(isPersonInvolved(s, 'pC')).toBe(false)
  })
  it('workload attributes the foreign ep to its old owner and uses effective drop', () => {
    const stories = [
      s,
      story({ personId: 'pA', days: ['จันทร์', 'อังคาร'] }),
      story({ personId: 'pA', dropped: 'ended' }), // effectively dropped: ignored
      story({ personId: 'pA', dropped: 'ended', backlog: [ep('5')] }), // pending drop: still counts
    ]
    expect(workload(stories, ['pA', 'pB'], WED_21)).toEqual({
      pA: { stories: 2, week: 3, eps: 2 },
      pB: { stories: 1, week: 1, eps: 2 },
    })
  })
})

describe('season check', () => {
  it('endCheckDue', () => {
    const now = new Date('2026-12-14T13:00:00Z')
    expect(endCheckDue(story({ code: '0-5', days: ['จบแล้ว'] }), now)).toBe(false)
    expect(endCheckDue(story({ code: ' 0-5', days: ['จบแล้ว'] }), now)).toBe(false)
    expect(endCheckDue(story({ days: ['จบแล้ว'] }), now)).toBe(true)
    expect(endCheckDue(story({ days: ['จันทร์'] }), now)).toBe(false)
    expect(endCheckDue(story({ days: ['จบแล้ว'], seasonCheckedAt: '2026-12-02T03:00:00Z' }), now)).toBe(false)
    expect(endCheckDue(story({ days: ['จบแล้ว'], seasonCheckedAt: '2026-11-30T03:00:00Z' }), now)).toBe(true)
    expect(endCheckDue(story({ days: ['จบแล้ว'], seasonCheckedAt: 'bad' }), now)).toBe(true)
    expect(endCheckDue(story({ days: ['จบแล้ว'], dropped: 'ended' }), now)).toBe(false)
  })
})

describe('missedRows', () => {
  it('a Monday story on Wednesday is missed until done', () => {
    const s = story({ id: 'm1' })
    const rows = missedRows([s], {}, WED_21)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ day: 'จันทร์' })
    expect(rows[0]!.story.id).toBe('m1')
    expect(missedRows([s], { m1: { จันทร์: 'done' } }, WED_21)).toHaveLength(0)
    expect(missedRows([s], { m1: { จันทร์: 'delayed' } }, WED_21)).toHaveLength(0)
  })
  it('skips dropped, paused, and other people; by-date sorts first', () => {
    const d = story({ id: 'd', days: ['ตามวันที่'], monthDates: [8] })
    const mon = story({ id: 'm' })
    expect(missedRows([mon, d], {}, WED_21).map((r) => r.story.id)).toEqual(['d', 'm'])
    expect(missedRows([story({ dropped: 'ended' })], {}, WED_21)).toHaveLength(0)
    expect(missedRows([story({ pauseUntil: '2026-12-20' })], {}, WED_21)).toHaveLength(0)
    expect(missedRows([mon], {}, WED_21, 'pZ')).toHaveLength(0)
    expect(missedRows([mon], {}, WED_21, 'pA')).toHaveLength(1)
  })
  it('by-date: 31st in a 30-day month uses the previous occurrence', () => {
    const d = story({ id: 'd', days: ['ตามวันที่'], monthDates: [31] })
    const now = new Date('2026-12-01T13:00:00Z')
    expect(missedRows([d], {}, now)).toHaveLength(1)
    expect(missedRows([d], { d: { '2026-10-31': 'done' } }, now)).toHaveLength(0)
  })
})

describe('filterStories', () => {
  const a = story({ id: 'a', days: ['จันทร์'] })
  const b = story({ id: 'b', days: ['ตามวันที่'], monthDates: [16], personId: 'pB', teamId: 't2' })
  const c = story({ id: 'c', dropped: 'ended', days: ['อังคาร'] })
  const d = story({ id: 'd', dropped: 'lc', backlog: [ep('3', 'pB')] })
  const all = [a, b, c, d]
  const ids = (f: Partial<RecurringFilter>) => filterStories(all, { ...noFilter, ...f }, WED_21).map((s) => s.id)
  it('hides effectively dropped by default; pending-drop stays', () => {
    expect(ids({})).toEqual(['a', 'b', 'd'])
  })
  it('dropped mode shows only effectively dropped and ignores dayFilter', () => {
    expect(ids({ showDropped: true })).toEqual(['c'])
    expect(ids({ showDropped: true, dayFilter: 'จันทร์' })).toEqual(['c'])
  })
  it('team, person (involved), search', () => {
    expect(ids({ teamId: 't2' })).toEqual(['b'])
    expect(ids({ personFilter: 'pB' })).toEqual(['b', 'd'])
    expect(ids({ search: 'ชื่อ' })).toEqual(['a', 'b', 'd'])
    expect(ids({ search: 'nope' })).toEqual([])
  })
  it('showOnlyPending', () => {
    expect(ids({ showOnlyPending: true })).toEqual(['d'])
    expect(ids({ showOnlyPending: true, personFilter: 'pB' })).toEqual(['d'])
    expect(ids({ showOnlyPending: true, personFilter: 'pA' })).toEqual([])
  })
  it('dayFilter: weekday, plus by-date story whose occurrence is today under today weekday', () => {
    expect(ids({ dayFilter: 'จันทร์' })).toEqual(['a', 'd'])
    expect(ids({ dayFilter: 'พุธ' })).toEqual(['b']) // WED_21 effective Wed 12-16, b occurs on 16
    expect(ids({ dayFilter: 'ตามวันที่' })).toEqual(['b'])
  })
})

describe('sourceInfo prototype-key hosts', () => {
  it.each(['https://__proto__/x', 'https://constructor/x', 'https://toString/x'])('%s is an unknown string label', (u) => {
    const r = sourceInfo(u)
    expect(r).not.toBeNull()
    expect(typeof r!.label).toBe('string')
    expect(r!.known).toBe(false)
  })
})
