import type { PostgrestError } from '@supabase/supabase-js'

const PAGE = 1000

/** PostgREST caps a response at 1000 rows: page with .range() until a short page. */
export async function selectAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: PostgrestError | null }>,
): Promise<T[]> {
  const all: T[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1)
    if (error) throw error
    const rows = data ?? []
    all.push(...rows)
    if (rows.length < PAGE) return all
  }
}

/** The 30-day trash window start (shared by the trash queries). */
export const trashSince = (): string => new Date(Date.now() - 30 * 86400000).toISOString()
