import { describe, expect, test } from 'vitest'
import { toRole } from './roles'

describe('toRole', () => {
  test('keeps lead and helper; anything else is a member', () => {
    expect(toRole('lead')).toBe('lead')
    expect(toRole('helper')).toBe('helper')
    expect(toRole('member')).toBe('member')
    expect(toRole('other')).toBe('member')
  })
})
