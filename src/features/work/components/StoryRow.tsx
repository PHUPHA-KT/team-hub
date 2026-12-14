import type { ReactNode } from 'react'
import type { Me } from '@/features/auth/useMe'
import type { DayName, StatusMap, Story } from '@/features/work/types'
import { DAY_PILL, DROP_META, STATUS_META } from '@/lib/work/colors'
import { displayName, isEffectivelyDropped, itemDays, monthDatesLabel } from '@/lib/work/stories'
import { currentOccurrence, isPaused, nextOccurrence, thaiDateLabel } from '@/lib/work/time'
import { cn } from 'cn'
import { BacklogChips } from './BacklogChips'
import { CopyButtons } from './CopyButtons'
import { LastEpBadge } from './LastEpBadge'
import { OpenButtons } from './OpenButtons'
import { SourceBadge } from './SourceBadge'
import { StatusControl } from './StatusControl'

export interface StoryRowProps {
  story: Story
  rowDay: DayName
  statuses: StatusMap
  me: Me
  /** Admin or lead of the story's team: sees the ⋯ menu. */
  canLead: boolean
  onOpenBacklog?: (story: Story) => void
  onOpenMenu?: (story: Story, rowDay: DayName) => void
  /** Resolves a person id to a display name (for foreign backlog owners). */
  nameOf?: (personId: string | null) => string
  /** Free slot under the backlog chips. */
  extra?: ReactNode
}

const dayOfMonth = (ymd: string | null) => (ymd ? String(Number(ymd.slice(8, 10))) : '-')

function dayPill(story: Story, rowDay: DayName) {
  const c = DAY_PILL[rowDay]
  const byDate = rowDay === 'ตามวันที่'
  return (
    <span
      className="shrink-0 rounded-full px-2 py-0.5 text-xs font-medium"
      style={{ background: c.bg, color: c.fg }}
      title={byDate ? `รอบนี้ วันที่ ${dayOfMonth(currentOccurrence(story.monthDates))} · รอบถัดไป วันที่ ${dayOfMonth(nextOccurrence(story.monthDates))}` : undefined}
    >
      {byDate ? monthDatesLabel(story) : rowDay}
    </span>
  )
}

export function StoryRow({ story, rowDay, statuses, me, canLead, onOpenBacklog, onOpenMenu, nameOf = () => '', extra }: StoryRowProps) {
  const days = itemDays(story)
  const paused = isPaused(story.pauseUntil)
  const readOnly = me.isBackup
  const name = displayName(story)

  return (
    <div
      data-testid={`row-${story.id}-${rowDay}`}
      className={cn('flex items-center gap-2 border-b border-border bg-card px-3 py-2 last:border-b-0', paused && 'opacity-60')}
    >
      <CopyButtons story={story} rowDay={rowDay} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5 text-sm">
          <SourceBadge link={story.link} />
          <span className="font-medium">
            {story.code && <span className="text-muted-foreground">{story.code} · </span>}
            {name || '(ไม่มีชื่อ)'}
          </span>
          <LastEpBadge story={story} readOnly={readOnly} />
          {days.length > 1 && (
            <span className="rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground" title={days.join(' · ')}>
              {days.length} วัน/สัปดาห์
            </span>
          )}
          {story.dropped &&
            (isEffectivelyDropped(story) ? (
              <span className="rounded px-1.5 py-0.5 text-xs" style={{ background: DROP_META[story.dropped].bg, color: DROP_META[story.dropped].fg }}>
                {DROP_META[story.dropped].label}
              </span>
            ) : (
              <span className="rounded px-1.5 py-0.5 text-xs" style={{ background: STATUS_META.skipped.bg, color: STATUS_META.skipped.fg }}>
                ⏳ รอดรอป ({DROP_META[story.dropped].label}) · เคลียร์ตอนค้างก่อน
              </span>
            ))}
          {paused && story.pauseUntil && (
            <span className="rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground" title={`พักชั่วคราว — กลับมาลง ${thaiDateLabel(story.pauseUntil)}`}>
              ⏸ พัก · กลับ {thaiDateLabel(story.pauseUntil)}
            </span>
          )}
        </div>
        {story.name && story.origName && <div className="truncate text-xs text-muted-foreground">{story.origName}</div>}
        <BacklogChips story={story} nameOf={nameOf} readOnly={readOnly} />
        {extra}
      </div>
      {dayPill(story, rowDay)}
      <OpenButtons story={story} readOnly={readOnly} onOpenBacklog={onOpenBacklog ? () => onOpenBacklog(story) : undefined} />
      <StatusControl story={story} rowDay={rowDay} statuses={statuses} readOnly={readOnly} />
      {canLead && (
        <button
          type="button"
          className="inline-flex size-7 shrink-0 items-center justify-center rounded-md hover:bg-muted"
          aria-label="แก้ไข / ดรอป / ลบ"
          title="แก้ไข / ดรอป / ลบ"
          onClick={() => onOpenMenu?.(story, rowDay)}
        >
          ⋯
        </button>
      )}
    </div>
  )
}
