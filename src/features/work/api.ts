import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { queryClient } from '@/lib/queryClient'
import type { Database } from '@/lib/database.types'
import { weekStart, weekStartOf, workDay } from '@/lib/work/time'
import type { ArchiveSet, DayLink, DayName, DropReason, Status, StatusMap, Story } from './types'

export const workKeys = {
  stories: (teamId: string | 'all') => ['stories', teamId] as const,
  statuses: (week: string) => ['story_status', week] as const,
  dayLinks: ['day_links'] as const,
  archive: ['day_links_archive'] as const,
}

/** What lc_check returns and lc_undo takes back: the story's previous check state. */
export interface LcPrev {
  lc_checked_at: string | null
  lc_checked_by: string | null
  lc_found: boolean
  dropped: DropReason | null
}

export type StoryInput = Pick<
  Story,
  'teamId' | 'personId' | 'code' | 'name' | 'origName' | 'days' | 'monthDates' | 'monthDatesSince' | 'link' | 'gdrive' | 'lastEp' | 'coinsPerEp'
> & Partial<Pick<Story, 'note'>>

// ── Reads ───────────────────────────────────────────────────────────────────

interface BacklogRow { id: string; ep: string; ep_key: string; owner_person_id: string | null; done_at: string | null; deleted_at: string | null }
interface StoryRow {
  id: string; team_id: string; person_id: string | null; code: string; name: string; orig_name: string
  days: string[]; month_dates: number[]; month_dates_since: string | null; link: string; gdrive: string; note: string
  last_ep: string | null; coins_per_ep: number | null; dropped: string | null; pause_until: string | null
  lc_checked_at: string | null; lc_checked_by: string | null; lc_found: boolean
  season_checked_at: string | null; season_checked_by: string | null
  backlog_episodes: BacklogRow[] | null
}

const STORY_COLS =
  'id, team_id, person_id, code, name, orig_name, days, month_dates, month_dates_since, link, gdrive, note, last_ep, coins_per_ep, dropped, pause_until, lc_checked_at, lc_checked_by, lc_found, season_checked_at, season_checked_by, backlog_episodes(id, ep, ep_key, owner_person_id, done_at, deleted_at)'

export function mapStory(r: StoryRow): Story {
  return {
    id: r.id,
    teamId: r.team_id,
    personId: r.person_id,
    code: r.code,
    name: r.name,
    origName: r.orig_name,
    days: r.days as DayName[],
    monthDates: r.month_dates,
    monthDatesSince: r.month_dates_since,
    link: r.link,
    gdrive: r.gdrive,
    note: r.note,
    lastEp: r.last_ep,
    coinsPerEp: r.coins_per_ep,
    dropped: r.dropped as DropReason | null,
    pauseUntil: r.pause_until,
    lcCheckedAt: r.lc_checked_at,
    lcCheckedBy: r.lc_checked_by,
    lcFound: r.lc_found,
    seasonCheckedAt: r.season_checked_at,
    seasonCheckedBy: r.season_checked_by,
    backlog: (r.backlog_episodes ?? [])
      .filter((b) => b.done_at === null && b.deleted_at === null)
      .map((b) => ({ id: b.id, ep: b.ep, epKey: b.ep_key, ownerPersonId: b.owner_person_id })),
  }
}

export function useStories(teamId: string | null): UseQueryResult<Story[]> {
  return useQuery({
    queryKey: workKeys.stories(teamId ?? 'all'),
    queryFn: async (): Promise<Story[]> => {
      let q = supabase
        .from('stories')
        .select(STORY_COLS)
        .is('deleted_at', null)
        .is('backlog_episodes.done_at', null)
        .is('backlog_episodes.deleted_at', null)
      if (teamId) q = q.eq('team_id', teamId)
      const { data, error } = await q.order('code')
      if (error) throw error
      return ((data ?? []) as unknown as StoryRow[]).map(mapStory)
    },
  })
}

/** Stories deleted in the last 30 days, newest deletion first. Lead/admin only in practice (RLS decides). */
export function useDeletedStories(): UseQueryResult<Story[]> {
  return useQuery({
    queryKey: [...workKeys.stories('all'), 'deleted'],
    queryFn: async (): Promise<Story[]> => {
      const since = new Date(Date.now() - 30 * 86400000).toISOString()
      const { data, error } = await supabase
        .from('stories')
        .select(STORY_COLS)
        .not('deleted_at', 'is', null)
        .gte('deleted_at', since)
        .is('backlog_episodes.done_at', null)
        .is('backlog_episodes.deleted_at', null)
        .order('deleted_at', { ascending: false })
      if (error) throw error
      return ((data ?? []) as unknown as StoryRow[]).map(mapStory)
    },
  })
}

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/

function shiftYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10)
}

export function useStatuses(): UseQueryResult<StatusMap> {
  const week = weekStart()
  return useQuery({
    queryKey: workKeys.statuses(week),
    queryFn: async (): Promise<StatusMap> => {
      const cutoff = shiftYmd(workDay().ymd, -100)
      const cols = 'story_id, week_start, day, status'
      // Weekly rows: this week only. By-date rows: day is a date >= cutoff (Thai weekday names sort after '9999-12-31').
      const [weekly, byDate] = await Promise.all([
        supabase.from('story_status').select(cols).eq('week_start', week),
        supabase
          .from('story_status')
          .select(cols)
          .gte('week_start', weekStartOf(cutoff))
          .gte('day', cutoff)
          .lte('day', '9999-12-31'),
      ])
      if (weekly.error) throw weekly.error
      if (byDate.error) throw byDate.error
      const map: StatusMap = {}
      for (const r of [...(weekly.data ?? []), ...(byDate.data ?? [])]) {
        const keep = DATE_KEY.test(r.day) ? r.day >= cutoff : r.week_start === week
        if (!keep) continue
        ;(map[r.story_id] ??= {})[r.day] = r.status as Exclude<Status, 'pending'>
      }
      return map
    },
  })
}

export function useDayLinks(): UseQueryResult<DayLink[]> {
  return useQuery({
    queryKey: workKeys.dayLinks,
    queryFn: async (): Promise<DayLink[]> => {
      const { data, error } = await supabase.from('day_links').select('id, day, url, label, sort').order('sort')
      if (error) throw error
      return (data ?? []).map((r) => ({ id: r.id, day: r.day as DayName, url: r.url, label: r.label, sort: r.sort }))
    },
  })
}

export function useArchive(): UseQueryResult<ArchiveSet[]> {
  return useQuery({
    queryKey: workKeys.archive,
    queryFn: async (): Promise<ArchiveSet[]> => {
      const { data, error } = await supabase
        .from('day_links_archive')
        .select('id, saved_at, saved_by_name, links')
        .order('saved_at', { ascending: false })
      if (error) throw error
      return (data ?? []).map((r) => ({
        id: r.id,
        savedAt: r.saved_at ?? '',
        savedByName: r.saved_by_name,
        links: r.links as unknown as ArchiveSet['links'],
      }))
    },
  })
}

// ── Mutation plumbing ───────────────────────────────────────────────────────

export type PgError = { message: string; code?: string }
type Fns = Database['public']['Functions']

export function fail(err: PgError, storyDup = false): false {
  toast.error(storyDup && err.code === '23505' ? 'รหัสนี้มีอยู่แล้ว' : err.message)
  return false
}

// Story codes share one claim namespace with new stories and the schedule (next_serials, code checks), so those refresh too.
const STORY_WRITE_KEYS = ['stories', 'newStories', 'schedule'] as const

const LEAD_ONLY = 'เฉพาะหัวหน้าทีม'
export const NO_RIGHTS = 'ไม่มีสิทธิ์'

/** Query keys whose data the reports page also reads; writing any of them makes ['reports'] stale. */
const REPORT_SOURCES = new Set(['stories', 'story_status', 'coinUsage', 'income'])

export async function inv(...keys: string[]): Promise<void> {
  const all = keys.some((k) => REPORT_SOURCES.has(k)) ? [...keys, 'reports'] : keys
  await Promise.all(all.map((k) => queryClient.invalidateQueries({ queryKey: [k] })))
}

async function call<N extends keyof Fns>(name: N, args: Fns[N]['Args']): Promise<{ data: Fns[N]['Returns'] | null; error: PgError | null }> {
  const { data, error } = await supabase.rpc(name, args as never)
  return { data: (data ?? null) as Fns[N]['Returns'] | null, error }
}

// The refetch is not awaited: the server is ~150 ms away per round trip, and the screen updates when it lands.
async function rpcDone<N extends keyof Fns>(name: N, args: Fns[N]['Args'], ...keys: string[]): Promise<boolean> {
  const { error } = await call(name, args)
  if (error) return fail(error)
  void inv(...keys)
  return true
}

