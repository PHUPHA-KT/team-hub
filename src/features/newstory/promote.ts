import type { Team } from '@/features/admin/teams/api'
import type { Me } from '@/features/auth/useMe'
import type { PromoteInfo } from '@/features/work/components/StoryDialog'
import type { DayName } from '@/features/work/types'
import { isLeadOf } from '@/lib/permissions'
import { splitCodeName } from '@/lib/newstory/codes'
import { progress } from '@/lib/newstory/progress'
import type { NewStory, ScheduleEntry } from './types'

/** Ref §5.2/§5.4. `at` is the calendar cell the card was dropped on; without it the person comes from the linked schedule entry. */
export function buildPromote(
  card: NewStory,
  teams: Team[],
  me: Me,
  schedule: Pick<ScheduleEntry, 'id' | 'personId'>[],
  at?: { personId: string; day: DayName; dayLabel: string },
): { promote: PromoteInfo; teams: Team[]; defaultTeamId: string } {
  // Only teams the user leads can take the story; a person elsewhere cannot be chosen in the dialog.
  const leadable = teams.filter((t) => isLeadOf(me, t.id))
  const nameOf = (id: string) => teams.flatMap((t) => t.members).find((m) => m.personId === id)?.name ?? ''
  const teamOfPerson = (id: string) => {
    const mine = leadable.filter((t) => t.members.some((m) => m.personId === id))
    return mine.find((t) => t.id === card.teamId) ?? mine[0]
  }

  const linked = schedule.find((e) => e.id === card.fromScheduleId)?.personId ?? null
  // A drop target outside every led team cannot be chosen in the dialog, so it is treated like no person.
  const wanted = at?.personId ?? linked
  const personId = wanted && teamOfPerson(wanted) ? wanted : ''
  const team = personId ? teamOfPerson(personId) : undefined
  const teamId = team?.id ?? card.teamId

  const { code, name } = splitCodeName(card.code)
  const title = at && personId
    ? `ย้ายเข้างานประจำ — ${nameOf(at.personId)} · ${at.dayLabel}`
    : `ย้ายเข้างานประจำ — เลือกวัน${personId ? ` (คนทำจากกำหนดการ: ${nameOf(personId)})` : 'และคนทำ'}`

  const members = teams.find((t) => t.id === card.teamId)?.members ?? []
  const missing = progress(members.map((m) => m.personId), new Set(Object.keys(card.ticks))).missing.map(nameOf)

  return {
    teams: leadable,
    defaultTeamId: teamId,
    promote: {
      newStoryId: card.id,
      title,
      chainId: card.chainId,
      missing,
      initial: {
        code, origName: name, teamId, personId,
        days: at ? [at.day] : card.days,
        dates: card.monthDates.join(', '),
        link: card.link, gdrive: card.gdrive,
      },
    },
  }
}
