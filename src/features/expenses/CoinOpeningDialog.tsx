import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { setCoinOpening } from '@/features/money/api'
import type { CoinPlatform } from '@/features/money/types'
import type { CoinStats } from '@/lib/money/coins'
import { fmtNum } from '@/lib/money/format'

/** Admin: type the real balance shown in each platform's app; blank = leave that platform as it is. */
export function CoinOpeningDialog({ platforms, stats, onClose }: {
  platforms: CoinPlatform[]
  stats: CoinStats
  onClose: () => void
}) {
  const [vals, setVals] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  async function save() {
    const changes: [string, number][] = []
    for (const p of platforms) {
      const raw = (vals[p.key] ?? '').trim()
      if (!raw) continue
      const n = Number(raw)
      if (!Number.isInteger(n) || n < 0) return void toast.error(`${p.label}: ใส่จำนวนเต็มไม่ติดลบ`)
      changes.push([p.key, n])
    }
    if (!changes.length) return void toast.error('ยังไม่ได้ใส่ยอด')
    setBusy(true)
    try {
      for (const [key, n] of changes) {
        if (!(await setCoinOpening(key, n))) return
      }
      toast.success(`ตั้งยอดแล้ว ${changes.length} เว็บ`)
      onClose()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void save() }}>
          <DialogHeader>
            <DialogTitle>🪙 ตั้งยอดคงเหลือ</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-muted-foreground">
            ใส่ยอดที่เห็นในแอปตอนนี้ ระบบจะนับต่อจากยอดนี้ (ยอดเติม/ใช้ก่อนหน้านี้ไม่นับซ้ำ) · ไม่นับเป็นค่าใช้จ่ายของทีม · เว้นว่าง = ไม่เปลี่ยน
          </p>
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr>
                <th className="py-1 font-medium">เว็บ</th>
                <th className="py-1 text-right font-medium">ตามระบบตอนนี้</th>
                <th className="py-1 pl-3 font-medium">ยอดจริง</th>
              </tr>
            </thead>
            <tbody>
              {platforms.map((p) => (
                <tr key={p.key} className="border-t">
                  <td className="py-1.5 font-semibold">
                    <label htmlFor={`co-${p.key}`}>{p.label}</label>
                  </td>
                  <td className="py-1.5 text-right text-muted-foreground">{fmtNum(stats[p.key]?.remaining ?? 0)} {p.unit}</td>
                  <td className="py-1.5 pl-3">
                    <Input
                      id={`co-${p.key}`}
                      type="number"
                      min={0}
                      step={1}
                      inputMode="numeric"
                      className="h-8 w-28"
                      value={vals[p.key] ?? ''}
                      onChange={(e) => setVals((v) => ({ ...v, [p.key]: e.target.value }))}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>ยกเลิก</Button>
            <Button type="submit" disabled={busy}>บันทึก</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
