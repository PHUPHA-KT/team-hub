import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { fail, inv } from '@/features/work/api'
import { supabase } from '@/lib/supabase'
import { parseSummary, type LedgerSummary } from './summary'

export interface TeamLedger {
  teamId: string
  sheetUrl: string
  /** null until the sheet sends for the first time, or when its format is unknown. */
  summary: LedgerSummary | null
  syncedAt: string | null
}

const KEY = 'teamLedgers'

/** RLS returns only the teams the user may see. */
export function useTeamLedgers(): UseQueryResult<TeamLedger[]> {
  return useQuery({
    queryKey: [KEY],
    queryFn: async (): Promise<TeamLedger[]> => {
      const { data, error } = await supabase.from('team_ledgers').select('team_id, sheet_url, summary, synced_at')
      if (error) throw error
      return (data ?? []).map((r) => ({ teamId: r.team_id, sheetUrl: r.sheet_url, summary: parseSummary(r.summary), syncedAt: r.synced_at }))
    },
  })
}

/** The key is shown once; the server keeps only its hash. */
export async function newLedgerKey(teamId: string): Promise<string | null> {
  const { data, error } = await supabase.rpc('ledger_new_key', { p_team: teamId })
  if (error) {
    fail(error)
    return null
  }
  void inv(KEY)
  return data
}

export async function unlinkLedger(teamId: string): Promise<boolean> {
  const { error } = await supabase.rpc('ledger_unlink', { p_team: teamId })
  if (error) return fail(error)
  await inv(KEY)
  return true
}
