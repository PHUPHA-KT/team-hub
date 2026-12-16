import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { PostgrestError } from '@supabase/supabase-js'
import { selectAll, trashSince } from '@/lib/supabaseQuery'
import type { Database } from '@/lib/database.types'
import { fail, inv, NO_RIGHTS, type PgError } from '@/features/work/api'
import type { CoinPack, CoinPlatform, CoinUse, Expense, ExpenseInput, Income } from './types'

type Fns = Database['public']['Functions']

export const moneyKeys = {
  platforms: ['coinPlatforms'] as const,
  expenses: ['expenses'] as const,
  usage: (month: string) => ['coinUsage', month] as const,
  totals: ['coinUsage', 'totals'] as const,
  income: (month: string) => ['income', month] as const,
}

const num = (v: unknown): number => Number(v)
const numOrNull = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v))

/** '2026-03' -> last calendar day, e.g. '2026-03-31'. */
function monthEnd(month: string): string {
  const [y, m] = month.split('-').map(Number) as [number, number]
  return `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`
}

// ── Reads ───────────────────────────────────────────────────────────────────

interface PlatformRow {
  key: string; label: string; host: string; per_ep: unknown; unit: string; packs: unknown; sort: number
  opening_coins?: unknown; opening_at?: string | null
}

export function mapPlatform(r: PlatformRow): CoinPlatform {
  const packs = Array.isArray(r.packs) ? (r.packs as { coins: unknown; baht: unknown; note?: string }[]) : []
  return {
    key: r.key,
    label: r.label,
    host: r.host,
    perEp: num(r.per_ep),
    unit: r.unit,
    packs: packs.map((p): CoinPack => ({ coins: num(p.coins), baht: numOrNull(p.baht), note: p.note ?? '' })),
    sort: r.sort,
    openingCoins: numOrNull(r.opening_coins),
    openingAt: r.opening_at ?? null,
  }
}

export function useCoinPlatforms(): UseQueryResult<CoinPlatform[]> {
  return useQuery({
    queryKey: moneyKeys.platforms,
    queryFn: async (): Promise<CoinPlatform[]> => {
      const { data, error } = await supabase.from('coin_platforms').select('key, label, host, per_ep, unit, packs, sort, opening_coins, opening_at').order('sort')
      if (error) throw error
      return ((data ?? []) as unknown as PlatformRow[]).map(mapPlatform)
    },
  })
}

interface ExpenseRow {
  id: string; platform: string; amount: unknown; date: string | null; note: string; coins: unknown
  reimbursed: boolean; created_by: string | null; created_at?: string | null; deleted_at: string | null
}

const EXPENSE_COLS = 'id, platform, amount, date, note, coins, reimbursed, created_by, created_at, deleted_at'

export function mapExpense(r: ExpenseRow): Expense {
  return {
    id: r.id,
    platform: r.platform,
    amount: num(r.amount),
    date: r.date,
    note: r.note,
    coins: numOrNull(r.coins),
    reimbursed: r.reimbursed,
    createdBy: r.created_by,
    createdAt: r.created_at ?? null,
    deletedAt: r.deleted_at,
  }
}

/** Live expenses, newest first. */
export function useExpenses(): UseQueryResult<Expense[]> {
  return useQuery({
    queryKey: moneyKeys.expenses,
    queryFn: async (): Promise<Expense[]> => {
      const rows = await selectAll<ExpenseRow>((from, to) =>
        supabase
          .from('expenses')
          .select(EXPENSE_COLS)
          .is('deleted_at', null)
          .order('date', { ascending: false, nullsFirst: false })
          .order('id')
          .range(from, to) as unknown as PromiseLike<{ data: ExpenseRow[] | null; error: PostgrestError | null }>,
      )
      return rows.map(mapExpense)
    },
  })
}

/** Expenses deleted in the last 30 days, newest deletion first. RLS lets everyone read; the page filters by who may restore. */
export function useDeletedExpenses(): UseQueryResult<Expense[]> {
  return useQuery({
    queryKey: [...moneyKeys.expenses, 'deleted'],
    queryFn: async (): Promise<Expense[]> => {
      const since = trashSince()
      const rows = await selectAll<ExpenseRow>((from, to) =>
        supabase
          .from('expenses')
          .select(EXPENSE_COLS)
          .not('deleted_at', 'is', null)
          .gte('deleted_at', since)
          .order('deleted_at', { ascending: false })
          .order('id')
          .range(from, to) as unknown as PromiseLike<{ data: ExpenseRow[] | null; error: PostgrestError | null }>,
      )
      return rows.map(mapExpense)
    },
  })
}

interface UsageRow {
  id: string; team_id: string; platform: string; coins: unknown; eps: string[]; story_id: string | null; backlog_ep_id: string | null
  date: string; note: string; created_by: string | null; created_at: string | null; deleted_at: string | null
  by: { name: string } | null
}

const USAGE_COLS =
  'id, team_id, platform, coins, eps, story_id, backlog_ep_id, date, note, created_by, created_at, deleted_at, by:people!coin_usage_by_person_fkey(name)'

