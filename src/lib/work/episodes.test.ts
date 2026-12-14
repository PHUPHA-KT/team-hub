import { describe, expect, it } from 'vitest'
import { epKey, epLabel, guessNextEp, isLaterEp, parseEpisodeInput, sortEpisodes } from './episodes'

describe('episodes', () => {
  it('parseEpisodeInput splits, drops 0/negatives, canonicalises', () => {
    expect(parseEpisodeInput('12 13, 9.5\nพิเศษ, 0, -3')).toEqual(['12', '13', '9.5', 'พิเศษ'])
    expect(parseEpisodeInput('012, 9.50')).toEqual(['12', '9.5'])
    expect(parseEpisodeInput('x'.repeat(31))).toEqual([])
    expect(parseEpisodeInput('  ')).toEqual([])
  })
  it('epKey matches the DB ep_key trigger', () => {
    expect(epKey('12.0')).toBe('n:12')
    expect(epKey('9.50')).toBe('n:9.5')
    expect(epKey(' 12 ')).toBe('n:12')
    expect(epKey(' พิเศษ ')).toBe('s:พิเศษ')
    expect(epKey('Special 2')).toBe('s:special 2')
  })
  it('epLabel', () => {
    expect(epLabel('12')).toBe('ตอน 12')
    expect(epLabel('พิเศษ')).toBe('พิเศษ')
  })
  it('sortEpisodes: numbers ascending then text', () => {
    expect(sortEpisodes(['พิเศษ', '12', '9.5'])).toEqual(['9.5', '12', 'พิเศษ'])
  })
  it('isLaterEp', () => {
    expect(isLaterEp('12', '11')).toBe(true)
    expect(isLaterEp('11', '12')).toBe(false)
    expect(isLaterEp('พิเศษ', '11')).toBe(false)
    expect(isLaterEp('12', 'พิเศษ')).toBe(false)
    expect(isLaterEp('1', null)).toBe(true)
    expect(isLaterEp('พิเศษ', '')).toBe(true)
  })
  it('guessNextEp', () => {
    expect(guessNextEp('24', ['25.5', 'พิเศษ'])).toBe('26')
    expect(guessNextEp(null, [])).toBe('')
    expect(guessNextEp('พิเศษ', [])).toBe('')
    expect(guessNextEp(null, ['3'])).toBe('4')
  })
})