/** StatusMap with one story/key set; 'pending' is stored as no row. */
export function patchStatusMap(map: StatusMap, storyId: string, key: string, status: Status): StatusMap {
  const row = { ...map[storyId] }
  if (status === 'pending') delete row[key]
  else row[key] = status
  return { ...map, [storyId]: row }
}

// ── Status, backlog, member RPCs ────────────────────────────────────────────

/** Optimistic: the button flips at once; the cache rolls back if the server refuses. */
export async function setStatus(storyId: string, key: string, status: Status): Promise<boolean> {
  const filter = { queryKey: ['story_status'] }
  await queryClient.cancelQueries(filter)
  const before = queryClient.getQueriesData<StatusMap>(filter)
  queryClient.setQueriesData<StatusMap>(filter, (old) => (old ? patchStatusMap(old, storyId, key, status) : old))
  const { error } = await call('set_story_status', { p_story: storyId, p_key: key, p_status: status })
  if (error) {
    // Undo only this cell, so other ticks made while this call was in flight survive.
    for (const [k, data] of before) {
      const prev = (data?.[storyId]?.[key] ?? 'pending') as Status
      queryClient.setQueryData<StatusMap>(k, (cur) => (cur ? patchStatusMap(cur, storyId, key, prev) : cur))
    }
    return fail(error)
  }
  void inv('story_status')
  return true
}

/** `free` queues the episodes without charging coins (free specials). */
export async function addBacklog(storyId: string, eps: string[], free = false): Promise<number | null> {
  const { data, error } = await call('add_backlog', { p_story: storyId, p_eps: eps, ...(free && { p_free: true }) })
  if (error) {
    fail(error)
    return null
  }
  await inv('stories')
  return typeof data === 'number' ? data : 0
}

export const finishBacklog = (epId: string) => rpcDone('finish_backlog', { p_ep: epId }, 'stories')
export const unfinishBacklog = (epId: string) => rpcDone('unfinish_backlog', { p_ep: epId }, 'stories')
export const removeBacklog = (epId: string) => rpcDone('remove_backlog', { p_ep: epId }, 'stories')
export const clearBacklog = (storyId: string) => rpcDone('clear_backlog', { p_story: storyId }, 'stories')
export const missedToBacklog = (storyId: string, key: string, eps: string[]) =>
  rpcDone('missed_to_backlog', { p_story: storyId, p_key: key, p_eps: eps }, 'stories', 'story_status')

export function setStoryLinks(storyId: string, links: { link?: string; gdrive?: string }): Promise<boolean> {
  // The server treats null as "leave unchanged"; generated types omit the nullability, and every argument must be sent.
  return rpcDone('set_story_links', { p_story: storyId, p_link: links.link ?? null, p_gdrive: links.gdrive ?? null } as Fns['set_story_links']['Args'], 'stories')
}

export const setLastEp = (storyId: string, lastEp: string | null) =>
  rpcDone('set_last_ep', { p_story: storyId, p_last_ep: lastEp } as Fns['set_last_ep']['Args'], 'stories')

export async function lcCheck(storyId: string, found: boolean): Promise<LcPrev | null> {
  const { data, error } = await call('lc_check', { p_story: storyId, p_found: found })
  if (error) {
    fail(error)
    return null
  }
  await inv('stories')
  return data as unknown as LcPrev
}

export const lcUndo = (storyId: string, prev: LcPrev) =>
  rpcDone('lc_undo', { p_story: storyId, p_prev: prev as unknown as Fns['lc_undo']['Args']['p_prev'] }, 'stories')
export const seasonCheck = (storyId: string) => rpcDone('season_check', { p_story: storyId }, 'stories')

// ── Lead writes (direct table) ──────────────────────────────────────────────

export function storyColumns(p: Partial<StoryInput>): Record<string, unknown> {
  const m: [keyof StoryInput, string][] = [
    ['teamId', 'team_id'], ['personId', 'person_id'], ['code', 'code'], ['name', 'name'], ['origName', 'orig_name'],
    ['days', 'days'], ['monthDates', 'month_dates'], ['monthDatesSince', 'month_dates_since'], ['link', 'link'],
    ['gdrive', 'gdrive'], ['note', 'note'], ['lastEp', 'last_ep'], ['coinsPerEp', 'coins_per_ep'],
  ]
  const out: Record<string, unknown> = {}
  for (const [k, col] of m) if (p[k] !== undefined) out[col] = p[k]
  return out
}

