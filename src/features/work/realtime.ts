import { useEffect } from 'react'
import { supabase } from '@/lib/supabase'
import { queryClient } from '@/lib/queryClient'

/** table -> query-key prefix(es) to invalidate. Usage rows are created and refunded by backlog changes, so backlog_episodes also refreshes coinUsage. Backlog rows are embedded in the stories query; a card's promoted state comes from stories; serials (under 'schedule') read codes from both. */
export const REALTIME_TABLES: Record<string, string | string[]> = {
  stories: ['stories', 'newStories', 'schedule', 'reports'],
  story_status: ['story_status', 'reports'],
  backlog_episodes: ['stories', 'coinUsage', 'reports'],
  day_links: 'day_links',
  day_links_archive: 'day_links_archive',
  schedule_entries: 'schedule',
  new_stories: ['newStories', 'schedule'],
  new_story_ticks: 'newStories',
  team_notes: 'teamNotes',
  expenses: 'expenses',
  coin_usage: ['coinUsage', 'reports'],
  income: ['income', 'reports'],
  coin_platforms: 'coinPlatforms',
  team_ledgers: 'teamLedgers',
}

/** Mount once, while signed in. */
export function useWorkRealtime(): void {
  useEffect(() => {
    let channel = supabase.channel('work-changes')
    for (const [table, keys] of Object.entries(REALTIME_TABLES)) {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => {
        for (const key of [keys].flat()) void queryClient.invalidateQueries({ queryKey: [key] })
      })
    }
    channel.subscribe()
    return () => {
      void supabase.removeChannel(channel)
    }
  }, [])
}
