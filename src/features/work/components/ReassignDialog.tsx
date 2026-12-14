import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

export interface ReassignDialogProps {
  storyLabel: string
  oldName: string
  newName: string
  /** Already formatted, e.g. `ตอน 12, ตอน 13`. */
  epsLabel: string
  count: number
  /** keepOld = true: the old owner keeps clearing the pending episodes. */
  onChoose: (keepOld: boolean) => void
  onCancel: () => void
}

/** Ref §5: who clears the pending episodes when the owner changes. Dismissing cancels the whole save. */
export function ReassignDialog({ storyLabel, oldName, newName, epsLabel, count, onChoose, onCancel }: ReassignDialogProps) {
  return (
    <Dialog open onOpenChange={(o) => !o && onCancel()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>ตอนค้างให้ใครทำ</DialogTitle>
        </DialogHeader>
        <p className="whitespace-pre-line text-sm">
          {`"${storyLabel}" ยังค้าง ${count} ตอน (${epsLabel})\nย้ายเรื่องไปให้ ${newName} แล้ว ตอนค้างพวกนี้ให้ใครเคลียร์?`}
        </p>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onCancel}>ยกเลิก</Button>
          <Button type="button" variant="outline" onClick={() => onChoose(false)}>{`${newName} รับไปด้วย`}</Button>
          <Button type="button" onClick={() => onChoose(true)}>{`${oldName} ทำต่อ (คนเดิม)`}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
