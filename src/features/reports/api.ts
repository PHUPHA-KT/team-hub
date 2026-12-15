import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import type { PostgrestError } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { selectAll } from '@/lib/supabaseQuery'
import { fetchIncomeMonths } from '@/features/money/api'
import type { CoinUse, Income } from '@/features/money/types'
import type { Period } from '@/lib/reports/period'
import type { REp, RStatus, RStory } from '@/lib/reports/types'
import { weekStartOf } from '@/lib/work/time'

type Page<T> = PromiseLike<{ data: T[] | null; error: PostgrestError | null }>

export interface WorkData {
  stories: RStory[]
  statuses: RStatus[]
  eps: REp[]
  people: Record<string, string>
}

interface StoryRow { id: string; code: string; name: string; orig_name: string; team_id: string; person_id: string | null; deleted_at: string | null }
interface StatusRow { story_id: string; week_start: string; day: string; status: string }
interface EpRow { id: string; story_id: string; ep: string; owner_person_id: string | null; added_at: string | null; done_at: string | null; deleted_at: string | null }

/** Stories (deleted ones too: their past work still counts) of the scoped teams. `teamIds` null = all teams. */
async function fetchStories(teamIds: string[] | null): Promise<RStory[]> {
  if (teamIds && teamIds.length === 0) return []
  const rows = await selectAll<StoryRow>((from, to) => {
    let q = supabase.from('stories').select('id, code, name, orig_name, team_id, person_id, deleted_at')
    if (teamIds) q = q.in('team_id', teamIds)
    return q.order('id').range(from, to) as unknown as Page<StoryRow>
  })
  return rows.map((r) => ({ id: r.id, code: r.code, name: r.name || r.orig_name, teamId: r.team_id, personId: r.person_id, deletedAt: r.deleted_at }))
}

/** Status rows of every week touching the period (the exact occurrence date is checked client-side). */
async function fetchStatuses(p: Period): Promise<RStatus[]> {
  const rows = await selectAll<StatusRow>((from, to) =>
    supabase
      .from('story_status')
      .select('story_id, week_start, day, status')
      .gte('week_start', weekStartOf(p.fromYmd))
      .lte('week_start', p.toYmd)
      .order('story_id')
      .order('week_start')
      .order('day')
      .range(from, to) as unknown as Page<StatusRow>,
  )
  return rows.map((r) => ({ storyId: r.story_id, weekStart: r.week_start, day: r.day, status: r.status as RStatus['status'] }))
}

/**
 * Every episode still open, plus those finished or deleted since the period began
 * (open ones are needed for "now", the rest to rebuild the weekly series and count finished work).
 */
async function fetchEpisodes(p: Period): Promise<REp[]> {
  const rows = await selectAll<EpRow>((from, to) =>
    supabase
      .from('backlog_episodes')
      .select('id, story_id, ep, owner_person_id, added_at, done_at, deleted_at')
      .or(`done_at.is.null,done_at.gte.${p.fromUtc}`)
      .or(`deleted_at.is.null,deleted_at.gte.${p.fromUtc}`)
      .order('id')
      .range(from, to) as unknown as Page<EpRow>,
  )
  return rows.map((r) => ({ id: r.id, storyId: r.story_id, ep: r.ep, ownerPersonId: r.owner_person_id, addedAt: r.added_at, doneAt: r.done_at, deletedAt: r.deleted_at }))
}

async function fetchPeople(): Promise<Record<string, string>> {
  const { data, error } = await supabase.from('people').select('id, name')
  if (error) throw error
  return Object.fromEntries(((data ?? []) as { id: string; name: string }[]).map((p) => [p.id, p.name]))
}

export function useWorkReport(p: Period, teamIds: string[] | null, enabled = true): UseQueryResult<WorkData> {
  return useQuery({
    queryKey: ['reports', 'work', p.fromYmd, p.toYmd, teamIds],
    enabled,
    queryFn: async (): Promise<WorkData> => {
      const [stories, statuses, eps, people] = await Promise.all([fetchStories(teamIds), fetchStatuses(p), fetchEpisodes(p), fetchPeople()])
      // story_status / backlog_episodes have no team column: keep only the scoped stories' rows.
      const ids = new Set(stories.map((s) => s.id))
      return { stories, statuses: statuses.filter((s) => ids.has(s.storyId)), eps: eps.filter((e) => ids.has(e.storyId)), people }
    },
  })
}

export interface MoneyData {
  usage: Pick<CoinUse, 'teamId' | 'platform' | 'coins' | 'date'>[]
  income: Income[]
}

interface UsageRow { team_id: string; platform: string; coins: unknown; date: string }

/** Coin usage dated inside the period and income of its months. Team scope is applied here and again client-side. */
export function useMoneyReport(p: Period, teamIds: string[] | null, enabled: boolean): UseQueryResult<MoneyData> {
  return useQuery({
    queryKey: ['reports', 'money', p.fromYmd, p.toYmd, teamIds],
    enabled,
    queryFn: async (): Promise<MoneyData> => {
      const [usage, income] = await Promise.all([
        selectAll<UsageRow>((from, to) => {
          let q = supabase
            .from('coin_usage')
            .select('team_id, platform, coins, date')
            .is('deleted_at', null)
            .gte('date', p.fromYmd)
            .lte('date', p.toYmd)
          if (teamIds) q = q.in('team_id', teamIds)
          return q.order('id').range(from, to) as unknown as Page<UsageRow>
        }),
        fetchIncomeMonths(p.months),
      ])
      return {
        usage: usage.map((u) => ({ teamId: u.team_id, platform: u.platform, coins: Number(u.coins), date: u.date })),
        income,
      }
    },
  })
}
