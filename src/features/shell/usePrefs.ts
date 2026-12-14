import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useSession } from '@/features/auth/AuthProvider'

export interface Prefs {
  theme: 'dark' | 'light'
  viewTeamId: string | null
  autoToday: boolean
}

const DEFAULTS: Prefs = { theme: 'dark', viewTeamId: null, autoToday: false }

export function usePrefs(): { prefs: Prefs; setPrefs: (p: Partial<Prefs>) => Promise<void> } {
  const { session } = useSession()
  const userId = session?.user.id
  const qc = useQueryClient()
  const key = ['prefs', userId]

  const { data } = useQuery({
    queryKey: key,
    enabled: !!userId,
    queryFn: async (): Promise<Prefs> => {
      const { data, error } = await supabase
        .from('user_prefs')
        .select('theme, view_team_id, auto_today')
        .eq('user_id', userId as string)
        .maybeSingle()
      if (error) throw error
      if (!data) return DEFAULTS
      return {
        theme: data.theme === 'light' ? 'light' : 'dark',
        viewTeamId: data.view_team_id,
        autoToday: data.auto_today,
      }
    },
  })

  const prefs = data ?? DEFAULTS

  async function setPrefs(patch: Partial<Prefs>) {
    if (!userId) return
    const previous = qc.getQueryData<Prefs>(key)
    qc.setQueryData<Prefs>(key, { ...prefs, ...patch }) // optimistic: theme flips instantly
    const row: { theme?: string; view_team_id?: string | null; auto_today?: boolean } = {}
    if (patch.theme !== undefined) row.theme = patch.theme
    if (patch.viewTeamId !== undefined) row.view_team_id = patch.viewTeamId
    if (patch.autoToday !== undefined) row.auto_today = patch.autoToday
    const { error } = await supabase.from('user_prefs').update(row).eq('user_id', userId)
    if (error) {
      qc.setQueryData(key, previous)
      throw error
    }
  }

  return { prefs, setPrefs }
}
