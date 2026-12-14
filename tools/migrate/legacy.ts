import type { SupabaseClient } from '@supabase/supabase-js'
import { selectAll } from '@/lib/supabaseQuery'

type KvRow = { key: string; value: unknown; updated_at: string | null }

/** Parse a stored value: JSON when it is JSON, otherwise the raw string (e.g. schedule_note). */
function parseValue(v: unknown): unknown {
  if (typeof v !== 'string') return v
  try {
    return JSON.parse(v) as unknown
  } catch {
    return v
  }
}

/** Read-only: select the global app_kv rows of the old site and return the raw backup shape. */
export async function fetchLegacy(client: SupabaseClient): Promise<unknown> {
  const rows = await selectAll<KvRow>((from, to) =>
    client.from('app_kv').select('key, value, updated_at').eq('scope', 'global').order('key').range(from, to),
  )
  const keys: Record<string, { updated_at: string | null; value: unknown }> = {}
  for (const r of rows) keys[r.key] = { updated_at: r.updated_at, value: parseValue(r.value) }
  return { fetched_at: new Date().toISOString(), keys }
}
