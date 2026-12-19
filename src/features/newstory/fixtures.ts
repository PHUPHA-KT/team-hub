import type { Team } from '@/features/admin/teams/api'
import type { Me } from '@/features/auth/useMe'
import type { NewStory } from './types'

export const team1: Team = {
  id: 't1', name: 'ทีม1', sort: 1, splitRotate: [], splitLast: null, splitNext: 0,
  helpers: [],
  members: [
    { personId: 'p1', name: 'สมชาย', role: 'lead' },
    { personId: 'p2', name: 'สมศรี', role: 'member' },
    { personId: 'p3', name: 'สมหมาย', role: 'member' },
  ],
}

export const card = (o: Partial<NewStory> & Pick<NewStory, 'id' | 'code'>): NewStory => ({
  teamId: 't1', link: '', gdrive: '', dlLink: '', days: [], monthDates: [], split: null, promotedStoryId: null, promotedCode: null,
  fromScheduleId: null, doneAt: null, createdAt: '2026-12-10T05:00:00.000Z', deletedAt: null, chainId: `ch-${o.id}`, ticks: {}, ...o,
})

export const meOf = (o: Partial<Me> & { role?: 'lead' | 'member' | 'helper' | null }): Me => ({
  userId: 'u', email: 'x@example.test', isAdmin: false, isBackup: false,
  person: { id: 'p1', name: 'สมชาย' },
  teams: o.role === null ? [] : [{ teamId: 't1', teamName: 'ทีม1', sort: 1, role: o.role ?? 'lead' }],
  ...o,
})
