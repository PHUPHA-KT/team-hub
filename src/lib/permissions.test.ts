import { describe, it, expect } from 'vitest'
import type { Me } from '@/features/auth/useMe'
import { isLeadOf, canSeeMoney, canEditExpense, canSeeBackOffice, canEditTeam, needsLink, navItems } from '@/lib/permissions'

const base = { userId: 'u', email: 'a@b.c', isBackup: false }
const person = { id: 'p', name: 'สมชาย' }
const t1 = { teamId: 't1', teamName: 'ทีม1', sort: 1 }
const t2 = { teamId: 't2', teamName: 'ทีม2', sort: 2 }

const adminMe: Me = { ...base, isAdmin: true, person, teams: [] }
const lead1Me: Me = { ...base, isAdmin: false, person, teams: [{ ...t1, role: 'lead' }] }
const memberMe: Me = { ...base, isAdmin: false, person, teams: [{ ...t1, role: 'member' }] }
const multiMe: Me = { ...base, isAdmin: false, person, teams: [{ ...t1, role: 'member' }, { ...t2, role: 'lead' }] }
const unlinkedMe: Me = { ...base, isAdmin: false, person: null, teams: [] }

describe('permissions', () => {
  it('member sees only the 6 work items', () => {
    expect(navItems(memberMe).map((i) => i.key)).toEqual(['today', 'recurring', 'calendar', 'new', 'schedule', 'all'])
  })
  it('lead sees all 10 in order', () => {
    expect(navItems(lead1Me).map((i) => i.key)).toEqual([
      'today', 'recurring', 'calendar', 'new', 'schedule', 'all', 'expenses', 'income', 'reports', 'admin',
    ])
    expect(navItems(lead1Me).find((i) => i.key === 'admin')).toMatchObject({ label: '⚙ หลังบ้าน', path: '/admin', group: 'admin' })
  })
  it('isLeadOf', () => {
    expect(isLeadOf(multiMe, 't1')).toBe(false)
    expect(isLeadOf(multiMe, 't2')).toBe(true)
    expect(isLeadOf(adminMe, 'anything')).toBe(true)
    expect(canEditTeam(multiMe, 't2')).toBe(true)
    expect(canEditTeam(memberMe, 't1')).toBe(false)
  })
  it('money/back office', () => {
    expect(canSeeMoney(multiMe)).toBe(true)
    expect(canSeeMoney(memberMe)).toBe(false)
    expect(canSeeBackOffice(adminMe)).toBe(true)
    expect(canSeeBackOffice(memberMe)).toBe(false)
  })
  it('needsLink', () => {
    expect(needsLink(unlinkedMe)).toBe(true)
    expect(needsLink({ ...memberMe, teams: [] })).toBe(true)
    expect(needsLink({ ...adminMe, person: null })).toBe(false)
    expect(needsLink(memberMe)).toBe(false)
  })
  it('canEditExpense: admin or the creator', () => {
    expect(canEditExpense(adminMe, { createdBy: 'x' })).toBe(true)
    expect(canEditExpense(lead1Me, { createdBy: 'u' })).toBe(true)
    expect(canEditExpense(lead1Me, { createdBy: 'x' })).toBe(false)
    expect(canEditExpense(lead1Me, { createdBy: null })).toBe(false)
  })
})