export function mapUsage(r: UsageRow): CoinUse {
  return {
    id: r.id,
    teamId: r.team_id,
    platform: r.platform,
    coins: num(r.coins),
    eps: r.eps ?? [],
    storyId: r.story_id,
    backlogEpId: r.backlog_ep_id,
    date: r.date,
    note: r.note,
    createdBy: r.created_by,
    byName: r.by?.name ?? null,
    createdAt: r.created_at ?? '',
    deletedAt: r.deleted_at,
  }
}

/** Live usage rows whose `date` falls in `month` (YYYY-MM). RLS decides which teams come back. */
export function useCoinUsage(month: string): UseQueryResult<CoinUse[]> {
  return useQuery({
    queryKey: moneyKeys.usage(month),
    enabled: /^\d{4}-\d{2}$/.test(month), // 'ไม่ระบุ' matches no usage rows
    queryFn: async (): Promise<CoinUse[]> => {
      const rows = await selectAll<UsageRow>((from, to) =>
        supabase
          .from('coin_usage')
          .select(USAGE_COLS)
          .is('deleted_at', null)
          .gte('date', `${month}-01`)
          .lte('date', monthEnd(month))
          .order('date', { ascending: false })
          .order('id')
          .range(from, to) as unknown as PromiseLike<{ data: UsageRow[] | null; error: PostgrestError | null }>,
      )
      return rows.map(mapUsage)
    },
  })
}

/**
 * Manual usage rows deleted in the last 30 days, newest deletion first. Auto rows (backlog_ep_id set) are excluded on
 * purpose: "ลบ (เพิ่มผิด)" refunded them, and restoring one while the episode is re-added would charge twice.
 */
export function useDeletedCoinUse(): UseQueryResult<CoinUse[]> {
  return useQuery({
    queryKey: ['coinUsage', 'deleted'],
    queryFn: async (): Promise<CoinUse[]> => {
      const since = trashSince()
      const rows = await selectAll<UsageRow>((from, to) =>
        supabase
          .from('coin_usage')
          .select(USAGE_COLS)
          .not('deleted_at', 'is', null)
          .is('backlog_ep_id', null)
          .gte('deleted_at', since)
          .order('deleted_at', { ascending: false })
          .order('id')
          .range(from, to) as unknown as PromiseLike<{ data: UsageRow[] | null; error: PostgrestError | null }>,
      )
      return rows.map(mapUsage)
    },
  })
}

/** All-time live usage per platform across every team (RLS hides other teams' rows, so this goes through an RPC). */
export function useCoinTotals(): UseQueryResult<Record<string, number>> {
  return useQuery({
    queryKey: moneyKeys.totals,
    queryFn: async (): Promise<Record<string, number>> => {
      const { data, error } = await supabase.rpc('coin_platform_totals')
      if (error) throw error
      const out: Record<string, number> = {}
      for (const r of data ?? []) out[r.platform] = num(r.used)
      return out
    },
  })
}

interface IncomeRow { id: string; team_id: string; story_id: string; month: string; amount: unknown }

export function mapIncome(r: IncomeRow): Income {
  return { id: r.id, teamId: r.team_id, storyId: r.story_id, month: r.month, amount: num(r.amount) }
}

export function useIncome(month: string): UseQueryResult<Income[]> {
  return useQuery({
    queryKey: moneyKeys.income(month),
    queryFn: async (): Promise<Income[]> => {
      const { data, error } = await supabase
        .from('income')
        .select('id, team_id, story_id, month, amount')
        .eq('month', month)
        .is('deleted_at', null)
      if (error) throw error
      return ((data ?? []) as unknown as IncomeRow[]).map(mapIncome)
    },
  })
}

/** Live income rows for the given months (the import needs every month it will touch). */
export async function fetchIncomeMonths(months: string[]): Promise<Income[]> {
  if (months.length === 0) return []
  const rows = await selectAll<IncomeRow>((from, to) =>
    supabase
      .from('income')
      .select('id, team_id, story_id, month, amount')
      .in('month', months)
      .is('deleted_at', null)
      .order('id')
      .range(from, to) as unknown as PromiseLike<{ data: IncomeRow[] | null; error: PostgrestError | null }>,
  )
  return rows.map(mapIncome)
}

// ── Mutation plumbing ───────────────────────────────────────────────────────

async function rpc<N extends keyof Fns>(name: N, args: Fns[N]['Args']): Promise<{ data: Fns[N]['Returns'] | null; error: PgError | null }> {
  const { data, error } = await supabase.rpc(name, args as never)
  return { data: (data ?? null) as Fns[N]['Returns'] | null, error }
}

/** RLS drops rows the caller may not write without raising, so an empty result means nothing changed. */
async function writeRows(
  run: () => PromiseLike<{ data: { id?: string }[] | null; error: PgError | null }>,
  ...keys: string[]
): Promise<boolean> {
  const { data, error } = await run()
  if (error) return error.code === '42501' ? fail({ message: NO_RIGHTS }) : fail(error)
  if (!data || data.length === 0) return fail({ message: NO_RIGHTS })
  await inv(...keys)
  return true
}

