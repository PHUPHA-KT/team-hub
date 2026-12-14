import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { deleteArchive, useArchive } from '@/features/work/api'
import { useConfirm } from '@/features/work/components/ConfirmDialog'
import type { ArchiveSet } from '@/features/work/types'
import { DAY_PILL } from '@/lib/work/colors'
import { safeUrl } from '@/lib/work/stories'
import { TH_MON, WEEKDAYS } from '@/lib/work/time'

const HOUR = 3_600_000
/** Bangkok wall clock (UTC+7), read through getUTC* so the browser timezone never matters. */
const bangkok = (iso: string) => new Date(new Date(iso).getTime() + 7 * HOUR)
const pad = (n: number) => String(n).padStart(2, '0')

function fmtArchiveDate(iso: string): string {
  const d = bangkok(iso)
  return `${d.getUTCDate()}/${d.getUTCMonth() + 1}/${d.getUTCFullYear()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`
}
const monthKey = (iso: string) => {
  const d = bangkok(iso)
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`
}
const monthLabel = (key: string) => `${TH_MON[Number(key.slice(5)) - 1]} ${key.slice(0, 4)}`

function matches(s: ArchiveSet, q: string): boolean {
  if (!q) return true
  const hay = [fmtArchiveDate(s.savedAt), s.savedByName, ...s.links.flatMap((l) => [l.url, l.label])]
  return hay.some((h) => h.toLowerCase().includes(q))
}

export function ArchiveDialog({ canDelete, onClose }: { canDelete: boolean; onClose: () => void }) {
  const { data = [] } = useArchive()
  const confirm = useConfirm()
  const [search, setSearch] = useState('')
  const [month, setMonth] = useState('')
  const [open, setOpen] = useState<Set<string>>(new Set())

  const sets = [...data].sort((a, b) => b.savedAt.localeCompare(a.savedAt))
  const months = [...new Set(sets.map((s) => monthKey(s.savedAt)))]
  const q = search.trim().toLowerCase()
  const shown = sets.filter((s) => (!month || monthKey(s.savedAt) === month) && matches(s, q))

  const toggle = (id: string) =>
    setOpen((p) => {
      const n = new Set(p)
      if (!n.delete(id)) n.add(id)
      return n
    })

  async function remove(id: string) {
    if (await confirm({ title: 'ลบจากคลัง', message: 'ลบลิงก์ชุดนี้ออกจากคลัง?' })) await deleteArchive(id)
  }

  return (
    <Dialog
      open
      modal={false}
      onOpenChange={(o, details) => {
        // The confirm popup lives outside this popup; pressing it is not a dismissal.
        if (!o && details.reason !== 'outside-press' && details.reason !== 'focus-out') onClose()
      }}
    >
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>📚 คลังลิงก์โหลดย้อนหลัง</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">ลิงก์โหลดรายวันของสัปดาห์ก่อนๆ ที่เก็บไว้ตอนกดล้าง เปิดดู/เข้าลิงก์ย้อนหลังได้ (แชร์ทุกทีม) · กดที่หัวแต่ละชุดเพื่อเปิด/ปิด</p>
        <div className="flex gap-2">
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ค้นหา (วันที่/ลิงก์/ชื่อคน)..." aria-label="ค้นหาในคลัง" />
          <select
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            aria-label="เดือน"
            className="h-9 rounded-md border border-input bg-background px-2 text-sm"
          >
            <option value="">ทุกเดือน</option>
            {months.map((m) => (
              <option key={m} value={m}>{monthLabel(m)}</option>
            ))}
          </select>
        </div>

        {sets.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">ยังไม่มีลิงก์ในคลัง</p>
        ) : shown.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">ไม่พบชุดที่ตรงกับตัวกรอง</p>
        ) : (
          <div className="grid gap-2">
            {shown.map((s) => {
              const isOpen = open.has(s.id)
              return (
                <div key={s.id} className="rounded-md border border-border bg-card">
                  <div className="flex items-center justify-between gap-2 px-3 py-2">
                    <button type="button" data-testid={`archive-head-${s.id}`} aria-expanded={isOpen} className="flex-1 text-left text-sm font-medium" onClick={() => toggle(s.id)}>
                      {isOpen ? '▾' : '▸'} {fmtArchiveDate(s.savedAt)} {s.savedByName} · {s.links.length} ลิงก์
                    </button>
                    {canDelete && (
                      <button type="button" title="ลบชุดนี้จากคลัง" aria-label="ลบชุดนี้จากคลัง" className="text-muted-foreground hover:text-foreground" onClick={() => void remove(s.id)}>
                        ✕
                      </button>
                    )}
                  </div>
                  {isOpen && (
                    <div className="grid gap-1 border-t border-border px-3 py-2">
                      {WEEKDAYS.map((day) => {
                        const links = s.links.filter((l) => l.day === day)
                        return links.map((l, i) => (
                          <div key={`${day}${i}`} className="flex items-center gap-2 text-sm">
                            <span className="w-16 shrink-0">
                              {i === 0 && (
                                <span className="rounded px-1.5 py-0.5 text-xs font-semibold" style={{ background: DAY_PILL[day].bg, color: DAY_PILL[day].fg }}>
                                  {day}
                                </span>
                              )}
                            </span>
                            <a href={safeUrl(l.url)} target="_blank" rel="noopener noreferrer" className="truncate text-primary hover:underline">
                              📥 {l.label || l.url}
                            </a>
                          </div>
                        ))
                      })}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>ปิด</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
