import { describe, expect, test } from 'vitest'
import type { CoinPlatform, CoinUse, Expense } from '@/features/money/types'
import { coinStats, normalizeHost, normPlatform, platformForLink, platformKeyOf, storyCoinCost, teamCoinCost } from '@/lib/money/coins'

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
    expect(stats.lezhin).toEqual({ baht: 0, bought: 0, used: 0, rate: 0, remaining: 0, opening: null, openingAt: null, boughtSince: 0, rateSource: 'none' })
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

describe('coinStats with an opening balance', () => {
  const at = '2026-12-16T05:00:00Z'
  const withOpening = platforms.map((p) => (p.key === 'ridi' ? { ...p, openingCoins: 400, openingAt: at } : p))
  const exp = (coins: number, amount: number, createdAt: string | null): Expense =>
    ({ id: createdAt ?? 'x', platform: 'Ridi', amount, date: null, note: '', coins, reimbursed: false, createdBy: null, createdAt, deletedAt: null })

  test('remaining = opening + top-ups after it - usage after it', () => {
    const s = coinStats(
      [exp(5000, 175, '2026-12-01T00:00:00Z'), exp(10000, 350, '2026-12-17T00:00:00Z')],
      { ridi: 300 },
      withOpening,
    ).ridi!
    expect(s.boughtSince).toBe(10000)
    expect(s.remaining).toBe(400 + 10000 - 300)
    expect(s.rate).toBeCloseTo(525 / 15000)
  })

  test('top-ups with no created time do not count after an opening', () => {
    expect(coinStats([exp(5000, 175, null)], {}, withOpening).ridi!.remaining).toBe(400)
  })

  test('no opening keeps the old all-time balance', () => {
    const s = coinStats([exp(5000, 175, null)], { ridi: 300 }, platforms).ridi!
    expect(s.opening).toBeNull()
    expect(s.remaining).toBe(4700)
  })
})

describe('pack price fallback', () => {
  const ridi: CoinPlatform = {
    ...P('ridi', 'Ridi'),
    packs: [{ coins: 5000, baht: 175, note: '' }, { coins: 10000, baht: 350, note: '' }, { coins: 60, baht: null, note: '₩' }],
  }

  test('no top-up with coins: rate comes from the priced packs', () => {
    const s = coinStats([], { ridi: 1200 }, [ridi]).ridi!
    expect(s.rateSource).toBe('packs')
    expect(s.rate).toBeCloseTo(0.035)
  })

  test('a top-up with coins wins over the price list', () => {
    const s = coinStats([ex('Ridi', 100, 1000)], {}, [ridi]).ridi!
    expect(s.rateSource).toBe('topups')
    expect(s.rate).toBe(0.1)
  })

  test('no priced pack: no rate', () => {
    expect(coinStats([], {}, [P('lezhin', 'Lezhin')]).lezhin!.rateSource).toBe('none')
  })
})

describe('platformForLink', () => {
  const P = [
    { key: 'b', label: 'B', host: 'example.com', perEp: 1, unit: '', packs: [], sort: 2 },
    { key: 'a', label: 'A', host: 'ridibooks.com', perEp: 1, unit: '', packs: [], sort: 1 },
    { key: 'n', label: 'N', host: '', perEp: 1, unit: '', packs: [], sort: 0 },
  ]
  test('matches host, subdomains and www, like the DB story_platform()', () => {
    expect(platformForLink('https://ridibooks.com/books/1', P)?.key).toBe('a')
    expect(platformForLink('https://www.ridibooks.com', P)?.key).toBe('a')
    expect(platformForLink('m.example.com:8080/x?y', P)?.key).toBe('b')
    expect(platformForLink('https://notexample.com', P)).toBeNull()
    expect(platformForLink('', P)).toBeNull()
  })
})

