import { Input } from '@/components/ui/input'
import type { DayName } from '@/features/work/types'
import { EXCLUSIVE_DAYS, WEEKDAYS } from '@/lib/work/time'

const MONTH_DAY: DayName = 'ตามวันที่'

export interface DayPickerProps {
  days: DayName[]
  /** Raw month-dates text ("8, 18, 28"), shown only while `ตามวันที่` is ticked. */
  dates: string
  onDays: (days: DayName[]) => void
  onDates: (raw: string) => void
  /** Special days to leave out (the new-story form has no `จบแล้ว`). */
  omit?: readonly DayName[]
}

/** Weekday checkboxes plus the exclusive special days; shared by the story and new-story forms. */
export function DayPicker({ days, dates, onDays, onDates, omit = [] }: DayPickerProps) {
  function toggle(d: DayName, on: boolean) {
    if (!on) return onDays(days.filter((x) => x !== d))
    // The special names exclude everything else; a weekday clears the special ones.
    onDays(EXCLUSIVE_DAYS.includes(d) ? [d] : [...days.filter((x) => !EXCLUSIVE_DAYS.includes(x)), d])
  }
  return (
    <>
      <div className="flex flex-wrap gap-x-3 gap-y-1">
        {[...WEEKDAYS, ...EXCLUSIVE_DAYS].filter((d) => !omit.includes(d)).map((d) => (
          <label key={d} className="inline-flex items-center gap-1 text-sm">
            <input type="checkbox" checked={days.includes(d)} onChange={(e) => toggle(d, e.target.checked)} />
            {d}
          </label>
        ))}
      </div>
      {days.includes(MONTH_DAY) && (
        <Input value={dates} placeholder="วันที่ของเดือน เช่น 8, 18, 28" aria-label="วันที่ของเดือน" onChange={(e) => onDates(e.target.value)} />
      )}
    </>
  )
}
