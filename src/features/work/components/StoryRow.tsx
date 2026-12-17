import type { ReactNode } from 'react'
import type { Me } from '@/features/auth/useMe'
import type { DayName, StatusMap, Story } from '@/features/work/types'
import { DAY_PILL, DROP_META, STATUS_META } from '@/lib/work/colors'
import { displayName, isEffectivelyDropped, itemDays, monthDatesLabel } from '@/lib/work/stories'
import { currentOccurrence, isPaused, nextOccurrence, thaiDateLabel } from '@/lib/work/time'
import { cn } from 'cn'
import { Button } from '@/components/ui/button'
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
  /** Effectively-dropped variant (dropped mode): ↩ เอากลับ / ✎ / ✕ instead of the open buttons, status and ⋯. */
  droppedMode?: boolean
  onUndrop?: (story: Story) => void
  onEdit?: (story: Story) => void
  onDelete?: (story: Story) => void
  /** Clicking the drop badge (lead/admin) opens the change-reason picker. */
  onChangeDrop?: (story: Story) => void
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

function DropBadge({ story, onClick }: { story: Story; onClick?: () => void }) {
  if (!story.dropped) return null
  const effective = isEffectivelyDropped(story)
  const meta = effective ? DROP_META[story.dropped] : STATUS_META.skipped
  const text = effective ? DROP_META[story.dropped].label : `⏳ รอดรอป (${DROP_META[story.dropped].label}) · เคลียร์ตอนค้างก่อน`
  const style = { background: meta.bg, color: meta.fg }
  if (!onClick) return <span className="rounded px-1.5 py-0.5 text-xs" style={style}>{text}</span>
  return (
    <button type="button" className="rounded px-1.5 py-0.5 text-xs" style={style} title="เปลี่ยนเหตุผลดรอป" onClick={onClick}>
      {text} ▾
    </button>
  )
}

export function StoryRow({ story, rowDay, statuses, me, canLead, onOpenBacklog, onOpenMenu, droppedMode, onUndrop, onEdit, onDelete, onChangeDrop, nameOf = () => '', extra }: StoryRowProps) {
  const days = itemDays(story)
  const paused = isPaused(story.pauseUntil)
  const readOnly = me.isBackup || !(me.isAdmin || me.teams.some((t) => t.teamId === story.teamId))
  const name = displayName(story)

  return (
    <div
      data-testid={`row-${story.id}-${rowDay}`}
      className={cn('flex flex-wrap items-center gap-2 border-b border-border bg-card px-2 py-2 last:border-b-0 sm:flex-nowrap sm:px-3', paused && 'opacity-60')}
    >
      <CopyButtons story={story} rowDay={rowDay} />
      {/* Phones: the title keeps a readable width and the buttons wrap onto the next line. */}
      <div className="min-w-48 flex-1 sm:min-w-0">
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
          {story.dropped && <DropBadge story={story} onClick={canLead && onChangeDrop ? () => onChangeDrop(story) : undefined} />}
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
      {droppedMode ? (
        canLead && (
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => onUndrop?.(story)}>↩ เอากลับ</Button>
            <button type="button" className="inline-flex size-7 shrink-0 items-center justify-center rounded-md hover:bg-muted" aria-label="แก้ไข" title="แก้ไข" onClick={() => onEdit?.(story)}>✎</button>
            <button type="button" className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-destructive hover:bg-muted" aria-label="ลบเรื่อง" title="ลบเรื่อง" onClick={() => onDelete?.(story)}>✕</button>
          </>
        )
      ) : (
        <>
          <OpenButtons story={story} readOnly={readOnly} onOpenBacklog={onOpenBacklog ? () => onOpenBacklog(story) : undefined} />
          <StatusControl story={story} rowDay={rowDay} statuses={statuses} readOnly={readOnly} />
        </>
      )}
      {canLead && !droppedMode && (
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
