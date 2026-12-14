import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { addCoinUse } from '@/features/money/api'
import type { CoinPlatform } from '@/features/money/types'

const selectCls = 'h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      {children}
    </div>
  )
}

/** Manual usage: new-story episodes, over-buying, balance adjustments; a negative number is a refund. */
export function CoinUseDialog({ teams, platforms, onClose }: {
  teams: { id: string; name: string }[]
  platforms: CoinPlatform[]
  onClose: () => void
}) {
  const [teamId, setTeamId] = useState(teams[0]?.id ?? '')
  const [platform, setPlatform] = useState(platforms[0]?.key ?? '')
  const [coins, setCoins] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  async function save() {
    const c = parseFloat(coins)
    if (!c || !Number.isFinite(c)) return void toast.error('ใส่จำนวนเหรียญ')
    if (!teamId || !platform) return
    setBusy(true)
    try {
      if (await addCoinUse({ teamId, platform, coins: c, note: note.trim() })) {
        toast.success('บันทึกแล้ว')
        onClose()
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-sm">
        <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void save() }}>
          <DialogHeader>
            <DialogTitle>🪙 ใช้เหรียญ (ใส่เอง)</DialogTitle>
          </DialogHeader>
          <Field id="cu-team" label="ทีม">
            <select id="cu-team" className={selectCls} value={teamId} onChange={(e) => setTeamId(e.target.value)}>
              {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </Field>
          <Field id="cu-platform" label="เว็บ">
            <select id="cu-platform" className={selectCls} value={platform} onChange={(e) => setPlatform(e.target.value)}>
              {platforms.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
            </select>
          </Field>
          <Field id="cu-coins" label="จำนวนเหรียญ (ติดลบ = คืน)">
            <Input id="cu-coins" type="number" autoFocus value={coins} placeholder="เช่น 900" onChange={(e) => setCoins(e.target.value)} />
          </Field>
          <Field id="cu-note" label="หมายเหตุ">
            <Input id="cu-note" value={note} placeholder="เช่น 18-120 ตอน 1–3" onChange={(e) => setNote(e.target.value)} />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>ยกเลิก</Button>
            <Button type="submit" disabled={busy}>บันทึก</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
