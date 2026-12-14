import type { CoinUse, Income } from '@/features/money/types'
import type { Story } from '@/features/work/types'
import { teamCoinCost, type CoinStats, type StoryCost } from '@/lib/money/coins'
import { displayName, isEffectivelyDropped } from '@/lib/work/stories'

export interface IncomeRow {
  story: Story
  teamId: string
  amount: number
  cost: number
  coins: number
  profit: number
}

export function incomeRows(a: {
  stories: Story[]
  income: Income[]
  cost: Map<string, StoryCost>
  teamOk: (teamId: string) => boolean
  showAll: boolean
}): { rows: IncomeRow[]; orphans: Income[] } {
  const inc = new Map(a.income.map((i) => [i.storyId, i]))
  const rows: IncomeRow[] = []
  for (const story of a.stories) {
    const i = inc.get(story.id)
    const c = a.cost.get(story.id)
    const has = (!!i && a.teamOk(i.teamId)) || (!!c && a.teamOk(c.teamId))
    const inView = a.teamOk(story.teamId)
    if (!has && !(inView && (a.showAll || !isEffectivelyDropped(story)))) continue
    const amount = i?.amount ?? 0
    const cost = c?.baht ?? 0
    rows.push({ story, teamId: i?.teamId ?? c?.teamId ?? story.teamId, amount, cost, coins: c?.coins ?? 0, profit: amount - cost })
  }
  rows.sort(
    (x, y) =>
      x.story.code.localeCompare(y.story.code, 'th', { numeric: true }) ||
      displayName(x.story).localeCompare(displayName(y.story), 'th'),
  )
  const live = new Set(a.stories.map((s) => s.id))
  return { rows, orphans: a.income.filter((i) => !live.has(i.storyId) && a.teamOk(i.teamId)) }
}

export function teamIncomeCard(
  income: Income[],
  usage: CoinUse[],
  stats: CoinStats,
  teamId: string,
): { income: number; cost: number; net: number } {
  const inc = income.filter((i) => i.teamId === teamId).reduce((s, i) => s + i.amount, 0)
  const cost = teamCoinCost(usage, stats, teamId).baht
  return { income: inc, cost, net: inc - cost }
}
