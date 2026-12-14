import { describe, expect, test } from 'vitest'
import { card, meOf, team1 } from './fixtures'
import { buildPromote } from './promote'

const team2 = { ...team1, id: 't2', name: 'ทีม2', members: [{ personId: 'p9', name: 'คนทีมอื่น', role: 'member' as const }] }

describe('buildPromote', () => {
  test('a drop on a person outside every led team does not name that person', () => {
    const b = buildPromote(card({ id: 'c1', code: '18-30' }), [team1, team2], meOf({ role: 'lead' }), [], { personId: 'p9', day: 'พุธ', dayLabel: 'วันพุธ' })
    expect(b.promote.title).toBe('ย้ายเข้างานประจำ — เลือกวันและคนทำ')
    expect(b.promote.initial.personId).toBe('')
  })

  test('a drop on a led person names them', () => {
    const b = buildPromote(card({ id: 'c1', code: '18-30' }), [team1, team2], meOf({ role: 'lead' }), [], { personId: 'p2', day: 'พุธ', dayLabel: 'วันพุธ' })
    expect(b.promote.title).toBe('ย้ายเข้างานประจำ — สมศรี · วันพุธ')
  })
})
