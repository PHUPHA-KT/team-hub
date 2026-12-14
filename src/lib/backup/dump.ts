import type { SupabaseClient } from '@supabase/supabase-js'
import { selectAll } from '@/lib/supabaseQuery'

/** Every public table except audit_log, with the column rows are ordered by (the primary key). */
const ORDER_BY: Record<string, string> = {
  app_state: 'key',
  backlog_episodes: 'id',
  backup_status: 'id',
  coin_platforms: 'key',
  coin_usage: 'id',
  day_links: 'id',
  day_links_archive: 'id',
  expenses: 'id',
  income: 'id',
  new_stories: 'id',
  new_story_ticks: 'new_story_id',
  people: 'id',
  profiles: 'user_id',
  schedule_entries: 'id',
  stories: 'id',
  story_status: 'story_id',
  team_members: 'team_id',
  team_notes: 'team_id',
  teams: 'id',
  user_prefs: 'user_id',
}

export const BACKUP_TABLES: readonly string[] = Object.keys(ORDER_BY)

export type Dump = { backed_up_at: string; tables: Record<string, unknown[]> }

/** Reads every backup table; any table error throws, so there is never a partial dump. */
export async function dumpAll(client: SupabaseClient): Promise<Dump> {
  const tables: Record<string, unknown[]> = {}
  for (const table of BACKUP_TABLES) {
    const order = ORDER_BY[table]!
    tables[table] = await selectAll<unknown>((from, to) =>
      client.from(table).select('*').order(order).range(from, to),
    )
  }
  return { backed_up_at: new Date().toISOString(), tables }
}
