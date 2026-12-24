import { describe, it, expect } from 'vitest'
import type { Me } from '@/features/auth/useMe'
import { isLeadOf, canSeeMoney, canEditExpense, canRestoreTeamRow, canSeeBackOffice, canSeeHistory, canSeeReports, canEditTeam, needsLink, navItems } from '@/lib/permissions'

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
  it('lead sees all 13 in order', () => {
    expect(navItems(lead1Me).map((i) => i.key)).toEqual([
      'today', 'recurring', 'calendar', 'new', 'schedule', 'all', 'history', 'trash', 'expenses', 'income', 'ledger', 'reports', 'admin',
    ])
    expect(navItems(lead1Me).find((i) => i.key === 'admin')).toMatchObject({ label: '⚙ หลังบ้าน', path: '/admin', group: 'admin' })
  })
  it('trash is shown to a lead and an admin, not to a member or a backup', () => {
    expect(navItems(lead1Me).find((i) => i.key === 'trash')).toMatchObject({ label: '🗑 ถังขยะ', path: '/trash', group: 'work' })
    expect(navItems(adminMe).map((i) => i.key)).toContain('trash')
    expect(navItems(memberMe).map((i) => i.key)).not.toContain('trash')
    expect(navItems({ ...memberMe, isBackup: true }).map((i) => i.key)).not.toContain('trash')
  })
  it('backup never edits expenses or restores team rows, even as lead or admin', () => {
    const bk = { ...lead1Me, isBackup: true }
    expect(canEditExpense(bk, { createdBy: 'u' })).toBe(false)
    expect(canEditExpense({ ...adminMe, isBackup: true }, { createdBy: 'x' })).toBe(false)
    expect(canRestoreTeamRow(bk, 't1')).toBe(false)
    expect(canRestoreTeamRow(lead1Me, 't1')).toBe(true)
    expect(canRestoreTeamRow(lead1Me, 't2')).toBe(false)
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
  it('canSeeHistory: admin, backup and leads, not members; nav item sits after ทุกเรื่อง', () => {
    expect(canSeeHistory(adminMe)).toBe(true)
    expect(canSeeHistory({ ...memberMe, isBackup: true })).toBe(true)
    expect(canSeeHistory(lead1Me)).toBe(true)
    expect(canSeeHistory(multiMe)).toBe(true)
    expect(canSeeHistory(memberMe)).toBe(false)
    expect(navItems(memberMe).map((i) => i.key)).not.toContain('history')
    expect(navItems(lead1Me).find((i) => i.key === 'history')).toMatchObject({ label: '📜 ประวัติ', path: '/history', group: 'work' })
  })
  it('canSeeReports: admin, backup and leads, not members', () => {
    expect(canSeeReports(adminMe)).toBe(true)
    expect(canSeeReports({ ...memberMe, isBackup: true })).toBe(true)
    expect(canSeeReports(lead1Me)).toBe(true)
    expect(canSeeReports(multiMe)).toBe(true)
    expect(canSeeReports(memberMe)).toBe(false)
    expect(canSeeReports(unlinkedMe)).toBe(false)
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
