import { useState } from 'react'
import type { Team } from '@/features/admin/teams/api'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { historyStatus } from '@/lib/newstory/progress'
import { computeSplit, formatEps } from '@/lib/newstory/split'
import { fmtShortDate } from '@/lib/work/time'
import type { NewStory } from './types'

const date = (iso: string | null) => (iso ? fmtShortDate(iso) : '—')

export interface HistoryDialogProps {
  /** Every card in scope, deleted ones included. */
  cards: NewStory[]
  teams: Team[]
  nameOf: (personId: string) => string
  onClose: () => void
}

function Badge({ card }: { card: NewStory }) {
  const s = historyStatus(card)
  if (s === 'done') return <span className="text-primary">✓ {date(card.doneAt)}</span>
  if (s === 'removed') return <span className="text-destructive">ลบ {date(card.deletedAt)}</span>
  return <span className="text-muted-foreground">กำลังทำ</span>
}

export function HistoryDialog({ cards, teams, nameOf, onClose }: HistoryDialogProps) {
  const [q, setQ] = useState('')
  const needle = q.trim().toLowerCase()
  const rows = cards
    .filter((c) => !needle || c.code.toLowerCase().includes(needle))
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0))

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>📜 ประวัติเรื่องเปิดใหม่</DialogTitle>
        </DialogHeader>
        <Input value={q} placeholder="ค้นหารหัส..." aria-label="ค้นหารหัส" onChange={(e) => setQ(e.target.value)} />
        {rows.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">ยังไม่มีประวัติ</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="py-1 pr-2">เรื่อง</th>
                <th className="py-1 pr-2">มาเมื่อ</th>
                <th className="py-1 pr-2">ใครได้ตอนไหน · เสร็จวันไหน</th>
                <th className="py-1">เสร็จครบ</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => {
                const people = c.split ? c.split.order : (teams.find((t) => t.id === c.teamId)?.members.map((m) => m.personId) ?? [])
                const eps = c.split ? computeSplit(c.split.from, c.split.to, c.split.order, c.split.mode) : null
                return (
                  <tr key={c.id} className="border-t border-border align-top">
                    <td className="py-1.5 pr-2">
                      <div className="font-semibold">{c.code}</div>
                      {c.split && <div className="text-xs text-muted-foreground">แบ่งตอน {c.split.from}–{c.split.to}</div>}
                      {c.promotedCode && <div className="text-xs text-muted-foreground">→ งานประจำ {c.promotedCode}</div>}
                    </td>
                    <td className="py-1.5 pr-2">{date(c.createdAt)}</td>
                    <td className="py-1.5 pr-2">
                      {people.map((id) => (
                        <div key={id}>
                          <b>{nameOf(id) || 'อดีตสมาชิก'}</b>
                          {eps && <span className="text-muted-foreground"> {eps[id]!.length ? `ตอน ${formatEps(eps[id]!, c.split!.mode)}` : '—'}</span>}{' '}
                          {c.ticks[id] ? <span className="text-primary">✓ {date(c.ticks[id]!)}</span> : <span className="text-muted-foreground">ยังไม่เสร็จ</span>}
                        </div>
                      ))}
                    </td>
                    <td className="py-1.5"><Badge card={c} /></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>ปิด</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
