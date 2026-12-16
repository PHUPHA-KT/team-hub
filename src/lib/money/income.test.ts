import { describe, expect, test } from 'vitest'
import type { CoinUse, Income } from '@/features/money/types'
import type { Story } from '@/features/work/types'
import { incomeRows, teamIncomeCard } from '@/lib/money/income'

const st = (id: string, code: string, o: Partial<Story> = {}): Story =>
  ({ id, teamId: 't1', code, name: `n${code}`, origName: '', dropped: null, backlog: [], ...o }) as Story
const inc = (storyId: string, amount: number, teamId = 't1'): Income => ({ id: `i${storyId}`, teamId, storyId, month: '2026-03', amount })
const cost = (id: string, baht: number, teamId = 't1') => [id, { baht, coins: 1, teamId }] as const
const all = () => true

describe('incomeRows', () => {
  const stories = [
    st('a', '18-10'), st('b', '18-9'), st('c', '5-1', { dropped: 'ถูกดรอป' as never }), st('d', '9-1', { teamId: 't2' }),
  ]
  test('sorted thai numeric, dropped hidden', () => {
    const r = incomeRows({ stories, income: [], cost: new Map(), teamOk: all, showAll: false })
    expect(r.rows.map((x) => x.story.code)).toEqual(['9-1', '18-9', '18-10'])
  })
  test('dropped shown with showAll or income or cost', () => {
    expect(incomeRows({ stories, income: [], cost: new Map(), teamOk: all, showAll: true }).rows).toHaveLength(4)
    expect(incomeRows({ stories, income: [inc('c', 5)], cost: new Map(), teamOk: all, showAll: false }).rows.map((x) => x.story.id)).toContain('c')
    expect(incomeRows({ stories, income: [], cost: new Map([cost('c', 2)]), teamOk: all, showAll: false }).rows.map((x) => x.story.id)).toContain('c')
  })
  test('team filter and row values', () => {
    const r = incomeRows({
      stories, income: [inc('a', 1000)], cost: new Map([cost('a', 300.4)]), teamOk: (t) => t === 't1', showAll: false,
    })
    expect(r.rows.map((x) => x.story.id)).toEqual(['b', 'a'])
    expect(r.rows[1]).toMatchObject({ amount: 1000, cost: 300.4, coins: 1, teamId: 't1' })
    expect(r.rows[1]!.profit).toBeCloseTo(699.6, 10)
  })
  test('income of a story in another team still lists with stored team', () => {
    const r = incomeRows({ stories, income: [inc('d', 50, 't1')], cost: new Map(), teamOk: (t) => t === 't1', showAll: false })
    expect(r.rows.find((x) => x.story.id === 'd')).toMatchObject({ teamId: 't1', amount: 50 })
  })
  test('orphans: income for a story not in the list, filtered by team', () => {
    const r = incomeRows({
      stories, income: [inc('gone', 70), inc('gone2', 9, 't2')], cost: new Map(), teamOk: (t) => t === 't1', showAll: false,
    })
    expect(r.orphans.map((o) => o.storyId)).toEqual(['gone'])
  })
})

describe('teamIncomeCard', () => {
  test('income, cost, net', () => {
    const stats = { ridi: { baht: 0, bought: 0, used: 0, rate: 0.5, remaining: 0, opening: null, openingAt: null, boughtSince: 0, rateSource: 'topups' as const } }
    const usage = [{ teamId: 't1', platform: 'ridi', coins: 100, deletedAt: null }, { teamId: 't2', platform: 'ridi', coins: 100, deletedAt: null }] as CoinUse[]
    expect(teamIncomeCard([inc('a', 1000), inc('b', 500, 't2')], usage, stats, 't1')).toEqual({ income: 1000, cost: 50, net: 950 })
  })
})
