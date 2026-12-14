import { Button } from '@/components/ui/button'
import type { ScheduleEntry } from '@/features/newstory/types'
import type { ScheduleStatus } from '@/lib/newstory/schedule'

export interface ScheduleActionsProps {
  entry: ScheduleEntry
  canWrite: boolean
  onMark: (e: ScheduleEntry, status: ScheduleStatus) => void
  onSend: (e: ScheduleEntry) => void
  onEdit: (e: ScheduleEntry) => void
  onDelete: (e: ScheduleEntry) => void
}

/** Ref §7.3, except that send-to-new is offered for every entry not yet sent (brief override). Read-only viewers see only the sent badge. */
export function ScheduleActions({ entry: e, canWrite, onMark, onSend, onEdit, onDelete }: ScheduleActionsProps) {
  const sent = e.sentToNew ? (
    <span title="ส่งเข้าเรื่องเปิดใหม่แล้ว" className="text-xs text-muted-foreground">✓ อยู่ในเรื่องเปิดใหม่</span>
  ) : null
  if (!canWrite) return sent
  const awaitingFirst = e.status !== 'opened' && e.status !== 'firstout' && e.firstDate !== null
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {sent ?? (
        <Button type="button" size="sm" variant="outline" title="สร้างเรื่องเปิดใหม่จากกำหนดการนี้" onClick={() => onSend(e)}>→ เรื่องเปิดใหม่</Button>
      )}
      {awaitingFirst && (
        <Button type="button" size="sm" title="ตอนแรกออกแล้ว — เริ่มทำได้" onClick={() => onMark(e, 'firstout')}>✓ ตอนแรกออก</Button>
      )}
      {!awaitingFirst && e.status !== 'opened' && (
        <Button type="button" size="sm" title="ตอนที่เหลือออกแล้ว / เปิดครบ" onClick={() => onMark(e, 'opened')}>✓ เปิดแล้ว</Button>
      )}
      <Button type="button" size="sm" variant="ghost" aria-label="แก้ไข" title="แก้ไข" onClick={() => onEdit(e)}>✎</Button>
      <Button type="button" size="sm" variant="ghost" aria-label="ลบ" title="ลบ" onClick={() => onDelete(e)}>✕</Button>
    </div>
  )
}
