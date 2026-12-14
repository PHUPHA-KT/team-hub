import { describe, expect, test } from 'vitest'
import { CODE_SERIES, codeKeys, hasCode, serialOf, splitCodeName } from '@/lib/newstory/codes'

describe('codeKeys (mirrors public.code_keys)', () => {
  test('series list', () => expect([...CODE_SERIES]).toEqual(['18', '11']))
  test('prefix is ignored', () => expect(codeKeys('7-18-44')).toEqual(['s:18-44']))
  test('strips zeros and spaces', () => expect(codeKeys(' 3-18-030-ชื่อ ')).toEqual(['s:18-30']))
  test('two series, sorted', () => expect(codeKeys('11-3-18-5')).toEqual(['s:11-3', 's:18-5']))
  test('plain code', () => expect(codeKeys('ชื่อเรื่อง')).toEqual(['c:ชื่อเรื่อง']))
  test('plain code is lowercased', () => expect(codeKeys('ABC')).toEqual(['c:abc']))
  test('empty', () => {
    expect(codeKeys('')).toEqual([])
    expect(codeKeys('   ')).toEqual([])
  })
  test('trailing letters after the number', () => expect(codeKeys('18-27x')).toEqual(['s:18-27']))
  test('118-2 is not series 18', () => expect(codeKeys('118-2')).toEqual(['c:118-2']))
  test('Thai digits are not series numbers', () => expect(codeKeys('18-๑๒')).toEqual(['c:18-๑๒']))
  test('all zeros becomes 0', () => expect(codeKeys('18-000')).toEqual(['s:18-0']))
  test('only spaces are trimmed, like SQL btrim: a newline is a real character', () => {
    expect(codeKeys('\n')).toEqual(['c:\n'])
    expect(codeKeys('  \n ')).toEqual(['c:\n'])
  })
  test('keys sort as text (collate C): 18-10 before 18-9', () => expect(codeKeys('18-9-18-10')).toEqual(['s:18-10', 's:18-9']))
  test('the 11- anchor needs a start or a dash before it', () => {
    expect(codeKeys('11-5')).toEqual(['s:11-5'])
    expect(codeKeys('3-11-05')).toEqual(['s:11-5'])
    expect(codeKeys('x11-5')).toEqual(['c:x11-5'])
    expect(codeKeys('111-5')).toEqual(['c:111-5'])
  })
  test('duplicates collapse', () => expect(codeKeys('18-5-18-05')).toEqual(['s:18-5']))
})

describe('serialOf', () => {
  test('finds the serial', () => {
    expect(serialOf('7-18-44', '18')).toBe(44)
    expect(serialOf('3-18-30-ชื่อ', '18')).toBe(30)
    expect(serialOf('11-5', '11')).toBe(5)
  })
  test('null when absent', () => {
    expect(serialOf('7-3', '18')).toBeNull()
    expect(serialOf('118-2', '18')).toBeNull()
    expect(serialOf('', '18')).toBeNull()
  })
})

describe('splitCodeName', () => {
  test('numeric prefix plus name', () =>
    expect(splitCodeName('3-18-30-ชื่อเรื่อง')).toEqual({ code: '3-18-30', name: 'ชื่อเรื่อง' }))
  test('only a code', () => expect(splitCodeName('18-25')).toEqual({ code: '18-25', name: '' }))
  test('no numeric prefix', () => expect(splitCodeName('ชื่อ')).toEqual({ code: 'ชื่อ', name: '' }))
})

describe('hasCode', () => {
  test('rejects titles', () => expect(hasCode('ชื่อ')).toBe(false))
  test('accepts codes', () => {
    expect(hasCode('7-18-53')).toBe(true)
    expect(hasCode('18-28')).toBe(true)
  })
  test('rejects single number and empty', () => {
    expect(hasCode('18')).toBe(false)
    expect(hasCode('')).toBe(false)
    expect(hasCode('18-x')).toBe(false)
  })
})
