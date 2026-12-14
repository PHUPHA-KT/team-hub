import { describe, expect, test } from 'vitest'
import { agoLabel, group, historyStatus, isFinished, progress } from '@/lib/newstory/progress'

describe('progress / group', () => {
  test('0-member team is not done', () => {
    const p = progress([], new Set())
    expect(p).toEqual({ done: 0, total: 0, missing: [] })
    expect(group(p)).toBe('none')
  })
  test('none, partial, all', () => {
    expect(group(progress(['a', 'b'], new Set()))).toBe('none')
    const part = progress(['a', 'b'], new Set(['a']))
    expect(part).toEqual({ done: 1, total: 2, missing: ['b'] })
    expect(group(part)).toBe('progress')
    expect(group(progress(['a', 'b'], new Set(['a', 'b'])))).toBe('done')
  })
  test('ticks of people outside the team are ignored', () =>
    expect(progress(['a'], new Set(['x']))).toEqual({ done: 0, total: 1, missing: ['a'] }))
})

describe('agoLabel', () => {
  const now = new Date('2027-03-01T12:00:00Z')
  const ago = (ms: number) => new Date(now.getTime() - ms).toISOString()
  const D = 86400e3
  test('labels', () => {
    expect(agoLabel(ago(3600e3), now)).toBe('เพิ่มวันนี้')
    expect(agoLabel(ago(D), now)).toBe('เพิ่มเมื่อวาน')
    expect(agoLabel(ago(5 * D), now)).toBe('เพิ่มเมื่อ 5 วันก่อน')
    expect(agoLabel(ago(29 * D), now)).toBe('เพิ่มเมื่อ 29 วันก่อน')
    expect(agoLabel(ago(65 * D), now)).toBe('เพิ่มเมื่อ 2 เดือนก่อน')
  })
  test('empty for bad or future input', () => {
    expect(agoLabel('', now)).toBe('')
    expect(agoLabel('nope', now)).toBe('')
    expect(agoLabel(ago(-D), now)).toBe('')
  })
})

describe('historyStatus', () => {
  const c = (o: Partial<{ doneAt: string | null; deletedAt: string | null }>) => ({
    doneAt: null, deletedAt: null, promotedStoryId: null, ...o,
  })
  test('done / removed / active', () => {
    expect(historyStatus(c({ doneAt: '2027-01-01T00:00:00Z' }))).toBe('done')
    expect(historyStatus(c({ deletedAt: '2027-01-01T00:00:00Z' }))).toBe('removed')
    expect(historyStatus(c({}))).toBe('active')
    expect(historyStatus({ doneAt: null, deletedAt: null, promotedStoryId: 'x' })).toBe('active')
  })
})

describe('isFinished', () => {
  const c = (o: Partial<{ doneAt: string | null; promotedStoryId: string | null; ticks: Record<string, string> }>) => ({
    doneAt: null, promotedStoryId: null, ticks: {}, ...o,
  })
  test('a promoted card is finished once every current member has ticked, even without done_at', () => {
    expect(isFinished(c({ promotedStoryId: 's1', ticks: { a: 'x' } }), ['a'])).toBe(true)
    expect(isFinished(c({ promotedStoryId: 's1', ticks: { a: 'x' } }), ['a', 'b'])).toBe(false)
  })
  test('a promoted card with done_at is finished', () => {
    expect(isFinished(c({ promotedStoryId: 's1', doneAt: '2027-01-01T00:00:00Z', ticks: { a: 'x' } }), ['a', 'b'])).toBe(true)
  })
  test('an unpromoted card is never finished here', () => {
    expect(isFinished(c({ ticks: { a: 'x' }, doneAt: '2027-01-01T00:00:00Z' }), ['a'])).toBe(false)
  })
  test('a 0-member team is not finished', () => {
    expect(isFinished(c({ promotedStoryId: 's1' }), [])).toBe(false)
  })
})
