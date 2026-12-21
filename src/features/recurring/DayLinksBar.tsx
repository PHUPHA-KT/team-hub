import { useRef, useState, type DragEvent } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import type { Me } from '@/features/auth/useMe'
import { addDayLink, archiveDayLinks, deleteDayLink, moveDayLink, updateDayLink, useArchive, useDayLinks } from '@/features/work/api'
import { useConfirm } from '@/features/work/components/ConfirmDialog'
import { usePrompt } from '@/features/work/components/PromptDialog'
import type { DayLink, DayName } from '@/features/work/types'
import { DAY_PILL } from '@/lib/work/colors'
import { canDeleteArchive } from '@/lib/permissions'
import { linkHostLabel, safeUrl } from '@/lib/work/stories'
import { WEEKDAYS } from '@/lib/work/time'
import { ArchiveDialog } from './ArchiveDialog'

const linkText = (l: DayLink) => l.label || linkHostLabel(l.url)

export function DayLinksBar({ me }: { me: Me }) {
  const { data: links = [] } = useDayLinks()
  const { data: archive = [] } = useArchive()
  const prompt = usePrompt()
  const confirm = useConfirm()
  const [expanded, setExpanded] = useState(false)
  const [showArchive, setShowArchive] = useState(false)
  const dragId = useRef<string | null>(null)
  const canEdit = !me.isBackup
  const ofDay = (d: DayName) => links.filter((l) => l.day === d)

  async function add(day: DayName) {
    const url = (await prompt({ title: `เพิ่มลิงก์โฟลเดอร์ดาวน์โหลดของวัน${day}`, placeholder: 'https://drive.google.com/...' }))?.trim()
    if (!url) return
    const label = await prompt({ title: 'ตั้งชื่อลิงก์นี้ (ไม่บังคับ เช่น "ตอนหลัก", "ตอนพิเศษ")', placeholder: 'เว้นว่างได้' })
    if (label === null) return
    if (await addDayLink(day, url, label.trim())) toast.success('เพิ่มลิงก์แล้ว')
  }

  async function edit(l: DayLink) {
    const url = await prompt({ title: 'แก้ลิงก์ (เว้นว่างเพื่อลบ)', defaultValue: l.url })
    if (url === null) return
    if (!url.trim()) return void (await deleteDayLink(l.id))
    const label = await prompt({ title: 'ชื่อลิงก์ (ไม่บังคับ)', defaultValue: l.label })
    if (label === null) return
    await updateDayLink(l.id, { url: url.trim(), label: label.trim() })
  }

  async function remove(l: DayLink) {
    if (await confirm({ title: 'ลบลิงก์', message: 'ลบลิงก์นี้?' })) await deleteDayLink(l.id)
  }

  async function clearAndArchive() {
    if (!(await confirm({ title: 'ล้าง + เก็บเข้าคลัง', message: `เก็บลิงก์ชุดนี้ (${links.length} ลิงก์) เข้าคลังย้อนหลัง แล้วล้างเพื่อตั้งชุดใหม่?` }))) return
    if (await archiveDayLinks(me.person?.name ?? '')) toast.success('เก็บเข้าคลังแล้ว ล้างลิงก์เรียบร้อย')
  }

  /** Drop on a link inserts before it (`beforeId`); drop on the box appends. Same position does nothing. */
  function drop(e: DragEvent, day: DayName, beforeId: string | null) {
    e.preventDefault()
    e.stopPropagation()
    const id = dragId.current
    dragId.current = null
    if (!id || id === beforeId) return
    const dragged = links.find((l) => l.id === id)
    if (!dragged) return
    if (dragged.day === day) {
      const rest = ofDay(day)
      const i = rest.findIndex((l) => l.id === id)
      const after = rest[i + 1]?.id ?? null
      if (after === beforeId) return
    }
    void moveDayLink(id, day, beforeId)
  }

  if (!expanded) {
    return (
      <div>
        <Button type="button" variant="outline" aria-expanded={false} onClick={() => setExpanded(true)}>
          📥 ลิงก์โหลดรายวัน ({links.length} ลิงก์) ▾
        </Button>
      </div>
    )
  }

  return (
    <div className="grid gap-3 rounded-lg border border-border bg-card p-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">📥 ลิงก์โหลดรายวัน</h3>
        <button type="button" className="text-sm text-muted-foreground" aria-expanded onClick={() => setExpanded(false)}>ย่อ ▴</button>
      </div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {WEEKDAYS.map((day) => {
          const list = ofDay(day)
          const pill = DAY_PILL[day]
          return (
            <div
              key={day}
              data-testid={`daybox-${day}`}
              className="grid content-start gap-1 rounded-md border border-border p-2"
              onDragOver={(e) => canEdit && e.preventDefault()}
              onDrop={(e) => canEdit && drop(e, day, null)}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="rounded px-1.5 py-0.5 text-xs font-semibold" style={{ background: pill.bg, color: pill.fg }}>{day}</span>
                <span className="text-xs text-muted-foreground">{list.length ? `${list.length} ลิงก์` : '— ยังไม่มีลิงก์ —'}</span>
                {canEdit && (
                  <button type="button" title="เพิ่มลิงก์ของวันนี้" aria-label={`＋ ลิงก์ วัน${day}`} className="text-xs text-primary" onClick={() => void add(day)}>
                    ＋ ลิงก์
                  </button>
                )}
              </div>
              {list.map((l) => (
                <div
                  key={l.id}
                  data-testid={`daylink-${l.id}`}
                  draggable={canEdit}
                  className="flex items-center gap-1 text-sm"
                  onDragStart={(e) => {
                    dragId.current = l.id
                    e.dataTransfer?.setData('text/plain', l.id)
                  }}
                  onDragOver={(e) => canEdit && e.preventDefault()}
                  onDrop={(e) => canEdit && drop(e, day, l.id)}
                >
                  {canEdit && <span title="ลากเพื่อย้ายวัน / สลับลำดับ" className="cursor-grab text-muted-foreground">⠿</span>}
                  <a href={safeUrl(l.url)} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 truncate text-primary hover:underline">
                    📥 {linkText(l)}
                  </a>
                  {canEdit && (
                    <>
                      <button type="button" title="แก้ลิงก์" aria-label="แก้ลิงก์" className="text-muted-foreground" onClick={() => void edit(l)}>✎</button>
                      <button type="button" title="ลบลิงก์นี้" aria-label="ลบลิงก์นี้" className="text-muted-foreground" onClick={() => void remove(l)}>✕</button>
                    </>
                  )}
                </div>
              ))}
            </div>
          )
        })}
      </div>
      <div className="flex flex-wrap gap-2">
        {canEdit && links.length > 0 && (
          <Button type="button" variant="outline" size="sm" onClick={() => void clearAndArchive()}>🧹 ล้าง+เก็บเข้าคลัง ({links.length})</Button>
        )}
        {archive.length > 0 && (
          <Button type="button" variant="outline" size="sm" onClick={() => setShowArchive(true)}>📚 คลังย้อนหลัง ({archive.length})</Button>
        )}
      </div>
      {showArchive && <ArchiveDialog canDelete={canDeleteArchive(me)} onClose={() => setShowArchive(false)} />}
    </div>
  )
}
