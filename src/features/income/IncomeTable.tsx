import { useRef } from 'react'
import { toast } from 'sonner'
import type { Income } from '@/features/money/types'
import { SourceBadge } from '@/features/work/components/SourceBadge'
import { money } from '@/lib/money/format'
import type { IncomeRow } from '@/lib/money/income'
import { displayName, isEffectivelyDropped } from '@/lib/work/stories'

const RED = '#c0392b'

interface Props {
  rows: IncomeRow[]
  orphans: Income[]
  teamName: (id: string) => string
  canEdit: (r: IncomeRow) => boolean
  orphanCode: (storyId: string) => string
  showTeam: boolean
  onSave: (storyId: string, amount: number | null) => void
}

export function IncomeTable({ rows, orphans, teamName, showTeam, canEdit, orphanCode, onSave }: Props) {
  const inputs = useRef<(HTMLInputElement | null)[]>([])

  function commit(r: IncomeRow, el: HTMLInputElement) {
    const raw = el.value.trim()
    const v = raw === '' ? null : parseFloat(raw)
    if (v !== null && Number.isNaN(v)) {
      toast.error('ใส่ตัวเลข')
      el.value = r.amount ? String(r.amount) : ''
      return
    }
    if ((v ?? 0) === r.amount) return
    onSave(r.story.id, v)
  }

  const sum = (f: (r: IncomeRow) => number) => rows.reduce((s, r) => s + f(r), 0)
  const orphanSum = orphans.reduce((s, o) => s + o.amount, 0)
  const income = sum((r) => r.amount) + orphanSum
  const cost = sum((r) => r.cost)
  const profit = income - cost
  const tone = (n: number) => (n < 0 ? { color: RED } : undefined)

  return (
    <div className="overflow-x-auto rounded-lg border bg-card">
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-muted-foreground">
          <tr>
            <th className="px-3 py-2 font-medium">เรื่อง</th>
            <th className="px-3 py-2 text-right font-medium">รายได้</th>
            <th className="px-3 py-2 text-right font-medium">ค่าเหรียญ</th>
            <th className="px-3 py-2 text-right font-medium">กำไร</th>
          </tr>
        </thead>
        <tbody>
          {rows.length + orphans.length === 0 && (
            <tr><td colSpan={4} className="px-3 py-6 text-center text-muted-foreground">ไม่มีเรื่อง</td></tr>
          )}
          {rows.map((r, i) => (
            <tr key={r.story.id} className="border-t" style={isEffectivelyDropped(r.story) ? { opacity: 0.55 } : undefined}>
              <td className="px-3 py-2">
                <SourceBadge link={r.story.link} /> <b>{r.story.code}</b> {displayName(r.story)}
                {showTeam && <small className="ml-1 text-muted-foreground">{teamName(r.teamId)}</small>}
              </td>
              <td className="px-3 py-2 text-right">
                {!canEdit(r) ? (
                  <span aria-label={`รายได้ ${r.story.code}`}>{r.amount ? money(r.amount) : '-'}</span>
                ) : (
                <input
                  type="number"
                  step="any"
                  inputMode="decimal"
                  placeholder="0"
                  aria-label={`รายได้ ${r.story.code}`}
                  className="h-8 w-28 rounded-lg border border-input bg-transparent px-2 text-right outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                  defaultValue={r.amount || ''}
                  key={`${r.story.id}:${r.amount}`}
                  ref={(el) => {
                    inputs.current[i] = el
                  }}
                  onBlur={(e) => commit(r, e.currentTarget)}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter') return
                    e.preventDefault()
                    const next = inputs.current[i + 1]
                    if (next) next.focus()
                    else e.currentTarget.blur()
                  }}
                />
                )}
              </td>
              <td className="px-3 py-2 text-right" title={r.cost ? `${r.coins} เหรียญ` : undefined}>{r.cost ? money(r.cost) : '-'}</td>
              <td className="px-3 py-2 text-right" style={tone(r.profit)}>{r.amount || r.cost ? money(r.profit) : '-'}</td>
            </tr>
          ))}
          {orphans.map((o) => (
            <tr key={o.id} className="border-t">
              <td className="px-3 py-2"><b>{orphanCode(o.storyId)}</b> <small className="text-muted-foreground">(ลบจากงานประจำแล้ว)</small></td>
              <td className="px-3 py-2 text-right">{money(o.amount)}</td>
              <td className="px-3 py-2 text-right">-</td>
              <td className="px-3 py-2 text-right">{money(o.amount)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className="border-t font-semibold">
          <tr>
            <td className="px-3 py-2">รวม {rows.length + orphans.length} เรื่อง</td>
            <td className="px-3 py-2 text-right">{money(income)}</td>
            <td className="px-3 py-2 text-right">{money(cost)}</td>
            <td className="px-3 py-2 text-right" style={tone(profit)}>{money(profit)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  )
}
