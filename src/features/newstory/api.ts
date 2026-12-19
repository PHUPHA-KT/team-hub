import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import type { PostgrestError } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import type { Database } from '@/lib/database.types'
import { fail, inv, NO_RIGHTS, storyColumns, type PgError, type StoryInput } from '@/features/work/api'
import { selectAll, trashSince } from '@/lib/supabaseQuery'
import type { DayName } from '@/features/work/types'
import type { ScheduleStatus } from '@/lib/newstory/schedule'
import { parseSplitMode, type SplitMode } from '@/lib/newstory/split'
import type {
  CodeConflict, NewStory, NewStoryInput, NewStorySplit, ScheduleEntry, ScheduleInput, SerialInfo, TrayItem,
} from './types'

type Fns = Database['public']['Functions']

export const newStoryKeys = {
  newStories: ['newStories'] as const,
  schedule: ['schedule'] as const,
  serials: ['schedule', 'serials'] as const,
  tray: ['newStories', 'tray'] as const,
  teamNote: (teamId: string | null) => ['teamNotes', teamId] as const,
}

const STATUSES: ScheduleStatus[] = ['planned', 'preparing', 'firstout', 'opened']
/** An unknown status falls back to 'planned' (Ref §7.2). */
const toStatus = (s: string): ScheduleStatus => (STATUSES as string[]).includes(s) ? (s as ScheduleStatus) : 'planned'

// ── Reads ───────────────────────────────────────────────────────────────────

interface NewStoryRow {
  id: string; team_id: string; code: string; link: string; gdrive: string; dl_link: string; days: string[]; month_dates: number[]
  split: { from: number; to: number; order: string[]; mode?: string | null; at: string; by: string } | null
  promoted_story_id: string | null; from_schedule_id: string | null; done_at: string | null
  created_at: string | null; deleted_at: string | null; chain_id: string
  new_story_ticks: { person_id: string; ticked_at: string | null }[] | null
  promoted: { code: string; deleted_at: string | null } | null
}

const NEW_COLS =
  'id, team_id, code, link, gdrive, dl_link, days, month_dates, split, promoted_story_id, from_schedule_id, done_at, created_at, deleted_at, chain_id, new_story_ticks(person_id, ticked_at), promoted:stories!promoted_story_id(code, deleted_at)'

function mapNewStory(r: NewStoryRow): NewStory {
  const alive = r.promoted_story_id !== null && r.promoted !== null && r.promoted.deleted_at === null
  const split: NewStorySplit | null = r.split
    ? { from: r.split.from, to: r.split.to, order: r.split.order, mode: parseSplitMode(r.split.mode), at: r.split.at, by: r.split.by }
    : null
  const ticks: Record<string, string> = {}
  for (const t of r.new_story_ticks ?? []) ticks[t.person_id] = t.ticked_at ?? ''
  return {
    id: r.id,
    teamId: r.team_id,
    code: r.code,
    link: r.link,
    gdrive: r.gdrive,
    dlLink: r.dl_link ?? '',
    days: r.days as DayName[],
    monthDates: r.month_dates,
    split,
    promotedStoryId: alive ? r.promoted_story_id : null,
    promotedCode: alive ? r.promoted!.code : null,
    fromScheduleId: r.from_schedule_id,
    doneAt: r.done_at,
    createdAt: r.created_at ?? '',
    deletedAt: r.deleted_at,
    chainId: r.chain_id,
    ticks,
  }
}

/** Live cards plus cards deleted in the last 365 days (history). RLS decides which teams come back; pages filter by view team. */
export function useNewStories(): UseQueryResult<NewStory[]> {
  return useQuery({
    queryKey: newStoryKeys.newStories,
    queryFn: async (): Promise<NewStory[]> => {
      const since = new Date(Date.now() - 365 * 86400000).toISOString()
      const { data, error } = await supabase
        .from('new_stories')
        .select(NEW_COLS)
        .or(`deleted_at.is.null,deleted_at.gte.${since}`)
        .order('created_at', { ascending: false })
      if (error) throw error
      return ((data ?? []) as unknown as NewStoryRow[]).map(mapNewStory)
    },
  })
}

interface ScheduleRow {
  id: string; team_id: string | null; code: string; open_date: string | null; first_date: string | null
  person_id: string | null; link: string; note: string; status: string; sent_to_new: boolean; chain_id: string
}

const SCHEDULE_COLS = 'id, team_id, code, open_date, first_date, person_id, link, note, status, sent_to_new, chain_id'

function mapSchedule(r: ScheduleRow): ScheduleEntry {
  return {
    id: r.id,
    teamId: r.team_id,
    code: r.code,
    openDate: r.open_date,
    firstDate: r.first_date,
    personId: r.person_id,
    link: r.link,
    note: r.note,
    status: toStatus(r.status),
    sentToNew: r.sent_to_new,
    chainId: r.chain_id,
  }
}

