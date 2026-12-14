import { describe, expect, test } from 'vitest'
import { computeSplit, rotateOrder, splitConf, splitOrderFrom, splitText, validRange } from '@/lib/newstory/split'

const m = (...ids: string[]) => ids.map((personId) => ({ personId }))

describe('computeSplit', () => {
  test('round robin', () =>
    expect(computeSplit(0, 9, ['B', 'C', 'A', 'Z'])).toEqual({ B: [0, 4, 8], C: [1, 5, 9], A: [2, 6], Z: [3, 7] }))
  test('empty when to < from', () => expect(computeSplit(5, 2, ['A', 'B'])).toEqual({ A: [], B: [] }))
  test('empty order', () => expect(computeSplit(1, 3, [])).toEqual({}))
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
