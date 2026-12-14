import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { queryClient } from '@/lib/queryClient'
import type { Role } from '@/features/auth/useMe'

export interface PersonRow {
  id: string
  name: string
  userLinked: boolean
  teams: { teamId: string; teamName: string; role: Role }[]
}

interface TeamRef { name: string; deleted_at: string | null }
interface PersonQueryRow {
  id: string
  name: string
  user_id: string | null
  team_members: { role: string; team_id: string; teams: TeamRef | TeamRef[] | null }[]
}

export function usePeople(): UseQueryResult<PersonRow[]> {
  return useQuery({
    queryKey: ['people'],
    queryFn: async (): Promise<PersonRow[]> => {
      const { data, error } = await supabase
        .from('people')
        .select('id, name, user_id, deleted_at, team_members(role, team_id, teams(name, deleted_at))')
        .is('deleted_at', null)
        .order('name')
      if (error) throw error
      return ((data ?? []) as unknown as PersonQueryRow[]).map((p) => ({
        id: p.id,
        name: p.name,
        userLinked: p.user_id !== null,
        teams: p.team_members.flatMap((m) => {
          const t = Array.isArray(m.teams) ? m.teams[0] : m.teams
          if (!t || t.deleted_at) return []
          return [{ teamId: m.team_id, teamName: t.name, role: (m.role === 'lead' ? 'lead' : 'member') as Role }]
        }),
      }))
    },
  })
}

type PgError = { message: string; code?: string }

/** `dupName` is set only where a 23505 means a duplicate person name (people_name_live_uniq). */
function fail(err: PgError, dupName = false): false {
  toast.error(dupName && err.code === '23505' ? 'ชื่อนี้มีอยู่แล้ว' : err.message)
  return false
}

async function done(): Promise<true> {
  await Promise.all(['people', 'teams', 'me'].map((k) => queryClient.invalidateQueries({ queryKey: [k] })))
  return true
}

/** Each mutation resolves true on success; on a Postgres error it toasts the message and resolves false. */
export async function createPerson(name: string): Promise<boolean> {
  const { error } = await supabase.from('people').insert({ name: name.trim() })
  return error ? fail(error, true) : done()
}

export async function renamePerson(id: string, name: string): Promise<boolean> {
  const { data, error } = await supabase.from('people').update({ name: name.trim() }).eq('id', id).select('id')
  if (error) return fail(error, true)
  // RLS filters rows it won't let us touch without raising, so an empty result means nothing changed.
  if (!data || data.length === 0) return fail({ message: 'แก้ได้เฉพาะแอดมิน' })
  return done()
}

export async function softDeletePerson(id: string): Promise<boolean> {
  const { error } = await supabase.from('people').update({ deleted_at: new Date().toISOString() }).eq('id', id)
  return error ? fail(error) : done()
}

export async function addMember(teamId: string, personId: string, role: Role): Promise<boolean> {
  const { error } = await supabase.from('team_members').insert({ team_id: teamId, person_id: personId, role })
  return error ? fail(error) : done()
}

export async function removeMember(teamId: string, personId: string): Promise<boolean> {
  const { data, error } = await supabase.from('team_members').delete().eq('team_id', teamId).eq('person_id', personId).select('person_id')
  if (error) return fail(error)
  if (!data || data.length === 0) return fail({ message: 'เฉพาะแอดมิน' })
  return done()
}

/** Admin only (server enforces). */
export async function setRole(teamId: string, personId: string, role: Role): Promise<boolean> {
  const { error } = await supabase.from('team_members').update({ role }).eq('team_id', teamId).eq('person_id', personId)
  return error ? fail(error) : done()
}