export function useSchedule(): UseQueryResult<ScheduleEntry[]> {
  return useQuery({
    queryKey: newStoryKeys.schedule,
    queryFn: async (): Promise<ScheduleEntry[]> => {
      const { data, error } = await supabase.from('schedule_entries').select(SCHEDULE_COLS).is('deleted_at', null)
      if (error) throw error
      return ((data ?? []) as unknown as ScheduleRow[]).map(mapSchedule)
    },
  })
}

/** Cards deleted in the last 30 days, newest deletion first. RLS decides which teams come back. */
export function useDeletedNewStories(): UseQueryResult<NewStory[]> {
  return useQuery({
    queryKey: [...newStoryKeys.newStories, 'deleted'],
    queryFn: async (): Promise<NewStory[]> => {
      const since = trashSince()
      const rows = await selectAll<NewStoryRow>((from, to) =>
        supabase
          .from('new_stories')
          .select(NEW_COLS)
          .not('deleted_at', 'is', null)
          .gte('deleted_at', since)
          .order('deleted_at', { ascending: false })
          .order('id')
          .range(from, to) as unknown as PromiseLike<{ data: NewStoryRow[] | null; error: PostgrestError | null }>,
      )
      return rows.map(mapNewStory)
    },
  })
}

export type DeletedSchedule = ScheduleEntry & { deletedAt: string }

/** Schedule entries deleted in the last 30 days, newest deletion first. */
export function useDeletedSchedule(): UseQueryResult<DeletedSchedule[]> {
  return useQuery({
    queryKey: [...newStoryKeys.schedule, 'deleted'],
    queryFn: async (): Promise<DeletedSchedule[]> => {
      const since = trashSince()
      type R = ScheduleRow & { deleted_at: string }
      const rows = await selectAll<R>((from, to) =>
        supabase
          .from('schedule_entries')
          .select(`${SCHEDULE_COLS}, deleted_at`)
          .not('deleted_at', 'is', null)
          .gte('deleted_at', since)
          .order('deleted_at', { ascending: false })
          .order('id')
          .range(from, to) as unknown as PromiseLike<{ data: R[] | null; error: PostgrestError | null }>,
      )
      return rows.map((r) => ({ ...mapSchedule(r), deletedAt: r.deleted_at }))
    },
  })
}

export function useSerials(): UseQueryResult<SerialInfo[]> {
  return useQuery({
    queryKey: newStoryKeys.serials,
    queryFn: async (): Promise<SerialInfo[]> => {
      const { data, error } = await supabase.rpc('next_serials')
      if (error) throw error
      return (data ?? []).map((r) => ({ series: r.series, maxSerial: r.max_serial, reserved: r.reserved }))
    },
  })
}

export function useTeamNote(teamId: string | null): UseQueryResult<string> {
  return useQuery({
    queryKey: newStoryKeys.teamNote(teamId),
    enabled: teamId !== null,
    queryFn: async (): Promise<string> => {
      const { data, error } = await supabase.from('team_notes').select('text').eq('team_id', teamId as string).maybeSingle()
      if (error) throw error
      return (data as { text: string } | null)?.text ?? ''
    },
  })
}

export function useNewStoryTray(): UseQueryResult<TrayItem[]> {
  return useQuery({
    queryKey: newStoryKeys.tray,
    queryFn: async (): Promise<TrayItem[]> => {
      const { data, error } = await supabase.rpc('new_story_tray')
      if (error) throw error
      return (data ?? []).map((r) => ({
        id: r.id, code: r.code, teamId: r.team_id, teamName: r.team_name, days: r.days as DayName[], monthDates: r.month_dates,
      }))
    },
  })
}

// ── Mutation plumbing ───────────────────────────────────────────────────────

async function rpc<N extends keyof Fns>(name: N, args: Fns[N]['Args']): Promise<{ data: Fns[N]['Returns'] | null; error: PgError | null }> {
  const { data, error } = await supabase.rpc(name, args as never)
  return { data: (data ?? null) as Fns[N]['Returns'] | null, error }
}

async function rpcDone<N extends keyof Fns>(name: N, args: Fns[N]['Args'], ...keys: string[]): Promise<boolean> {
  const { error } = await rpc(name, args)
  if (error) return fail(error)
  await inv(...keys)
  return true
}

async function rpcId<N extends keyof Fns>(name: N, args: Fns[N]['Args'], ...keys: string[]): Promise<string | null> {
  const { data, error } = await rpc(name, args)
  if (error) {
    fail(error, true)
    return null
  }
  await inv(...keys)
  return typeof data === 'string' ? data : null
}

/** RLS drops rows the caller may not write without raising, so an empty result means nothing changed. */
async function writeRows(
  run: () => PromiseLike<{ data: { id?: string }[] | null; error: PgError | null }>,
  ...keys: string[]
): Promise<boolean> {
  const { data, error } = await run()
  if (error) return error.code === '42501' ? fail({ message: NO_RIGHTS }) : fail(error, true)
  if (!data || data.length === 0) return fail({ message: NO_RIGHTS })
  await inv(...keys)
  return true
}

