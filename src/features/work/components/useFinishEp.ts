import { useCallback } from 'react'
import { toast } from 'sonner'
import { finishBacklog, setLastEp, unfinishBacklog } from '@/features/work/api'
import type { BacklogEp, Story } from '@/features/work/types'
import { useUndo } from '@/features/work/undo'
import { epLabel } from '@/lib/work/episodes'
import { displayName } from '@/lib/work/stories'

export const storyLabel = (s: Pick<Story, 'code' | 'name' | 'origName'>) => displayName(s) || s.code

/** Ref §5: a dropped story whose backlog just reached 0 is ready to be moved to drop/finished. */
export function notifyDroppedCleared(story: Pick<Story, 'code' | 'name' | 'origName' | 'dropped'>) {
  if (story.dropped) toast.success(`เคลียร์ตอนค้างหมดแล้ว — ย้าย "${storyLabel(story)}" เข้าดรอป/จบให้เรียบร้อย`)
}

/** Finish one backlog episode with undo (also restores the previous last episode). */
export function useFinishEp() {
  const undo = useUndo()
  return useCallback(
    async (story: Story, ep: BacklogEp): Promise<boolean> => {
      const prevLastEp = story.lastEp // the server may bump lastEp on finish
      if (!(await finishBacklog(ep.id))) return false
      undo.offer(`ทำ${epLabel(ep.ep)} "${storyLabel(story)}" แล้ว`, async () => {
        if (!(await unfinishBacklog(ep.id))) return false
        return setLastEp(story.id, prevLastEp)
      })
      if (story.backlog.length === 1) notifyDroppedCleared(story)
      return true
    },
    [undo],
  )
}
