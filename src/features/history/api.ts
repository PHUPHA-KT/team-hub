import { byTeamOrder } from '@/lib/teamOrder'
import { supabase } from '@/lib/supabase'
import { bangkokDayStartUtc, pair, TYPE_TABLES, type AuditRow, type HistoryType, type Names } from '@/lib/audit/summary'

export const PAGE_SIZE = 100

export interface HistoryFilters {
  actor: string
  team: string
  type: HistoryType
  from: string
  to: string
  includeSystem: boolean
  canSeeMoney: boolean
}

export interface HistoryPage {
  rows: AuditRow[]
  actors: Names
  names: Names
  stories: Record<string, string>
  /** True when a full page came back, so another one may exist. */
  more: boolean
}

export interface Cursor {
  at: string
  id: number
}

/** The tables a filter selects; `null` = no table restriction. Viewers without money rights never see money tables. */
export function tablesFor(type: HistoryType, canSeeMoney: boolean): string[] | null {
  if (type !== 'all') return TYPE_TABLES[type]
  return canSeeMoney ? null : Object.entries(TYPE_TABLES).filter(([k]) => k !== 'money').flatMap(([, v]) => v)
}

const uniq = (xs: unknown[]) => [...new Set(xs.filter((x): x is string => typeof x === 'string' && x !== ''))]

async function resolve(rows: AuditRow[]): Promise<Omit<HistoryPage, 'rows' | 'more'>> {
  const actorIds = uniq(rows.map((r) => r.user_id))
  const refIds = (field: Set<string>) =>
    uniq(rows.flatMap((r) => Object.entries(r.diff ?? {}).filter(([k]) => field.has(k)).flatMap(([, v]) => pair(v))))
  const personIds = refIds(new Set(['person_id', 'owner_person_id']))
  const teamIds = uniq([...refIds(new Set(['team_id'])), ...rows.map((r) => r.team_id)])
  const storyIds = uniq(rows.map((r) => r.story_id))

  const actors: Names = {}
  const names: Names = {}
  const stories: Record<string, string> = {}
  await Promise.all([
    actorIds.length > 0 &&
      supabase.from('people').select('user_id, name').in('user_id', actorIds).then(({ data }) => {
        for (const p of (data ?? []) as { user_id: string | null; name: string }[]) if (p.user_id) actors[p.user_id] = p.name
      }),
    personIds.length > 0 &&
      supabase.from('people').select('id, name').in('id', personIds).then(({ data }) => {
        for (const p of (data ?? []) as { id: string; name: string }[]) names[p.id] = p.name
      }),
    teamIds.length > 0 &&
      supabase.from('teams').select('id, name').in('id', teamIds).then(({ data }) => {
        for (const t of (data ?? []) as { id: string; name: string }[]) names[t.id] = t.name
      }),
    storyIds.length > 0 &&
      supabase.from('stories').select('id, code, name').in('id', storyIds).then(({ data }) => {
        for (const s of (data ?? []) as { id: string; code: string; name: string }[]) stories[s.id] = [s.code, s.name].filter(Boolean).join(' ')
      }),
  ])
  return { actors, names, stories }
}

/** One page of audit rows, newest first. Keyset on (at, id) so rows arriving meanwhile never shift the paging. */
export async function fetchHistoryPage(f: HistoryFilters, cursor: Cursor | null): Promise<HistoryPage> {
  let q = supabase.from('audit_log').select('id, at, user_id, table_name, row_id, action, diff, story_id, team_id')
  if (!f.includeSystem) q = q.not('user_id', 'is', null)
  if (f.actor) q = q.eq('user_id', f.actor)
  if (f.team) q = q.eq('team_id', f.team)
  const tables = tablesFor(f.type, f.canSeeMoney)
  if (tables) q = q.in('table_name', tables)
  if (f.from) q = q.gte('at', bangkokDayStartUtc(f.from))
  if (f.to) q = q.lt('at', bangkokDayStartUtc(f.to, 1))
  if (cursor) q = q.or(`at.lt.${cursor.at},and(at.eq.${cursor.at},id.lt.${cursor.id})`)
  const { data, error } = await q.order('at', { ascending: false }).order('id', { ascending: false }).limit(PAGE_SIZE)
  if (error) throw error
  const rows = (data ?? []) as unknown as AuditRow[]
  return { rows, ...(await resolve(rows)), more: rows.length >= PAGE_SIZE }
}

export async function fetchActorOptions(): Promise<{ userId: string; name: string }[]> {
  const { data, error } = await supabase.from('people').select('user_id, name').not('user_id', 'is', null).is('deleted_at', null).order('name')
  if (error) throw error
  return ((data ?? []) as { user_id: string | null; name: string }[]).flatMap((p) => (p.user_id ? [{ userId: p.user_id, name: p.name }] : []))
}

export async function fetchTeamOptions(): Promise<{ id: string; name: string }[]> {
  const { data, error } = await supabase.from('teams').select('id, name, sort').is('deleted_at', null).order('sort')
  if (error) throw error
  return ((data ?? []) as { id: string; name: string; sort: number }[]).sort(byTeamOrder)
}