async function insertId(table: 'new_stories' | 'schedule_entries', row: Record<string, unknown>, ...keys: string[]): Promise<string | null> {
  const { data, error } = await supabase.from(table).insert(row as never).select('id').single()
  if (error) {
    fail(error, true)
    return null
  }
  await inv(...keys)
  return (data as { id: string }).id
}

// ── New stories ─────────────────────────────────────────────────────────────

function newStoryColumns(p: Partial<NewStoryInput>): Record<string, unknown> {
  const m: [keyof NewStoryInput, string][] = [
    ['teamId', 'team_id'], ['code', 'code'], ['link', 'link'], ['gdrive', 'gdrive'], ['dlLink', 'dl_link'], ['days', 'days'], ['monthDates', 'month_dates'],
  ]
  const out: Record<string, unknown> = {}
  for (const [k, col] of m) if (p[k] !== undefined) out[col] = p[k]
  return out
}

export const createNewStory = (input: NewStoryInput) => insertId('new_stories', newStoryColumns(input), 'newStories', 'schedule')

// Codes feed next_serials(), which is cached under 'schedule'. An empty patch is a no-op.
const updateNew = (id: string, patch: Record<string, unknown>) =>
  Object.keys(patch).length === 0
    ? Promise.resolve(true)
    : writeRows(() => supabase.from('new_stories').update(patch as never).eq('id', id).select('id'), 'newStories', 'schedule')

export const updateNewStory = (id: string, patch: Partial<NewStoryInput>) => updateNew(id, newStoryColumns(patch))
export const deleteNewStory = (id: string) => updateNew(id, { deleted_at: new Date().toISOString() })

export const restoreNewStory = (id: string) => updateNew(id, { deleted_at: null })

export const setTick = (id: string, personId: string, on: boolean) =>
  rpcDone('set_new_story_tick', { p_id: id, p_person: personId, p_on: on }, 'newStories')

export const saveSplit = (id: string, from: number, to: number, order: string[], mode: SplitMode = 'zigzag') =>
  rpcDone('save_split', { p_id: id, p_from: from, p_to: to, p_order: order, p_mode: mode }, 'newStories', 'teams')

/** Creates the story in the regular work list. Invalidates stories too (the new row) and newStories (promoted state). */
export const promoteNewStory = (id: string, storyInput: StoryInput) =>
  rpcId('promote_new_story', { p_id: id, p_story: storyColumns(storyInput) as never }, 'newStories', 'stories', 'schedule')

export const newStoryFromSchedule = (scheduleId: string, input: NewStoryInput) =>
  rpcId('new_story_from_schedule', { p_schedule: scheduleId, p_new: newStoryColumns(input) as never }, 'newStories', 'schedule')

// ── Schedule ────────────────────────────────────────────────────────────────

function scheduleColumns(p: Partial<ScheduleInput>): Record<string, unknown> {
  const m: [keyof ScheduleInput, string][] = [
    ['teamId', 'team_id'], ['code', 'code'], ['openDate', 'open_date'], ['firstDate', 'first_date'], ['personId', 'person_id'],
    ['link', 'link'], ['note', 'note'], ['status', 'status'],
  ]
  const out: Record<string, unknown> = {}
  for (const [k, col] of m) if (p[k] !== undefined) out[col] = p[k]
  return out
}

export const createSchedule = (input: ScheduleInput) => insertId('schedule_entries', scheduleColumns(input), 'schedule')

const updateSched = (id: string, patch: Record<string, unknown>) =>
  Object.keys(patch).length === 0
    ? Promise.resolve(true)
    : writeRows(() => supabase.from('schedule_entries').update(patch as never).eq('id', id).select('id'), 'schedule')

export const updateSchedule = (id: string, patch: Partial<ScheduleInput>) => updateSched(id, scheduleColumns(patch))
export const deleteSchedule = (id: string) => updateSched(id, { deleted_at: new Date().toISOString() })
export const restoreSchedule = (id: string) => updateSched(id, { deleted_at: null })
export const markSchedule = (id: string, status: ScheduleStatus) => rpcDone('schedule_mark', { p_id: id, p_status: status }, 'schedule')

// ── Team note, code lookups ─────────────────────────────────────────────────

export const saveTeamNote = (teamId: string, text: string) =>
  writeRows(
    () => supabase.from('team_notes').upsert({ team_id: teamId, text } as never, { onConflict: 'team_id' }).select('team_id') as never,
    'teamNotes',
  )

/** Rows of other chains sharing a key with `code`. A lookup failure returns [] without a toast: the DB guard still protects the save. */
export async function codeConflicts(code: string, chainId?: string): Promise<CodeConflict[]> {
  const args = (chainId ? { p_code: code, p_chain: chainId } : { p_code: code }) as Fns['code_conflicts']['Args']
  const { data, error } = await rpc('code_conflicts', args)
  if (error || !data) return []
  return data.map((r) => ({ kind: r.kind as CodeConflict['kind'], code: r.code, teamName: r.team_name }))
}