// ── Expenses ────────────────────────────────────────────────────────────────

function expenseColumns(p: Partial<ExpenseInput>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const k of ['platform', 'amount', 'date', 'note', 'coins'] as const) if (p[k] !== undefined) out[k] = p[k]
  return out
}

export async function createExpense(i: ExpenseInput): Promise<boolean> {
  const { error } = await supabase.from('expenses').insert(expenseColumns(i) as never)
  if (error) return error.code === '42501' ? fail({ message: NO_RIGHTS }) : fail(error)
  await inv('expenses')
  return true
}

const patchExpense = (id: string, patch: Record<string, unknown>) =>
  writeRows(() => supabase.from('expenses').update(patch as never).eq('id', id).select('id'), 'expenses')

export const updateExpense = (id: string, patch: Partial<ExpenseInput>) => patchExpense(id, expenseColumns(patch))
export const deleteExpense = (id: string) => patchExpense(id, { deleted_at: new Date().toISOString() })
export const restoreExpense = (id: string) => patchExpense(id, { deleted_at: null })

export const setReimbursed = (ids: string[], val: boolean) =>
  ids.length === 0
    ? Promise.resolve(true)
    : writeRows(() => supabase.from('expenses').update({ reimbursed: val } as never).in('id', ids).select('id'), 'expenses')

// ── Coin usage ──────────────────────────────────────────────────────────────

/** Manual rows only: the DB rejects story_id / backlog_ep_id here. */
export async function addCoinUse(i: { teamId: string; platform: string; coins: number; note: string }): Promise<boolean> {
  const { error } = await supabase
    .from('coin_usage')
    .insert({ team_id: i.teamId, platform: i.platform, coins: i.coins, note: i.note } as never)
  if (error) return error.code === '42501' ? fail({ message: NO_RIGHTS }) : fail(error)
  await inv('coinUsage')
  return true
}

/** Record the real balance of a platform now (null clears it). Admin only. */
export async function setCoinOpening(platform: string, coins: number | null): Promise<boolean> {
  const { error } = await supabase.rpc('set_coin_opening', { p_platform: platform, p_coins: coins as number })
  if (error) return fail(error)
  await inv('coinPlatforms')
  await inv('coinUsage')
  return true
}

const patchUsage = (id: string, patch: Record<string, unknown>) =>
  writeRows(() => supabase.from('coin_usage').update(patch as never).eq('id', id).select('id'), 'coinUsage')

export const deleteCoinUse = (id: string) => patchUsage(id, { deleted_at: new Date().toISOString() })
export const restoreCoinUse = (id: string) => patchUsage(id, { deleted_at: null })

// ── Income ──────────────────────────────────────────────────────────────────

/** null, blank or 0 clears the month (the RPC soft-deletes the row). */
export async function setIncome(storyId: string, month: string, amount: number | null): Promise<boolean> {
  const { error } = await rpc('set_income', { p_story: storyId, p_month: month, p_amount: amount ?? 0 })
  if (error) return fail(error)
  await inv('income')
  return true
}

/** One atomic RPC call. Returns the number of rows written, or null on failure. */
export async function importIncome(items: { storyId: string; month: string; amount: number }[]): Promise<number | null> {
  const rows = items.map((r) => ({ story_id: r.storyId, month: r.month, amount: r.amount }))
  const { data, error } = await rpc('import_income', { p_rows: rows })
  if (error) {
    fail(error)
    return null
  }
  await inv('income')
  return typeof data === 'number' ? data : 0
}

// ── Coins per episode, platforms ────────────────────────────────────────────

export interface RecalcResult { rows: number; eps: number; before: number; after: number }

/** apply=false previews (no change); apply=true rewrites the story's usage rows. Null on failure. */
export async function recalcStoryCoins(storyId: string, apply: boolean): Promise<RecalcResult | null> {
  const { data, error } = await rpc('recalc_story_coins', { p_story: storyId, p_apply: apply })
  if (error) {
    fail(error)
    return null
  }
  const d = (data ?? {}) as Record<string, unknown>
  if (apply) await inv('coinUsage')
  return { rows: num(d.rows ?? 0), eps: num(d.eps ?? 0), before: num(d.before ?? 0), after: num(d.after ?? 0) }
}

/**
 * Admin only. `isNew` inserts a new platform key; otherwise the existing row is updated
 * (the key is never sent in the update set). There is no delete.
 */
export async function saveCoinPlatform(p: CoinPlatform, isNew = false): Promise<boolean> {
  const cols = { label: p.label, host: p.host, per_ep: p.perEp, unit: p.unit, packs: p.packs, sort: p.sort }
  if (isNew) {
    const { error } = await supabase.from('coin_platforms').insert({ key: p.key, ...cols } as never)
    if (error) return error.code === '42501' ? fail({ message: NO_RIGHTS }) : fail(error)
    await inv('coinPlatforms')
    return true
  }
  return writeRows(() => supabase.from('coin_platforms').update(cols as never).eq('key', p.key).select('key') as never, 'coinPlatforms')
}
