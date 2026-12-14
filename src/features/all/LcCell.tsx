import { toast } from 'sonner'
import type { Story } from '@/features/work/types'
import { lcCheck, lcUndo } from '@/features/work/api'
import { useConfirm } from '@/features/work/components/ConfirmDialog'
import { useUndo } from '@/features/work/undo'
import { displayName } from '@/lib/work/stories'
import { lcDaysAgo, LC_RECHECK_DAYS } from '@/lib/work/time'
import { googleUrl } from './allLogic'

const btn = 'inline-flex h-7 items-center whitespace-nowrap rounded-md border border-border bg-card px-2 text-xs hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40'

export function LcCell({ story, byName, disabled, now }: { story: Story; byName: string | null; disabled: boolean; now: Date }) {
  const confirm = useConfirm()
  const undo = useUndo()
  const days = lcDaysAgo(story.lcCheckedAt, now)
  const due = days !== null && days >= LC_RECHECK_DAYS
  const label = displayName(story) || story.code
  const hasOrig = !!story.origName.trim()

  const badge =
    days === null
      ? 'ยังไม่เคยเช็ค'
      : `เช็ค ${days === 0 ? 'วันนี้' : `${days} วันก่อน`}${byName ? ` · ${byName}` : ''}${due ? ' · ถึงรอบ' : ''}`

  async function none() {
    const prev = await lcCheck(story.id, false)
    if (prev) undo.offer(`เช็ค LC "${label}"`, () => lcUndo(story.id, prev))
  }

  async function found() {
    const n = story.backlog.length
    const ok = await confirm({
      title: 'ดรอป (LC)',
      message: `"${label}" มี LC แล้ว — ดรอปเรื่องนี้ด้วยเหตุผล "LC (ถูกลิขสิทธิ์)"?${n > 0 ? `\n(ยังค้าง ${n} ตอน จะอยู่ในงานปกติจนเคลียร์หมด)` : ''}`,
    })
    if (!ok) return
    const prev = await lcCheck(story.id, true)
    if (!prev) return
    toast.success('ดรอปแล้ว: LC (ถูกลิขสิทธิ์)')
    undo.offer(`ดรอป (LC) "${label}"`, () => lcUndo(story.id, prev))
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className={`rounded px-1.5 py-0.5 text-xs ${due || days === null ? 'bg-primary/15 text-primary' : 'bg-muted text-muted-foreground'}`}>{badge}</span>
      <a
        className={btn}
        href={googleUrl(story)}
        target="_blank"
        rel="noopener noreferrer"
        title={hasOrig ? `ค้น Google: ${story.origName.trim()}` : 'ยังไม่มีชื่อต้นฉบับ — ค้นด้วยชื่อแปลแทน (แม่นน้อยกว่า)'}
      >
        {hasOrig ? '🔍 Google' : '🔍 Google (ชื่อแปล)'}
      </a>
      <button type="button" className={btn} disabled={disabled} onClick={() => void none()}>✓ ยังไม่มี LC</button>
      <button type="button" className={btn} disabled={disabled} onClick={() => void found()}>⚠ มี LC</button>
    </div>
  )
}
