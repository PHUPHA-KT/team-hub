import { describe, expect, test } from 'vitest'
import type { CoinPlatform, CoinUse, Expense } from '@/features/money/types'
import { coinStats, normalizeHost, normPlatform, platformKeyOf, storyCoinCost, teamCoinCost } from '@/lib/money/coins'

const P = (key: string, label: string): CoinPlatform => ({ key, label, host: '', perEp: 0, unit: '', packs: [], sort: 0 })
const platforms = [P('ridi', 'Ridi'), P('lezhin', 'Lezhin'), P('toptoon', 'Toptoon'), P('mrblue', 'Mr.Blue')]
const ex = (platform: string, amount: number, coins: number | null): Expense => ({
  id: 'x', platform, amount, date: null, note: '', coins, reimbursed: false, createdBy: null, deletedAt: null,
})
const use = (o: Partial<CoinUse>): CoinUse => ({
  id: 'u', teamId: 't1', platform: 'ridi', coins: 0, eps: [], storyId: null, backlogEpId: null, date: '2026-03-01',
  note: '', createdBy: null, byName: null, createdAt: '', deletedAt: null, ...o,
})

describe('coins', () => {
  test('normPlatform', () => {
    expect(normPlatform('Mr.Blue ')).toBe('mrblue')
    expect(normPlatform('เติม')).toBe('')
  })
  test('platformKeyOf', () => {
    expect(platformKeyOf('Mr.Blue', platforms)).toBe('mrblue')
    expect(platformKeyOf('RIDI ', platforms)).toBe('ridi')
    expect(platformKeyOf('mr blue', platforms)).toBe('mrblue')
    expect(platformKeyOf('เติมพ้อยท์', platforms)).toBeNull()
    expect(platformKeyOf('', platforms)).toBeNull()
  })
  const stats = coinStats(
    [ex('Ridi', 3500, 100000), ex('ridi', 175, 5000), ex('Ridi', 99, null), ex('Other', 5, 5)],
    { ridi: 900 },
    platforms,
  )
  test('coinStats', () => {
    expect(stats.ridi!.rate).toBeCloseTo(0.035, 10)
    expect(stats.ridi).toMatchObject({ baht: 3675, bought: 105000, used: 900, remaining: 104100 })
    expect(stats.lezhin).toEqual({ baht: 0, bought: 0, used: 0, rate: 0, remaining: 0 })
  })
  test('teamCoinCost includes manual refund', () => {
    const rows = [use({ coins: 900 }), use({ coins: -300 }), use({ coins: 5, platform: 'lezhin' }), use({ teamId: 't2', coins: 1000 })]
    const c = teamCoinCost(rows, stats, 't1')
    expect(c.coinsByPlatform).toEqual({ ridi: 600, lezhin: 5 })
    expect(c.baht).toBeCloseTo(21, 10)
  })
  test('storyCoinCost ignores rows without story, first row team', () => {
    const rows = [
      use({ storyId: 's1', coins: 300, teamId: 't1' }),
      use({ storyId: 's1', coins: 300, teamId: 't2' }),
      use({ coins: 999 }),
    ]
    const m = storyCoinCost(rows, stats)
    expect([...m.keys()]).toEqual(['s1'])
    expect(m.get('s1')!.coins).toBe(600)
    expect(m.get('s1')!.baht).toBeCloseTo(21, 10)
    expect(m.get('s1')!.teamId).toBe('t1')
  })
})

describe('normalizeHost', () => {
  test('strips scheme, www, port, path, query and case', () => {
    expect(normalizeHost('  https://www.RidiBooks.com/books/1?a=b#c ')).toBe('ridibooks.com')
    expect(normalizeHost('lezhin.com:8080/x')).toBe('lezhin.com')
    expect(normalizeHost('www.toptoon.com')).toBe('toptoon.com')
    expect(normalizeHost('   ')).toBe('')
  })
})
