import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { addBacklog, clearBacklog, removeBacklog } from '@/features/work/api'
import type { Story } from '@/features/work/types'
import { epLabel, parseEpisodeInput } from '@/lib/work/episodes'
import { backlogByOwner, hasForeignBacklog } from '@/lib/work/stories'
import { useConfirm } from './ConfirmDialog'
import { UNKNOWN } from './BacklogChips'
import { notifyDroppedCleared, storyLabel, useFinishEp } from './useFinishEp'

export interface BacklogDialogProps {
  story: Story
  nameOf: (personId: string | null) => string
  onClose: () => void
}

/** Ref §5: `ตอน 14, ตอน 15 ของ ยูตะ · ตอน 9 ของ เหนือ` for episodes owned by someone other than the current owner. */
function foreignLabel(story: Story, nameOf: BacklogDialogProps['nameOf']): string {
  return backlogByOwner(story)
    .filter((g) => g.ownerId !== story.personId)
    .map((g) => `${g.eps.map((e) => epLabel(e.ep)).join(', ')} ของ ${nameOf(g.ownerId) || UNKNOWN}`)
    .join(' · ')
}

const isNumEp = (ep: string) => epLabel(ep) !== ep.trim()

export function BacklogDialog({ story, nameOf, onClose }: BacklogDialogProps) {
  const confirm = useConfirm()
  const finish = useFinishEp()
  const [text, setText] = useState('')
  const [free, setFree] = useState(false)
  const foreign = hasForeignBacklog(story)
  const groups = backlogByOwner(story)

  async function add() {
    const eps = parseEpisodeInput(text)
    if (eps.length === 0) return void toast.error('ใส่เลขตอน หรือชื่อตอน เช่น 12, 9.5, พิเศษ')
    if ((await addBacklog(story.id, eps, free)) === null) return
    setText('')
    setFree(false) // one-off: leaving it ticked would silently skip the next paid episode
  }

  async function remove(id: string, ep: string) {
    if (await confirm({ message: `ลบ${isNumEp(ep) ? epLabel(ep) : ` "${ep}"`} ที่เพิ่มผิด? (ไม่นับว่าทำแล้ว)` })) await removeBacklog(id)
  }

  async function clearAll() {
    if (!(await confirm({ title: 'เคลียร์ทุกตอน', message: 'ทำครบทุกตอนแล้ว เอาตอนที่ค้างออกทั้งหมด?' }))) return
    if (await clearBacklog(story.id)) {
      toast.success('บันทึกแล้ว')
      notifyDroppedCleared(story)
    }
  }

  return (
    <Dialog
      open
      modal={false}
      onOpenChange={(o, details) => {
        // The undo bar and confirm popups live outside this popup; pressing them is not a dismissal.
        if (!o && details.reason !== 'outside-press' && details.reason !== 'focus-out') onClose()
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{`ตอนที่ค้าง — ${storyLabel(story)}${foreign ? ` · ${foreignLabel(story, nameOf)}` : ''}`}</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">กด ✕ บนตอนที่ทำเสร็จเพื่อเอาออก · พิมพ์เลขตอนเพิ่มได้หลายตอน (คั่นด้วยเว้นวรรคหรือจุลภาค)</p>

        {story.backlog.length === 0 ? (
          <p className="py-2 text-center text-sm text-muted-foreground">ไม่มีตอนค้าง 🎉</p>
        ) : (
          <div className="grid gap-2">
            {groups.map((g) => (
              <div key={g.ownerId ?? 'none'} className="flex flex-wrap items-center gap-1.5">
                {foreign && g.ownerId !== story.personId && <span className="text-xs text-muted-foreground">{nameOf(g.ownerId) || UNKNOWN}ต้องเคลียร์</span>}
                {g.eps.map((ep) => (
                  <span key={ep.id} className="inline-flex items-center gap-1 rounded border border-border bg-card px-2 py-1 text-sm">
                    {epLabel(ep.ep)}
                    <button type="button" title="ทำตอนนี้เสร็จแล้ว" aria-label={`ทำ${epLabel(ep.ep)} เสร็จแล้ว`} className="text-primary" onClick={() => void finish(story, ep)}>
                      ✓
                    </button>
                    <button type="button" className="text-xs text-muted-foreground hover:underline" onClick={() => void remove(ep.id, ep.ep)}>
                      ลบ (เพิ่มผิด)
                    </button>
                  </span>
                ))}
              </div>
            ))}
            <Button type="button" variant="outline" onClick={() => void clearAll()}>✓ ทำเสร็จหมดแล้ว — เคลียร์ทุกตอน</Button>
          </div>
        )}

        <form className="grid gap-1.5" onSubmit={(e) => { e.preventDefault(); void add() }}>
          <label htmlFor="backlog-add" className="text-sm font-medium">เพิ่มตอนที่ค้าง</label>
          <div className="flex gap-2">
            <Input id="backlog-add" value={text} placeholder="เช่น 12, 13, 9.5, พิเศษ" onChange={(e) => setText(e.target.value)} />
            <Button type="submit">เพิ่ม</Button>
          </div>
          <label className="flex w-fit items-center gap-2 py-1 text-sm">
            <input type="checkbox" checked={free} onChange={(e) => setFree(e.target.checked)} />
            ตอนพิเศษ (ไม่คิดเหรียญ)
          </label>
        </form>

        <DialogFooter>
          <Button type="button" onClick={onClose}>เสร็จ</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
