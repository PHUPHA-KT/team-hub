import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { teamsQueryOptions, type Team } from '@/features/admin/teams/api'
import { computeSplit, formatEps, parseSplitMode, rotateOrder, splitConf, splitOrderFrom, splitText, validRange, type SplitMode } from '@/lib/newstory/split'
import { saveSplit } from './api'
import type { NewStory } from './types'

export interface SplitDialogProps {
  card: NewStory
  /** Name of anyone, including people who have left the team ('' when unknown). */
  nameOf: (personId: string) => string
  onClose: () => void
}

interface Draft {
  team: Team
  last: string
  from: string
  to: string
  order: string[]
  mode: SplitMode
}

const modeKey = (teamId: string) => `teamhub.split.mode.${teamId}`
const HINT: Record<SplitMode, string> = {
  zigzag: 'แจกทีละตอนวนกันไป เช่น A: 1,3,5 · B: 2,4,6',
  block: 'แบ่งเป็นช่วงต่อกัน เช่น A: 1–3 · B: 4–6',
}

function lastMode(teamId: string): SplitMode {
  try {
    return parseSplitMode(localStorage.getItem(modeKey(teamId)))
  } catch {
    return 'zigzag'
  }
}

const BAD_RANGE = 'ใส่ตอนแรกและถึงตอนให้ถูก (ถึงตอน ≥ ตอนแรก)'

