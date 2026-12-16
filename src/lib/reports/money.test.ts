import { describe, expect, test } from 'vitest'
import type { CoinStats } from '@/lib/money/coins'
import { moneyByMonth } from './money'

const stats: CoinStats = {
  ridi: { baht: 0, bought: 0, used: 0, rate: 0.5, remaining: 0, opening: null, openingAt: null, boughtSince: 0, rateSource: 'topups' },
  lezhin: { baht: 0, bought: 0, used: 0, rate: 2, remaining: 0, opening: null, openingAt: null, boughtSince: 0, rateSource: 'topups' },
}
const months = ['2026-11', '2026-12']
const all = () => true

describe('moneyByMonth', () => {
  test('cost = coins x platform rate, profit = income - cost, per month, with totals', () => {
    const { rows, total } = moneyByMonth({
      months,
      usage: [
        { teamId: 't1', platform: 'ridi', coins: 100, date: '2026-11-30' },
        { teamId: 't1', platform: 'lezhin', coins: 10, date: '2026-12-01' },
        { teamId: 't1', platform: 'ridi', coins: 40, date: '2026-12-31' },
        { teamId: 't1', platform: 'ridi', coins: 999, date: '2027-01-01' }, // out of period
      ],
      income: [{ teamId: 't1', month: '2026-11', amount: 200 }, { teamId: 't1', month: '2026-12', amount: 30 }],
      expenses: [{ amount: 120, date: '2026-11-05' }, { amount: 80, date: '2026-12-09' }, { amount: 50, date: null }],
      stats,
      teamOk: all,
    })
    expect(rows).toEqual([
      { month: '2026-11', coinCost: 50, income: 200, profit: 150, expenses: 120 },
      { month: '2026-12', coinCost: 40, income: 30, profit: -10, expenses: 80 },
    ])
    expect(total).toEqual({ month: 'รวม', coinCost: 90, income: 230, profit: 140, expenses: 200 })
  })

  test('team scope applies to usage and income but not to expenses', () => {
    const { total } = moneyByMonth({
      months,
      usage: [{ teamId: 't1', platform: 'ridi', coins: 10, date: '2026-12-01' }, { teamId: 't2', platform: 'ridi', coins: 10, date: '2026-12-01' }],
      income: [{ teamId: 't1', month: '2026-12', amount: 100 }, { teamId: 't2', month: '2026-12', amount: 500 }],
      expenses: [{ amount: 70, date: '2026-12-01' }],
      stats,
      teamOk: (id) => id === 't1',
    })
    expect(total).toMatchObject({ coinCost: 5, income: 100, profit: 95, expenses: 70 })
  })

  test('deleted rows and unknown platforms contribute nothing', () => {
    const { total } = moneyByMonth({
      months,
      usage: [{ teamId: 't1', platform: 'ridi', coins: 10, date: '2026-12-01', deletedAt: '2026-12-02T00:00:00Z' }, { teamId: 't1', platform: 'nope', coins: 10, date: '2026-12-01' }],
      income: [],
      expenses: [{ amount: 70, date: '2026-12-01', deletedAt: 'x' }],
      stats,
      teamOk: all,
    })
    expect(total).toEqual({ month: 'รวม', coinCost: 0, income: 0, profit: 0, expenses: 0 })
  })
})
