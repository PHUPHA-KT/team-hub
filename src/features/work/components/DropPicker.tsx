import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import type { DropReason, Story } from '@/features/work/types'
import { DROP_META, DROP_ORDER_CHANGE, DROP_ORDER_DROP } from '@/lib/work/colors'
import { displayName } from '@/lib/work/stories'

const HINTS: Record<DropReason, string> = {
  ended: 'ซีซั่นนี้จบ รอซีซั่นหน้า',
  finished: 'เรื่องจบสมบูรณ์ ไม่มีต่อแล้ว',
  lc: 'ถูกซื้อลิขสิทธิ์',
  hiatus: 'พักไว้ ยังไม่รู้ว่าจะกลับมาเมื่อไหร่',
}

export interface DropPickerProps {
  story: Story
  /** drop = new drop; change = pick another reason for an already-dropped story. */
  mode: 'drop' | 'change'
  onPick: (reason: DropReason) => void
  onClose: () => void
}

/** Ref §8. */
export function DropPicker({ story, mode, onPick, onClose }: DropPickerProps) {
  const label = displayName(story) || story.code
  const change = mode === 'change' && !!story.dropped
  const order = change ? DROP_ORDER_CHANGE : DROP_ORDER_DROP
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{change ? 'เปลี่ยนเหตุผลดรอป' : 'ดรอปเรื่อง'}</DialogTitle>
        </DialogHeader>
        <p className="whitespace-pre-line text-sm">
          {change && story.dropped
            ? `"${label}" ตอนนี้: ${DROP_META[story.dropped].label}`
            : `"${label}"${story.backlog.length > 0 ? `\nยังมีตอนค้าง ${story.backlog.length} ตอน — จะอยู่ในงานปกติจนเคลียร์หมด แล้วย้ายเข้าดรอปเอง` : ''}`}
        </p>
        <div className="grid gap-2">
          {order.map((r) => (
            <Button key={r} type="button" variant="outline" className="h-auto justify-start py-2 text-left" onClick={() => onPick(r)}>
              <span className="grid">
                <span>{DROP_META[r].label}{change && story.dropped === r ? ' (ปัจจุบัน)' : ''}</span>
                <span className="text-xs font-normal text-muted-foreground">{HINTS[r]}</span>
              </span>
            </Button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  )
}
