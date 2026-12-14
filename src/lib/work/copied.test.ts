import { beforeEach, describe, expect, it } from 'vitest'
import { isCopied, markCopied } from './copied'

const weekA = new Date('2026-12-15T05:00:00Z')
const weekB = new Date('2026-12-22T05:00:00Z')

describe('copied state', () => {
  beforeEach(() => localStorage.clear())
  it('marks per story, field and row day', () => {
    expect(isCopied('s1', 'link', 'จันทร์', weekA)).toBe(false)
    markCopied('s1', 'link', 'จันทร์', weekA)
    expect(isCopied('s1', 'link', 'จันทร์', weekA)).toBe(true)
    expect(isCopied('s1', 'link', 'พุธ', weekA)).toBe(false)
    expect(isCopied('s1', 'name', 'จันทร์', weekA)).toBe(false)
    markCopied('s1', 'link', 'จันทร์', weekA)
    expect(JSON.parse(localStorage.getItem('copied_week')!)).toEqual({ d: '2026-12-14', k: ['s1:link:จันทร์'] })
  })
  it('resets in a later week', () => {
    markCopied('s1', 'link', 'จันทร์', weekA)
    expect(isCopied('s1', 'link', 'จันทร์', weekB)).toBe(false)
    markCopied('s2', 'name', 'จันทร์', weekB)
    expect(JSON.parse(localStorage.getItem('copied_week')!)).toEqual({ d: '2026-12-21', k: ['s2:name:จันทร์'] })
  })
  it('survives corrupt storage', () => {
    localStorage.setItem('copied_week', '{nope')
    expect(isCopied('s1', 'link', 'จันทร์', weekA)).toBe(false)
    markCopied('s1', 'link', 'จันทร์', weekA)
    expect(isCopied('s1', 'link', 'จันทร์', weekA)).toBe(true)
  })
})
