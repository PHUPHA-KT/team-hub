import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import type { Story } from '@/features/work/types'
import { displayName } from '@/lib/work/stories'
import { addDaysYmd, workDay } from '@/lib/work/time'

export interface PauseDialogProps {
  story: Story
  onSave: (until: string) => void
  onClose: () => void
}

/** Ref §8. All dates are on the effective (Bangkok work-day) calendar. */
export function PauseDialog({ story, onSave, onClose }: PauseDialogProps) {
  const today = workDay().ymd
  const tomorrow = addDaysYmd(today, 1)
  const [until, setUntil] = useState(story.pauseUntil && story.pauseUntil > today ? story.pauseUntil : addDaysYmd(today, 7))

  function save() {
    if (!until || until <= today) return void toast.error('เลือกวันที่กลับมาลง (หลังวันนี้)')
    onSave(until)
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); save() }}>
          <DialogHeader>
            <DialogTitle>{`⏸ พักชั่วคราว — ${displayName(story) || story.code}`}</DialogTitle>
          </DialogHeader>
          <label htmlFor="pause-until" className="text-sm font-medium">กลับมาลงวันที่</label>
          <Input id="pause-until" type="date" min={tomorrow} value={until} onChange={(e) => setUntil(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            {[1, 2, 3, 4].map((w) => (
              <Button key={w} type="button" variant="outline" size="sm" onClick={() => setUntil(addDaysYmd(today, w * 7))}>{`+${w} สัปดาห์`}</Button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">ระหว่างพักไม่ต้องกดสถานะ · ตอนค้างที่มีอยู่ยังเตือนตามปกติ · ถึงวันกลับเป็นปกติเอง</p>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>ยกเลิก</Button>
            <Button type="submit">พัก</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
