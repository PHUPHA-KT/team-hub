import { useEffect } from 'react'
import { supabase } from '@/lib/supabase'
import { queryClient } from '@/lib/queryClient'

/** table -> query-key prefix to invalidate. Backlog rows are embedded in the stories query. */
export const REALTIME_TABLES: Record<string, string> = {
  stories: 'stories',
  story_status: 'story_status',
  backlog_episodes: 'stories',
  day_links: 'day_links',
  day_links_archive: 'day_links_archive',
}

/** Mount once, while signed in. */
export function useWorkRealtime(): void {
  useEffect(() => {
    let channel = supabase.channel('work-changes')
    for (const [table, key] of Object.entries(REALTIME_TABLES)) {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => {
        void queryClient.invalidateQueries({ queryKey: [key] })
      })
    }
    channel.subscribe()
    return () => {
      void supabase.removeChannel(channel)
    }
  }, [])
}
