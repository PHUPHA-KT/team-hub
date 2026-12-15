import { describe, expect, test } from 'vitest'
import { computeSplit, formatEps, parseSplitMode, rotateOrder, splitConf, splitOrderFrom, splitText, validRange } from '@/lib/newstory/split'

const m = (...ids: string[]) => ids.map((personId) => ({ personId }))

describe('computeSplit', () => {
  test('round robin', () =>
    expect(computeSplit(0, 9, ['B', 'C', 'A', 'Z'])).toEqual({ B: [0, 4, 8], C: [1, 5, 9], A: [2, 6], Z: [3, 7] }))
  test('empty when to < from', () => expect(computeSplit(5, 2, ['A', 'B'])).toEqual({ A: [], B: [] }))
  test('empty order', () => expect(computeSplit(1, 3, [])).toEqual({}))
  test('block: even split', () => expect(computeSplit(1, 6, ['A', 'B'], 'block')).toEqual({ A: [1, 2, 3], B: [4, 5, 6] }))
  test('block: uneven gives earlier people the extra (10 / 3 -> 4,3,3)', () =>
    expect(computeSplit(1, 10, ['A', 'B', 'C'], 'block')).toEqual({ A: [1, 2, 3, 4], B: [5, 6, 7], C: [8, 9, 10] }))
  test('block: fixed last person gets the last block', () =>
    expect(computeSplit(0, 4, ['B', 'A', 'Z'], 'block')).toEqual({ B: [0, 1], A: [2, 3], Z: [4] }))
  test('block: fewer episodes than people leaves the tail empty', () =>
    expect(computeSplit(1, 2, ['A', 'B', 'Z'], 'block')).toEqual({ A: [1], B: [2], Z: [] }))
  test('block: to < from and empty order', () => {
    expect(computeSplit(5, 2, ['A', 'B'], 'block')).toEqual({ A: [], B: [] })
    expect(computeSplit(1, 3, [], 'block')).toEqual({})
  })
})

describe('mode helpers', () => {
  test('parseSplitMode defaults to zigzag', () => {
    expect(parseSplitMode('block')).toBe('block')
    for (const v of [undefined, null, '', 'zigzag', 'x', 3]) expect(parseSplitMode(v)).toBe('zigzag')
  })
  test('formatEps', () => {
    expect(formatEps([], 'block')).toBe('—')
    expect(formatEps([7], 'block')).toBe('7')
    expect(formatEps([1, 2, 3, 4], 'block')).toBe('1–4')
    expect(formatEps([1, 3, 5])).toBe('1, 3, 5')
  })
})

describe('splitOrderFrom', () => {
  test('rotates then appends last', () => expect(splitOrderFrom(4, ['A', 'B', 'C'], 'Z')).toEqual(['B', 'C', 'A', 'Z']))
  test('negative pointer', () => expect(splitOrderFrom(-1, ['A', 'B', 'C'], 'Z')).toEqual(['C', 'A', 'B', 'Z']))
  test('no last', () => expect(splitOrderFrom(1, ['A', 'B'], '')).toEqual(['B', 'A']))
  test('only last', () => expect(splitOrderFrom(3, [], 'Z')).toEqual(['Z']))
})

describe('splitConf', () => {
  test('drops departed, appends new members', () => {
    const c = splitConf({ members: m('A', 'C', 'N', 'Z'), splitRotate: ['A', 'B', 'C'], splitLast: 'Z' })
    expect(c).toEqual({ rotate: ['A', 'C', 'N'], last: 'Z' })
  })
  test('last not a member gives empty last', () => {
    const c = splitConf({ members: m('A', 'B'), splitRotate: ['A', 'B'], splitLast: 'Q' })
    expect(c).toEqual({ rotate: ['A', 'B'], last: '' })
  })
  test('null splitLast', () =>
    expect(splitConf({ members: m('A'), splitRotate: [], splitLast: null })).toEqual({ rotate: ['A'], last: '' }))
  test('last is removed from rotate', () =>
    expect(splitConf({ members: m('A', 'Z'), splitRotate: ['Z', 'A'], splitLast: 'Z' })).toEqual({ rotate: ['A'], last: 'Z' }))
  test('only last', () =>
    expect(splitConf({ members: m('Z'), splitRotate: [], splitLast: 'Z' })).toEqual({ rotate: [], last: 'Z' }))
})

describe('rotateOrder', () => {
  test('moves first to end before last', () => expect(rotateOrder(['B', 'C', 'A', 'Z'], 'Z')).toEqual(['C', 'A', 'B', 'Z']))
  test('without last in order', () => expect(rotateOrder(['A', 'B'], 'Z')).toEqual(['B', 'A']))
  test('empty', () => expect(rotateOrder([], '')).toEqual([]))
})

describe('splitText', () => {
  test('block uses compact ranges', () =>
    expect(splitText('18-27', 1, 7, ['A', 'B'], (id) => id, 'block')).toBe(
      '18-27 (ตอน 1–7)\nA: ตอนที่ 1–4 (4 ตอน)\nB: ตอนที่ 5–7 (3 ตอน)',
    ))
  const nameOf = (id: string) => ({ A: 'เอ', B: 'บี' })[id] ?? id
  test('exact lines', () =>
    expect(splitText('18-27', 1, 5, ['A', 'B'], nameOf)).toBe(
      '18-27 (ตอน 1–5)\nเอ: ตอนที่ 1, 3, 5 (3 ตอน)\nบี: ตอนที่ 2, 4 (2 ตอน)',
    ))
  test('person with nothing gets a dash', () =>
    expect(splitText('18-27', 1, 1, ['A', 'B'], nameOf)).toBe(
      '18-27 (ตอน 1–1)\nเอ: ตอนที่ 1 (1 ตอน)\nบี: ตอนที่ — (0 ตอน)',
    ))
})

describe('validRange', () => {
  test('cases', () => {
    expect(validRange(1, 21)).toBe(true)
    expect(validRange(0, 0)).toBe(true)
    expect(validRange(1, 0)).toBe(false)
    expect(validRange(-1, 3)).toBe(false)
    expect(validRange(0, 2000)).toBe(false)
    expect(validRange(0, 1999)).toBe(true)
    expect(validRange(NaN, 3)).toBe(false)
    expect(validRange(1.5, 3)).toBe(false)
  })
})