/** RLS drops rows the caller may not write without raising, so an empty result means nothing changed. */
async function updateStories(id: string, patch: Record<string, unknown>): Promise<boolean> {
  const { data, error } = await supabase.from('stories').update(patch as never).eq('id', id).select('id')
  if (error) return fail(error, true)
  if (!data || data.length === 0) return fail({ message: LEAD_ONLY })
  await inv(...STORY_WRITE_KEYS)
  return true
}

export async function createStory(input: StoryInput): Promise<string | null> {
  const { data, error } = await supabase.from('stories').insert(storyColumns(input) as never).select('id').single()
  if (error) {
    fail(error, true)
    return null
  }
  await inv(...STORY_WRITE_KEYS)
  return (data as { id: string }).id
}

export const updateStory = (id: string, patch: Partial<StoryInput>) => updateStories(id, storyColumns(patch))
export const deleteStory = (id: string) => updateStories(id, { deleted_at: new Date().toISOString() })
export const restoreStory = (id: string) => updateStories(id, { deleted_at: null })
export const dropStory = (id: string, reason: DropReason | null) => updateStories(id, { dropped: reason })
export const pauseStory = (id: string, until: string | null) => updateStories(id, { pause_until: until })

export async function reassignStory(
  id: string,
  to: { personId: string | null; teamId: string; days: DayName[]; keepOldOwnerEps: boolean },
): Promise<boolean> {
  if (to.keepOldOwnerEps) {
    const { data: cur, error: curErr } = await supabase.from('stories').select('person_id').eq('id', id).single()
    if (curErr) return fail(curErr)
    const old = (cur as { person_id: string | null } | null)?.person_id ?? null
    if (old && old !== to.personId) {
      const { error } = await supabase
        .from('backlog_episodes')
        .update({ owner_person_id: old })
        .eq('story_id', id)
        .is('owner_person_id', null)
        .is('done_at', null)
        .is('deleted_at', null)
      if (error) return fail(error)
    }
  }
  return updateStories(id, { person_id: to.personId, team_id: to.teamId, days: to.days })
}

// ── Day links ───────────────────────────────────────────────────────────────

export async function addDayLink(day: DayName, url: string, label: string): Promise<boolean> {
  const { data: last, error: e1 } = await supabase
    .from('day_links').select('sort').eq('day', day).order('sort', { ascending: false }).limit(1)
  if (e1) return fail(e1)
  const sort = ((last ?? [])[0]?.sort ?? 0) + 1
  const { error } = await supabase.from('day_links').insert({ day, url, label, sort })
  if (error) return fail(error)
  await inv('day_links')
  return true
}

export async function updateDayLink(id: string, patch: { url: string; label: string }): Promise<boolean> {
  const { data, error } = await supabase.from('day_links').update(patch).eq('id', id).select('id')
  if (error) return fail(error)
  if (!data || data.length === 0) return fail({ message: NO_RIGHTS })
  await inv('day_links')
  return true
}

export async function deleteDayLink(id: string): Promise<boolean> {
  const { data, error } = await supabase.from('day_links').delete().eq('id', id).select('id')
  if (error) return fail(error)
  if (!data || data.length === 0) return fail({ message: NO_RIGHTS })
  await inv('day_links')
  return true
}

/** Places the link in `day`, just before `beforeId` (end of the day when null) using a fractional sort. */
export async function moveDayLink(id: string, day: DayName, beforeId: string | null): Promise<boolean> {
  const { data, error: e1 } = await supabase.from('day_links').select('id, sort').eq('day', day).order('sort')
  if (e1) return fail(e1)
  const list = (data ?? []).filter((l) => l.id !== id)
  const idx = beforeId ? list.findIndex((l) => l.id === beforeId) : -1
  let sort: number
  if (idx < 0) sort = (list[list.length - 1]?.sort ?? 0) + 1
  else if (idx === 0) sort = list[0].sort - 1
  else sort = (list[idx - 1].sort + list[idx].sort) / 2
  const { data: moved, error } = await supabase.from('day_links').update({ day, sort }).eq('id', id).select('id')
  if (error) return fail(error)
  if (!moved || moved.length === 0) return fail({ message: NO_RIGHTS })
  await inv('day_links')
  return true
}

export const archiveDayLinks = (byName: string) =>
  rpcDone('archive_day_links', { p_by_name: byName }, 'day_links', 'day_links_archive')

export async function deleteArchive(id: string): Promise<boolean> {
  const { data, error } = await supabase.from('day_links_archive').delete().eq('id', id).select('id')
  if (error) return fail(error)
  if (!data || data.length === 0) return fail({ message: NO_RIGHTS })
  await inv('day_links_archive')
  return true
}
