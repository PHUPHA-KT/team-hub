import { queryOptions, useQuery, type UseQueryResult } from '@tanstack/react-query'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { queryClient } from '@/lib/queryClient'
import { byTeamOrder } from '@/lib/teamOrder'

export interface TeamMember {
  personId: string
  name: string
  role: 'lead' | 'member'
}

export interface Team {
  id: string
  name: string
  sort: number
  splitRotate: string[]
  splitLast: string | null
  /** Rotation pointer: index into the team's rotation for the next first person (Ref §4.1). */
  splitNext: number
  /** Workers only (lead + member): owners, calendar rows, ticks, split, workload. */
  members: TeamMember[]
  /** ผู้ช่วย: may tick this team's work but are never listed as its workers. */
  helpers: TeamHelper[]
}

export interface TeamHelper {
  personId: string
  name: string
}

interface TeamRow {
  id: string
  name: string
  sort: number
  split_rotate: string[]
  split_last: string | null
  split_next: number | null
  team_members: {
    role: string
    person_id: string
    people: { id: string; name: string; deleted_at: string | null } | { id: string; name: string; deleted_at: string | null }[] | null
  }[]
}

export const teamsQueryOptions = queryOptions({
  queryKey: ['teams'],
  queryFn: async (): Promise<Team[]> => {
    const { data, error } = await supabase
      .from('teams')
      .select('id, name, sort, split_rotate, split_last, split_next, deleted_at, team_members(role, person_id, people(id, name, deleted_at))')
      .is('deleted_at', null)
      .order('sort')
    if (error) throw error
    return ((data ?? []) as unknown as TeamRow[]).sort(byTeamOrder).map((t) => {
      const live = t.team_members.flatMap((m) => {
        const p = Array.isArray(m.people) ? m.people[0] : m.people
        return !p || p.deleted_at ? [] : [{ personId: m.person_id, name: p.name, role: m.role }]
      })
      return {
        id: t.id,
        name: t.name,
        sort: t.sort,
        splitRotate: t.split_rotate ?? [],
        splitLast: t.split_last,
        splitNext: t.split_next ?? 0,
        members: live
          .filter((m) => m.role !== 'helper')
          .map((m) => ({ personId: m.personId, name: m.name, role: (m.role === 'lead' ? 'lead' : 'member') as 'lead' | 'member' })),
        helpers: live.filter((m) => m.role === 'helper').map((m) => ({ personId: m.personId, name: m.name })),
      }
    })
  },
})

export function useTeams(): UseQueryResult<Team[]> {
  return useQuery(teamsQueryOptions)
}

export interface TeamPatch {
  name?: string
  sort?: number
  split_rotate?: string[]
  split_last?: string | null
}

type PgError = { message: string; code?: string }

function fail(err: PgError): false {
  toast.error(err.code === '23505' ? 'ชื่อนี้มีอยู่แล้ว' : err.message)
  return false
}

async function done(): Promise<true> {
  await Promise.all([queryClient.invalidateQueries({ queryKey: ['teams'] }), queryClient.invalidateQueries({ queryKey: ['me'] })])
  return true
}

/** Each mutation resolves true on success; on a Postgres error it toasts the message and resolves false. */
export async function createTeam(name: string, sort = 0): Promise<boolean> {
  const { error } = await supabase.from('teams').insert({ name: name.trim(), sort })
  return error ? fail(error) : done()
}

export async function updateTeam(id: string, patch: TeamPatch): Promise<boolean> {
  const { error } = await supabase.from('teams').update(patch).eq('id', id)
  return error ? fail(error) : done()
}

export async function softDeleteTeam(id: string): Promise<boolean> {
  const { error } = await supabase.from('teams').update({ deleted_at: new Date().toISOString() }).eq('id', id)
  return error ? fail(error) : done()
}
