import type { CoinPlatform, CoinUse, Expense } from '@/features/money/types'

export interface PlatformStat {
  baht: number
  bought: number
  used: number
  rate: number
  remaining: number
}
export type CoinStats = Record<string, PlatformStat>

/** Lowercase and keep only a-z. */
export const normPlatform = (t: string): string => t.toLowerCase().replace(/[^a-z]/g, '')

export function platformKeyOf(text: string, platforms: CoinPlatform[]): string | null {
  const n = normPlatform(text)
  if (!n) return null
  return platforms.find((p) => normPlatform(p.key) === n || normPlatform(p.label) === n)?.key ?? null
}

/** All-time weighted average baht per coin; `used` comes from coin_platform_totals(). */
export function coinStats(expenses: Expense[], used: Record<string, number>, platforms: CoinPlatform[]): CoinStats {
  const st: CoinStats = {}
  for (const p of platforms) st[p.key] = { baht: 0, bought: 0, used: used[p.key] ?? 0, rate: 0, remaining: 0 }
  for (const e of expenses) {
    const k = platformKeyOf(e.platform, platforms)
    const c = Number(e.coins)
    if (k && c > 0) {
      st[k]!.baht += e.amount
      st[k]!.bought += c
    }
  }
  for (const s of Object.values(st)) {
    s.rate = s.bought ? s.baht / s.bought : 0
    s.remaining = s.bought - s.used
  }
  return st
}

const rateOf = (stats: CoinStats, platform: string) => stats[platform]?.rate ?? 0

export function teamCoinCost(
  rows: CoinUse[],
  stats: CoinStats,
  teamId: string,
): { baht: number; coinsByPlatform: Record<string, number> } {
  let baht = 0
  const coinsByPlatform: Record<string, number> = {}
  for (const u of rows) {
    if (u.deletedAt || u.teamId !== teamId) continue
    baht += u.coins * rateOf(stats, u.platform)
    coinsByPlatform[u.platform] = (coinsByPlatform[u.platform] ?? 0) + u.coins
  }
  return { baht, coinsByPlatform }
}

export interface StoryCost {
  baht: number
  coins: number
  teamId: string
}

/** Rows without a story are skipped; the team is the first matching row's. */
export function storyCoinCost(rows: CoinUse[], stats: CoinStats): Map<string, StoryCost> {
  const out = new Map<string, StoryCost>()
  for (const u of rows) {
    if (u.deletedAt || !u.storyId) continue
    let o = out.get(u.storyId)
    if (!o) out.set(u.storyId, (o = { baht: 0, coins: 0, teamId: u.teamId }))
    o.coins += u.coins
    o.baht += u.coins * rateOf(stats, u.platform)
  }
  return out
}

/** Platform host as typed by an admin -> bare host: no scheme, www., port, path, query or hash. */
export function normalizeHost(raw: string): string {
  let v = raw.trim().toLowerCase().replace(/^[a-z][a-z0-9+.-]*:\/\//, '')
  v = (v.split(/[/?#]/)[0] ?? '').split(':')[0] ?? ''
  return v.replace(/^www\./, '').trim()
}
