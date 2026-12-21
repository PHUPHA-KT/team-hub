import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { createExpense, updateExpense, useCoinPlatforms } from '@/features/money/api'
import type { Expense } from '@/features/money/types'
import { platformKeyOf } from '@/lib/money/coins'
import { fmtNum } from '@/lib/money/format'
import { bkkToday } from '@/lib/newstory/schedule'

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      {children}
    </div>
  )
}

/** null = add. */
export function ExpenseDialog({ expense, onClose }: { expense: Expense | null; onClose: () => void }) {
  const { data: platforms = [] } = useCoinPlatforms()
  const [platform, setPlatform] = useState(expense?.platform ?? '')
  const [coins, setCoins] = useState(expense?.coins ? String(expense.coins) : '')
  const [amount, setAmount] = useState(expense ? String(expense.amount) : '')
  const [date, setDate] = useState(() => (expense ? expense.date ?? '' : bkkToday(new Date())))
  const [note, setNote] = useState(expense?.note ?? '')
  const [busy, setBusy] = useState(false)
  const amountRef = useRef<HTMLInputElement>(null)

  const key = platformKeyOf(platform, platforms)
  const picked = key ? platforms.find((p) => p.key === key) : undefined

  function pick(coinsVal: number, baht: number | null) {
    setCoins(String(coinsVal))
    if (baht !== null) setAmount(String(baht))
    else amountRef.current?.focus()
  }

  async function save() {
    const name = platform.trim()
    if (!name) return void toast.error('กรุณาใส่ชื่อแพลตฟอร์ม')
    const amt = Number(amount)
    if (!Number.isFinite(amt) || amt <= 0) return void toast.error('กรุณาใส่จำนวนเงินที่ถูกต้อง')
    const c = coins.trim() === '' ? null : Number(coins)
    // Coins only count in the coin stats when they are positive and the platform is a known one.
    if (c !== null && !(Number.isFinite(c) && c > 0)) return void toast.error('จำนวนเหรียญต้องมากกว่า 0 (หรือเว้นว่าง)')
    if (c !== null && !key) return void toast.error('ใส่จำนวนเหรียญแล้วต้องเลือกแพลตฟอร์มจากรายการ')
    const input = { platform: name, amount: amt, date: date || null, note: note.trim(), coins: c }
    setBusy(true)
    try {
      const ok = expense ? await updateExpense(expense.id, input) : await createExpense(input)
      if (ok) {
        toast.success('บันทึกแล้ว')
        onClose()
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void save() }}>
          <DialogHeader>
            <DialogTitle>{expense ? 'แก้ไขค่าใช้จ่าย' : 'เพิ่มค่าใช้จ่าย'}</DialogTitle>
          </DialogHeader>
          <Field id="ex-platform" label="แพลตฟอร์ม">
            <Input id="ex-platform" list="ex-platform-list" value={platform} placeholder="เช่น toptoon, Ridi, lezhin, Mrblue" onChange={(e) => setPlatform(e.target.value)} />
            <datalist id="ex-platform-list">
              {platforms.map((p) => <option key={p.key} value={p.label} />)}
            </datalist>
          </Field>
          {picked && picked.packs.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {picked.packs.map((p) => (
                <Button key={p.coins} type="button" variant="outline" className="h-auto flex-col gap-0 py-1" onClick={() => pick(p.coins, p.baht)}>
                  <span>{fmtNum(p.coins)} {picked.unit}</span>
                  <span className="text-xs font-normal text-muted-foreground">{p.baht !== null ? `฿${fmtNum(p.baht)}` : p.note}</span>
                </Button>
              ))}
            </div>
          )}
          <Field id="ex-coins" label="จำนวนเหรียญที่ได้ (ใส่เพื่อคิดค่าใช้จ่ายแยกทีม)">
            <Input id="ex-coins" type="number" value={coins} placeholder="เช่น 50000" onChange={(e) => setCoins(e.target.value)} />
          </Field>
          <Field id="ex-amount" label="จำนวนเงิน (บาท — ยอดที่ตัดจริง)">
            <Input id="ex-amount" type="number" ref={amountRef} value={amount} placeholder="0" onChange={(e) => setAmount(e.target.value)} />
          </Field>
          <Field id="ex-date" label="วันที่ (ไม่บังคับ)">
            <div className="flex gap-2">
              <Input id="ex-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              <Button type="button" variant="outline" onClick={() => setDate(bkkToday(new Date()))}>วันนี้</Button>
            </div>
          </Field>
          <Field id="ex-note" label="หมายเหตุ (ไม่บังคับ)">
            <Input id="ex-note" value={note} placeholder="เช่น เติมพ้อยท์" onChange={(e) => setNote(e.target.value)} />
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
