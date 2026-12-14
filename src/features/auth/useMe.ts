import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useSession } from '@/features/auth/AuthProvider'

export type Role = 'lead' | 'member'

export interface Me {
  userId: string
  email: string
  isAdmin: boolean
  isBackup: boolean
  person: { id: string; name: string } | null
  teams: { teamId: string; teamName: string; sort: number; role: Role }[]
}

export function useMe(): UseQueryResult<Me> {
  const { session } = useSession()
  const userId = session?.user.id
  const email = session?.user.email ?? ''

  return useQuery({
    queryKey: ['me', userId],
    enabled: !!userId,
    queryFn: async (): Promise<Me> => {
      const uid = userId as string
      const { data: profile, error: pErr } = await supabase
        .from('profiles')
        .select('is_admin, is_backup')
        .eq('user_id', uid)
        .maybeSingle()
      if (pErr) throw pErr

      const { data: person, error: personErr } = await supabase
        .from('people')
        .select('id, name, team_members(role, team_id, teams(name, sort, deleted_at))')
        .eq('user_id', uid)
        .is('deleted_at', null)
        .maybeSingle()
      if (personErr) throw personErr

      const teams: Me['teams'] = (person?.team_members ?? [])
        .flatMap((tm) => {
          const t = Array.isArray(tm.teams) ? tm.teams[0] : tm.teams
          if (!t || t.deleted_at) return []
          return [{ teamId: tm.team_id, teamName: t.name, sort: t.sort, role: (tm.role === 'lead' ? 'lead' : 'member') as Role }]
        })
        .sort((a, b) => a.sort - b.sort)

      return {
        userId: uid,
        email,
        isAdmin: profile?.is_admin ?? false,
        isBackup: profile?.is_backup ?? false,
        person: person ? { id: person.id, name: person.name } : null,
        teams,
      }
    },
  })
}
