import type { CoinPlatform, CoinUse, Expense } from '@/features/money/types'

export interface PlatformStat {
  /** All-time top-ups (baht and coins) for the average rate. */
  baht: number
  bought: number
  /** Usage since the opening balance (all-time when none is set). */
  used: number
  rate: number
  /** Where `rate` comes from: real top-ups, the admin pack price list (no top-up with coins yet), or nowhere. */
  rateSource: 'topups' | 'packs' | 'none'
  /** Opening balance (0 when none) + top-ups since it - used. */
  remaining: number
  opening: number | null
  openingAt: string | null
  /** Top-ups entered after the opening balance (all of them when none is set). */
  boughtSince: number
}
export type CoinStats = Record<string, PlatformStat>

/** Lowercase and keep only a-z. */
export const normPlatform = (t: string): string => t.toLowerCase().replace(/[^a-z]/g, '')

export function platformKeyOf(text: string, platforms: CoinPlatform[]): string | null {
  const n = normPlatform(text)
  if (!n) return null
  return platforms.find((p) => normPlatform(p.key) === n || normPlatform(p.label) === n)?.key ?? null
}

/**
 * All-time weighted average baht per coin; `used` comes from coin_platform_totals(), which already
 * skips usage logged before a platform's opening balance. Top-ups entered before the opening are
 * likewise left out of the balance (they are already inside the opening figure) but still set the rate.
 */
export function coinStats(expenses: Expense[], used: Record<string, number>, platforms: CoinPlatform[]): CoinStats {
  const st: CoinStats = {}
  for (const p of platforms) {
    const opening = p.openingCoins ?? null
    st[p.key] = {
      baht: 0, bought: 0, used: used[p.key] ?? 0, rate: 0, rateSource: 'none', remaining: 0,
      opening, openingAt: opening === null ? null : (p.openingAt ?? null), boughtSince: 0,
    }
  }
  for (const e of expenses) {
    const k = platformKeyOf(e.platform, platforms)
    const c = Number(e.coins)
    if (k && c > 0) {
      const s = st[k]!
      s.baht += e.amount
      s.bought += c
      const since = !s.openingAt || (e.createdAt ? Date.parse(e.createdAt) > Date.parse(s.openingAt) : false)
      if (since) s.boughtSince += c
    }
  }
  for (const p of platforms) {
    const s = st[p.key]!
    if (s.bought) {
      s.rate = s.baht / s.bought
      s.rateSource = 'topups'
    } else {
      s.rate = packRate(p)
      s.rateSource = s.rate ? 'packs' : 'none'
    }
    s.remaining = (s.opening ?? 0) + s.boughtSince - s.used
  }
  return st
}

/** Mean baht per coin over the priced packs in the admin price list; 0 when none has a baht price. */
export function packRate(p: CoinPlatform): number {
  const rates = p.packs.filter((k) => k.baht !== null && k.baht > 0 && k.coins > 0).map((k) => k.baht! / k.coins)
  return rates.length ? rates.reduce((a, b) => a + b, 0) / rates.length : 0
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

/** Mirrors the DB story_platform(): the first platform (by sort) whose host matches the link's host or a subdomain of it. */
export function platformForLink(link: string, platforms: CoinPlatform[]): CoinPlatform | null {
  const host = normalizeHost(link)
  if (!host) return null
  return [...platforms].sort((a, b) => a.sort - b.sort).find((p) => p.host !== '' && (host === p.host || host.endsWith(`.${p.host}`))) ?? null
}