/** Ref §4: split a new story's episode range across the team in rotation. */
export function SplitDialog({ card, nameOf, onClose }: SplitDialogProps) {
  const qc = useQueryClient()
  const closeRef = useRef(onClose)
  useEffect(() => {
    closeRef.current = onClose
  })
  // Only the card the dialog opened on matters; a background refetch must not reset the draft.
  const cardRef = useRef(card)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [drag, setDrag] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      let teams: Team[]
      try {
        // Fresh read, so a colleague's recent split moves the pointer (Ref §4.2).
        teams = await qc.fetchQuery({ ...teamsQueryOptions, staleTime: 0 })
      } catch {
        if (!cancelled) {
          toast.error('โหลดข้อมูลทีมไม่สำเร็จ')
          closeRef.current()
        }
        return
      }
      if (cancelled) return
      const { teamId, split } = cardRef.current
      const team = teams.find((t) => t.id === teamId)
      if (!team) {
        toast.error('โหลดข้อมูลทีมไม่สำเร็จ')
        closeRef.current()
        return
      }
      const conf = splitConf(team)
      if (split) {
        // Saved order as is: people who left stay in it (Ref §4.2, §4.7).
        setDraft({ team, last: conf.last, from: String(split.from), to: String(split.to), order: [...split.order], mode: split.mode })
      } else if (conf.rotate.length === 0 && !conf.last) {
        toast.error(`${team.name} ยังไม่มีสมาชิก — เพิ่มที่ ⚙️ จัดการทีม`)
        closeRef.current()
      } else {
        setDraft({ team, last: conf.last, from: '1', to: '', order: splitOrderFrom(team.splitNext, conf.rotate, conf.last), mode: lastMode(team.id) })
      }
    })()
    return () => {
      cancelled = true
    }
  }, [qc, card.id])

  if (!draft) return null
  const { team, last, order, mode } = draft
  const current = new Map(team.members.map((m) => [m.personId, m.name]))
  const label = (id: string) => current.get(id) ?? `${nameOf(id) || 'อดีตสมาชิก'} (ออกจากทีม)`

  const from = Number.parseInt(draft.from, 10)
  const to = Number.parseInt(draft.to, 10)
  const ok = validRange(from, to)
  const eps = ok ? computeSplit(from, to, order, mode) : null
  const patch = (p: Partial<Draft>) => setDraft({ ...draft, ...p })

  function move(i: number, j: number) {
    if (j < 0 || j >= order.length || i === j) return
    const next = [...order]
    next.splice(j, 0, next.splice(i, 1)[0]!)
    patch({ order: next })
  }

  async function save() {
    if (!ok) return void toast.error(BAD_RANGE)
    setSaving(true)
    try {
      if (await saveSplit(card.id, from, to, order, mode)) {
        try {
          localStorage.setItem(modeKey(team.id), mode)
        } catch {
          /* private mode: the choice just isn't remembered */
        }
        toast.success('บันทึกการแบ่งตอนแล้ว')
        onClose()
      }
    } finally {
      setSaving(false)
    }
  }

  async function copy() {
    if (!ok) return void toast.error('ใส่ช่วงตอนให้ครบก่อน')
    try {
      await navigator.clipboard.writeText(splitText(card.code, from, to, order, label, mode))
    } catch {
      return void toast.error('คัดลอกไม่ได้ (เบราว์เซอร์ไม่อนุญาต)')
    }
    toast.success('คัดลอกแล้ว — วางในแชทได้เลย')
  }

  return (
    <Dialog
      open
      modal={false}
      onOpenChange={(o, details) => {
        // Toasts live outside this popup; pressing them is not a dismissal.
        if (!o && details.reason !== 'outside-press' && details.reason !== 'focus-out') onClose()
      }}
    >
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle>{`✂ แบ่งตอน — ${card.code}`}</DialogTitle>
        </DialogHeader>

        <div className="flex gap-3">
          <div className="grid flex-1 gap-1.5">
            <label htmlFor="split-from" className="text-sm font-medium">ตอนแรก</label>
            <Input id="split-from" type="number" min={0} value={draft.from} autoFocus={!!card.split} onChange={(e) => patch({ from: e.target.value })} />
          </div>
          <div className="grid flex-1 gap-1.5">
            <label htmlFor="split-to" className="text-sm font-medium">ถึงตอน</label>
            <Input id="split-to" type="number" min={0} value={draft.to} placeholder="เช่น 21" autoFocus={!card.split} onChange={(e) => patch({ to: e.target.value })} />
          </div>
        </div>

        <div className="grid gap-1">
          <div role="group" aria-label="รูปแบบแบ่งตอน" className="inline-flex w-fit overflow-hidden rounded-md border border-border text-sm">
            {([['zigzag', 'สลับฟันปลา'], ['block', 'เรียง']] as const).map(([m, text]) => (
              <button
                key={m}
                type="button"
                aria-pressed={mode === m}
                className={`px-3 py-1 ${mode === m ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'}`}
                onClick={() => patch({ mode: m })}
              >
                {text}
              </button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">{HINT[mode]}</p>
        </div>

        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">คนแรกได้เยอะสุด · ลาก ⠿ หรือกด ▲▼ เพื่อสลับ</p>
          <Button type="button" size="sm" variant="outline" title="ให้คนถัดไปเป็นคนได้เยอะ" onClick={() => patch({ order: rotateOrder(order, last) })}>
            ↻ สลับ
          </Button>
        </div>

        <table className="w-full text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr>
              <th className="w-6" aria-label="ลาก" />
              <th className="w-6 text-left font-normal">#</th>
              <th className="text-left font-normal">รายชื่อ</th>
              <th className="text-left font-normal">เลขตอนที่ได้</th>
              <th className="text-left font-normal">จำนวน</th>
              <th className="w-16" aria-label="ย้าย" />
            </tr>
          </thead>
          <tbody>
            {order.map((id, i) => {
              const list = eps?.[id]
              return (
                <tr
                  key={id}
                  draggable
                  className="border-t border-border"
                  onDragStart={(e) => {
                    setDrag(i)
                    e.dataTransfer.effectAllowed = 'move'
                    // Firefox cancels a drag that carries no data.
                    e.dataTransfer.setData('text/plain', String(i))
                  }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault()
                    if (drag !== null) move(drag, i)
                    setDrag(null)
                  }}
                  onDragEnd={() => setDrag(null)}
                >
                  <td className="cursor-grab select-none text-muted-foreground" title="ลากเพื่อสลับลำดับ">⠿</td>
                  <td>{i + 1}</td>
                  <td data-testid="split-name">{label(id)}</td>
                  <td>{list ? (list.length ? `ตอนที่ ${formatEps(list, mode)}` : '—') : <span className="text-muted-foreground">ใส่ช่วงตอน</span>}</td>
                  <td>{list ? `${list.length} ตอน` : ''}</td>
                  <td className="whitespace-nowrap text-right">
                    <button type="button" aria-label="ขึ้น" title="ขึ้น" disabled={i === 0} className="px-1 disabled:opacity-30" onClick={() => move(i, i - 1)}>▲</button>
                    <button type="button" aria-label="ลง" title="ลง" disabled={i === order.length - 1} className="px-1 disabled:opacity-30" onClick={() => move(i, i + 1)}>▼</button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>ยกเลิก</Button>
          <Button type="button" variant="outline" onClick={() => void copy()}>📋 คัดลอก</Button>
          <Button type="button" disabled={saving} onClick={() => void save()}>บันทึก</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
