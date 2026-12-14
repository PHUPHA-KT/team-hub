import { useState } from 'react'
import { Button } from '@/components/ui/button'
import type { StatusMap, Story } from '@/features/work/types'
import { dayStatus, isEffectivelyDropped, itemDays } from '@/lib/work/stories'

export interface StatsBarProps {
  stories: readonly Story[]
  statuses: StatusMap
  onShowPending: () => void
  now?: Date
}

export function StatsBar({ stories, statuses, onShowPending, now }: StatsBarProps) {
  const [dismissed, setDismissed] = useState(false)
  const active = stories.filter((s) => !isEffectivelyDropped(s))
  const doneThisWeek = active.reduce((n, s) => n + itemDays(s).filter((d) => dayStatus(s, d, statuses, now) === 'done').length, 0)
  const backlogStories = stories.filter((s) => s.backlog.length > 0)
  const eps = backlogStories.reduce((n, s) => n + s.backlog.length, 0)
  const chip = 'rounded-full border border-border bg-card px-3 py-1 text-xs'

  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-2">
        <span className={chip}><b>{active.length}</b> เรื่องประจำ</span>
        <span className={chip}><b>{doneThisWeek}</b> ทำแล้วสัปดาห์นี้</span>
        {eps > 0 && (
          <span className="rounded-full border border-destructive/40 bg-destructive/10 px-3 py-1 text-xs text-destructive">
            <b>{eps}</b> ตอนค้าง ({backlogStories.length} เรื่อง)
          </span>
        )}
      </div>
      {eps > 0 && !dismissed && (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <span className="flex-1">มีงานค้างอยู่ {eps} ตอน จาก {backlogStories.length} เรื่อง — อย่าลืมเคลียร์นะ</span>
          <Button type="button" size="sm" variant="outline" onClick={onShowPending}>ดูงานค้าง</Button>
          <button type="button" aria-label="ปิดการแจ้งเตือน" title="ปิดการแจ้งเตือน" className="px-1" onClick={() => setDismissed(true)}>✕</button>
        </div>
      )}
    </div>
  )
}
