import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import type { Story } from '@/features/work/types'
import { displayName } from '@/lib/work/stories'
import { isPaused } from '@/lib/work/time'

export interface StoryMenuProps {
  story: Story
  onEdit: () => void
  onDrop: () => void
  onUndrop: () => void
  onPause: () => void
  onUnpause: () => void
  onHistory: () => void
  onDelete: () => void
  onClose: () => void
}

/** The ⋯ menu (Ref §2). Every item closes the menu and then hands over to its action. */
export function StoryMenu({ story, onEdit, onDrop, onUndrop, onPause, onUnpause, onHistory, onDelete, onClose }: StoryMenuProps) {
  const item = (label: string, run: () => void, danger = false) => (
    <Button key={label} type="button" variant="ghost" className={`justify-start ${danger ? 'text-destructive' : ''}`} onClick={() => { onClose(); run() }}>
      {label}
    </Button>
  )
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{displayName(story) || story.code}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-1">
          {item('✎ แก้ไข', onEdit)}
          {story.dropped ? item('↩ ยกเลิกการรอดรอป', onUndrop) : item('⏏ ดรอปเรื่อง…', onDrop)}
          {isPaused(story.pauseUntil) ? item('▶ ยกเลิกพัก (กลับมาแล้ว)', onUnpause) : item('⏸ พักชั่วคราว…', onPause)}
          {item('🕘 ประวัติ', onHistory)}
          {item('🗑 ลบเรื่อง', onDelete, true)}
        </div>
      </DialogContent>
    </Dialog>
  )
}
