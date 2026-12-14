import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { seasonCheck } from '@/features/work/api'
import type { Story } from '@/features/work/types'
import { displayName, endCheckDue, safeUrl } from '@/lib/work/stories'
import { TH_MON, bangkokMonthKey, fmtShortDate } from '@/lib/work/time'

export interface SeasonStripProps {
  stories: readonly Story[]
  personFilter: string
  /** Ids of the people shown in the filter; stories owned by anyone else count as unassigned. */
  memberIds: readonly string[]
  nameOf: (personId: string | null) => string
  canCheck: (s: Story) => boolean
  canEdit: (s: Story) => boolean
  onEdit: (s: Story) => void
  defaultOpen?: boolean
  now?: Date
}

export function SeasonStrip({ stories, personFilter, memberIds, nameOf, canCheck, canEdit, onEdit, defaultOpen = false, now }: SeasonStripProps) {
  const [open, setOpen] = useState(defaultOpen)
  const rows = stories
    .filter((s) => endCheckDue(s, now))
    .filter((s) => personFilter === 'ทั้งหมด' || s.personId === personFilter || !s.personId || !memberIds.includes(s.personId))
    .sort((a, b) => a.code.localeCompare(b.code, 'th', { numeric: true }))
  if (rows.length === 0) return null
  const month = TH_MON[Number(bangkokMonthKey(now).slice(5, 7)) - 1]

  async function noNew(s: Story) {
    if (await seasonCheck(s.id)) toast.success(`"${displayName(s) || s.code}" ตรวจแล้ว — จะขึ้นให้ตรวจอีกเดือนหน้า`)
  }

  return (
    <section className="rounded-lg border border-border bg-card">
      <header className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
        <span>
          🔍 เรื่องจบซี — ตรวจประจำ{month} ว่ามีซีใหม่หรือยัง <b>{rows.length}</b> เรื่อง
        </span>
        <Button type="button" variant="ghost" size="sm" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          {open ? 'ซ่อน ▴' : 'ดู ▾'}
        </Button>
      </header>
      {open && (
        <ul className="divide-y divide-border border-t border-border">
          {rows.map((s) => {
            const by = nameOf(s.seasonCheckedBy)
            const last = s.seasonCheckedAt ? `ตรวจล่าสุด ${fmtShortDate(s.seasonCheckedAt)}${by ? ` · ${by}` : ''}` : 'ยังไม่เคยตรวจ'
            return (
              <li key={s.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                <span className="min-w-0 flex-1">
                  {s.code ? `${s.code} · ` : ''}{displayName(s) || '(ไม่มีชื่อ)'}
                  <small className="ml-1 text-muted-foreground">{nameOf(s.personId) || 'ไม่ระบุคน'} · {last}</small>
                </span>
                {s.link && (
                  <a className="rounded-md border border-border px-2 py-1 text-xs hover:bg-muted" href={safeUrl(s.link)} target="_blank" rel="noopener noreferrer">
                    🔗 เปิดลิงก์
                  </a>
                )}
                {canCheck(s) && <Button type="button" size="sm" onClick={() => void noNew(s)}>✓ ยังไม่มีซีใหม่</Button>}
                {canEdit(s) && (
                  <Button type="button" size="sm" variant="outline" title="เปิดหน้าแก้ไข เลือกวันลงใหม่" onClick={() => onEdit(s)}>
                    ✎ มีซีใหม่
                  </Button>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
