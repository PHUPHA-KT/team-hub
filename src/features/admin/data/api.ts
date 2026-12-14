import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'

export type Counts = Record<string, number>
export interface BackupStatus { at: string; counts: Counts }
export interface AppState {
  lastImport: { at: string; final: boolean; counts: Counts } | null
  cutoverDone: { at: string } | null
}

const asCounts = (v: unknown): Counts =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Counts) : {}

/** The single backup_status row, or null when no backup has ever been recorded. */
export function useBackupStatus(): UseQueryResult<BackupStatus | null> {
  return useQuery({
    queryKey: ['backupStatus'],
    refetchInterval: 10 * 60_000,
    queryFn: async (): Promise<BackupStatus | null> => {
      const { data, error } = await supabase.from('backup_status').select('at, counts').maybeSingle()
      if (error) throw error
      return data ? { at: data.at, counts: asCounts(data.counts) } : null
    },
  })
}

/** last_import and cutover_done from app_state (admin/backup only). */
export function useAppState(enabled = true): UseQueryResult<AppState> {
  return useQuery({
    queryKey: ['appState'],
    enabled,
    queryFn: async (): Promise<AppState> => {
      const { data, error } = await supabase.from('app_state').select('key, value').in('key', ['last_import', 'cutover_done'])
      if (error) throw error
      const byKey = new Map((data ?? []).map((r) => [r.key, r.value as Record<string, unknown>]))
      const li = byKey.get('last_import')
      const cd = byKey.get('cutover_done')
      return {
        lastImport: li && typeof li.at === 'string' ? { at: li.at, final: li.final === true, counts: asCounts(li.counts) } : null,
        cutoverDone: cd && typeof cd.at === 'string' ? { at: cd.at } : null,
      }
    },
  })
}
