import type { DayName, Story } from '@/features/work/types'
import { displayName, itemDays } from '@/lib/work/stories'
import { DAY_ORDER, EXCLUSIVE_DAYS, WEEKDAYS } from '@/lib/work/time'

export type MovePlan =
  | { kind: 'noop' }
  | { kind: 'error'; toast: string }
  | { kind: 'confirmCollapse'; day: DayName }
  | { kind: 'apply'; personId: string; days: DayName[]; statusCarry?: { from: string; to: string } }

/** `วันจันทร์` for weekdays, the bare name for ตามวันที่ / ไม่ระบุวัน / จบแล้ว. */
export const dayLabel = (d: DayName): string => ((WEEKDAYS as readonly string[]).includes(d) ? `วัน${d}` : d)

const isWeekday = (d: DayName) => (WEEKDAYS as readonly string[]).includes(d)

/** Ref §11 rules 1–5 and 7 (rule 6, the backlog owner question, is the caller's). Pure. */
export function planMove(story: Story, toPersonId: string, toDay: DayName, fromDayIn: DayName): MovePlan {
  const days = itemDays(story)
  const fromDay = days.includes(fromDayIn) ? fromDayIn : days[0]!
  const samePerson = story.personId === toPersonId

  if (toDay === 'ตามวันที่' && fromDay !== toDay && story.monthDates.length === 0) {
    return { kind: 'error', toast: 'ตั้งวันที่ของเดือนก่อน — ดับเบิลคลิกเรื่องเพื่อแก้ไข' }
  }
  if (samePerson && toDay === fromDay) return { kind: 'noop' }

  if (toDay !== fromDay && days.includes(toDay)) {
    if (samePerson) return { kind: 'error', toast: `"${displayName(story) || story.code}" ลง${dayLabel(toDay)}อยู่แล้ว` }
    return { kind: 'apply', personId: toPersonId, days } // only the person changes
  }

  if (toDay === fromDay) return { kind: 'apply', personId: toPersonId, days }

  if (days.length > 1 && (EXCLUSIVE_DAYS as readonly string[]).includes(toDay)) return { kind: 'confirmCollapse', day: toDay }

  const moved = [...new Set(days.map((d) => (d === fromDay ? toDay : d)))].sort((a, b) => DAY_ORDER.indexOf(a) - DAY_ORDER.indexOf(b))
  const plan: MovePlan = { kind: 'apply', personId: toPersonId, days: moved }
  if (isWeekday(fromDay) && isWeekday(toDay)) plan.statusCarry = { from: fromDay, to: toDay }
  return plan
}
