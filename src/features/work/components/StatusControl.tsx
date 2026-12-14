import type { DayName, Status, StatusMap, Story } from '@/features/work/types'
import { setStatus } from '@/features/work/api'
import { useUndo } from '@/features/work/undo'
import { dayStatus, displayName, statusKey } from '@/lib/work/stories'
import { isPaused, thaiDateLabel } from '@/lib/work/time'
import { STATUS_META } from '@/lib/work/colors'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'

const STATUS_ORDER: Status[] = ['pending', 'done', 'skipped', 'delayed']

export function StatusControl({
  story,
  rowDay,
  statuses,
  readOnly,
}: {
  story: Pick<Story, 'id' | 'code' | 'name' | 'origName' | 'monthDates' | 'pauseUntil'>
  rowDay: DayName
  statuses: StatusMap
  readOnly: boolean
}) {
  const undo = useUndo()

  if (isPaused(story.pauseUntil)) {
    const back = story.pauseUntil ? thaiDateLabel(story.pauseUntil) : ''
    return (
      <span className="shrink-0 rounded-md bg-muted px-2 py-1 text-xs text-muted-foreground" title={`พักชั่วคราว — กลับมาลง ${back} (ยกเลิกได้ที่เมนู ⋯)`}>
        ⏸ พัก
      </span>
    )
  }

  const key = statusKey(story, rowDay)
  const current = dayStatus(story, rowDay, statuses)
  const meta = STATUS_META[current]
  const disabled = readOnly || key === null

  async function change(next: Status) {
    if (key === null || next === current) return
    const prev = current
    if (await setStatus(story.id, key, next)) {
      undo.offer(`"${displayName(story) || story.code}" → ${STATUS_META[next].label}`, () => setStatus(story.id, key, prev))
    }
  }

  return (
    <span className="inline-flex shrink-0 overflow-hidden rounded-md" style={{ background: meta.bg, color: meta.fg }}>
      <button
        type="button"
        className="px-2 py-1 text-xs font-medium hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-60"
        title="คลิกเพื่อสลับ ทำแล้ว / ยังไม่ทำ"
        disabled={disabled}
        onClick={() => void change(current === 'done' ? 'pending' : 'done')}
      >
        {current === 'done' ? '✓ ' : ''}{meta.label}
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger
          className="border-l border-black/10 px-1.5 text-xs hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-60"
          aria-label="เลือกสถานะอื่น"
          title="เลือกสถานะอื่น (งด / เลื่อน)"
          disabled={disabled}
        >
          ▾
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto">
          {STATUS_ORDER.map((s) => (
            <DropdownMenuItem key={s} onClick={() => void change(s)}>
              {s === current ? '● ' : '　'}{STATUS_META[s].label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </span>
  )
}
