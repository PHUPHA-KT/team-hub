import type { Me } from '@/features/auth/useMe'

export type NavKey =
  | 'today' | 'recurring' | 'calendar' | 'new' | 'schedule' | 'all' | 'history'
  | 'trash' | 'expenses' | 'income' | 'ledger' | 'reports' | 'admin'

export interface NavItem {
  key: NavKey
  label: string
  icon: string
  path: string
  group: 'work' | 'money' | 'admin'
}

const leadOfAny = (me: Me) => me.teams.some((t) => t.role === 'lead')

export function isLeadOf(me: Me, teamId: string): boolean {
  return me.isAdmin || me.teams.some((t) => t.teamId === teamId && t.role === 'lead')
}
/** Mirrors schedule_entries RLS: admin, lead of the entry's team, or any lead when it has no team. Backup never writes. */
export function canWriteSchedule(me: Me, teamId: string | null): boolean {
  if (me.isBackup) return false
  return me.isAdmin || (teamId === null ? leadOfAny(me) : isLeadOf(me, teamId))
}
export function canSeeMoney(me: Me): boolean {
  return me.isAdmin || leadOfAny(me)
}
/** Mirrors the expenses update policy: admin, or the row's creator. Backup never writes. */
export function canEditExpense(me: Me, e: { createdBy: string | null }): boolean {
  if (me.isBackup) return false
  return me.isAdmin || e.createdBy === me.userId
}
/** Restoring a row that belongs to a team: lead of that team or admin; backup never writes. */
export function canRestoreTeamRow(me: Me, teamId: string): boolean {
  return !me.isBackup && isLeadOf(me, teamId)
}
/** The global audit-log page: admin, backup (read-only), and any team lead (RLS narrows a lead to their own teams). */
export function canSeeHistory(me: Me): boolean {
  return me.isAdmin || me.isBackup || leadOfAny(me)
}
/** The reports page (รายงาน): same audience as the audit log. The money section inside still needs canSeeMoney. */
export function canSeeReports(me: Me): boolean {
  return me.isAdmin || me.isBackup || leadOfAny(me)
}
/** Mirrors the day_links_archive delete policy: admin or any team lead; backup never writes. */
export function canDeleteArchive(me: Me): boolean {
  return !me.isBackup && (me.isAdmin || leadOfAny(me))
}
export function canSeeBackOffice(me: Me): boolean {
  return me.isAdmin || leadOfAny(me)
}
export function canEditTeam(me: Me, teamId: string): boolean {
  return isLeadOf(me, teamId)
}
export function needsLink(me: Me): boolean {
  return !me.isAdmin && (me.person === null || me.teams.length === 0)
}

const item = (key: NavKey, icon: string, text: string, path: string, group: NavItem['group']): NavItem => ({
  key, icon, label: `${icon} ${text}`, path, group,
})

const WORK: NavItem[] = [
  item('today', '🏠', 'วันนี้ของฉัน', '/', 'work'),
  item('recurring', '📋', 'งานประจำ', '/recurring', 'work'),
  item('calendar', '🗓', 'ตารางงาน', '/calendar', 'work'),
  item('new', '✨', 'เรื่องเปิดใหม่', '/new', 'work'),
  item('schedule', '⏳', 'กำหนดการเปิดเรื่อง', '/schedule', 'work'),
  item('all', '🔎', 'ทุกเรื่อง', '/all', 'work'),
]
const HISTORY: NavItem[] = [item('history', '📜', 'ประวัติ', '/history', 'work')]
const TRASH: NavItem[] = [item('trash', '🗑', 'ถังขยะ', '/trash', 'work')]
const MONEY: NavItem[] = [
  item('expenses', '💸', 'ค่าใช้จ่าย', '/expenses', 'money'),
  item('income', '📈', 'รายได้', '/income', 'money'),
  item('ledger', '📒', 'บัญชีทีม', '/ledger', 'money'),
  item('reports', '📊', 'รายงาน', '/reports', 'money'),
]
const ADMIN: NavItem[] = [item('admin', '⚙', 'หลังบ้าน', '/admin', 'admin')]

export function navItems(me: Me): NavItem[] {
  return [...WORK, ...(canSeeHistory(me) ? HISTORY : []), ...(canSeeMoney(me) ? [...TRASH, ...MONEY] : []), ...(canSeeBackOffice(me) ? ADMIN : [])]
}
