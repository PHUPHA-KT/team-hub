import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { toast } from 'sonner'
import { useMe } from '@/features/auth/useMe'
import { saveCoinPlatform, useCoinPlatforms } from '@/features/money/api'
import type { CoinPlatform } from '@/features/money/types'
import { normalizeHost } from '@/lib/money/coins'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

interface PackDraft { coins: string; baht: string; note: string }

const toDraft = (p: CoinPlatform): PackDraft[] =>
  p.packs.map((k) => ({ coins: String(k.coins), baht: k.baht == null ? '' : String(k.baht), note: k.note }))

function CoinCard({ platform, isNew, taken, sort, onSaved }: {
  platform: CoinPlatform | null
  isNew: boolean
  taken: string[]
  sort: number
  onSaved: () => void
}) {
  const [key, setKey] = useState(platform?.key ?? '')
  const [label, setLabel] = useState(platform?.label ?? '')
  const [host, setHost] = useState(platform?.host ?? '')
  const [perEp, setPerEp] = useState(platform ? String(platform.perEp) : '')
  const [unit, setUnit] = useState(platform?.unit ?? '')
  const [packs, setPacks] = useState<PackDraft[]>(platform ? toDraft(platform) : [])
  const [errors, setErrors] = useState<string[]>([])
  const [busy, setBusy] = useState(false)

  const setPack = (i: number, patch: Partial<PackDraft>) =>
    setPacks((ps) => ps.map((p, j) => (j === i ? { ...p, ...patch } : p)))

  async function save() {
    const errs: string[] = []
    if (isNew) {
      if (!/^[a-z]+$/.test(key)) errs.push('คีย์ใช้ได้เฉพาะ a-z')
      else if (taken.includes(key)) errs.push('มีคีย์นี้แล้ว')
    }
    if (!label.trim()) errs.push('ใส่ชื่อเว็บ')
    const per = Number(perEp)
    if (!(per > 0)) errs.push('เหรียญต่อตอนต้องมากกว่า 0')
    if (packs.some((p) => !(Number(p.coins) > 0))) errs.push('แพ็กต้องมีจำนวนเหรียญ')
    setErrors(errs)
    if (errs.length) return
    setBusy(true)
    const ok = await saveCoinPlatform(
      {
        key: isNew ? key : platform!.key,
        label: label.trim(),
        host: normalizeHost(host),
        perEp: per,
        unit: unit.trim(),
        packs: packs.map((p) => ({ coins: Number(p.coins), baht: p.baht.trim() === '' ? null : Number(p.baht), note: p.note })),
        sort: isNew ? sort : platform!.sort,
      },
      isNew,
    )
    setBusy(false)
    if (ok) {
      toast.success('บันทึกแล้ว')
      if (isNew) onSaved()
    }
  }

  const id = `coin-${platform?.key ?? 'new'}`
  return (
    <section aria-label={platform?.label ?? 'เว็บใหม่'} className="flex flex-col gap-3 rounded-lg border border-border p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        {isNew && (
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${id}-key`}>คีย์</Label>
            <Input id={`${id}-key`} value={key} onChange={(e) => setKey(e.target.value)} placeholder="a-z" />
          </div>
        )}
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${id}-label`}>ชื่อที่แสดง</Label>
          <Input id={`${id}-label`} value={label} onChange={(e) => setLabel(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${id}-host`}>เว็บ (host)</Label>
          <Input id={`${id}-host`} value={host} onChange={(e) => setHost(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${id}-per`}>เหรียญต่อตอน</Label>
          <Input id={`${id}-per`} type="number" min="0" value={perEp} onChange={(e) => setPerEp(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${id}-unit`}>หน่วย</Label>
          <Input id={`${id}-unit`} value={unit} onChange={(e) => setUnit(e.target.value)} />
        </div>
      </div>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-muted-foreground">
            <th className="font-normal">เหรียญ</th>
            <th className="font-normal">ราคา (บาท)</th>
            <th className="font-normal">หมายเหตุ</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {packs.map((p, i) => (
            <tr key={i}>
              <td><Input aria-label="เหรียญ" type="number" value={p.coins} onChange={(e) => setPack(i, { coins: e.target.value })} /></td>
              <td><Input aria-label="ราคา (บาท)" type="number" value={p.baht} onChange={(e) => setPack(i, { baht: e.target.value })} /></td>
              <td><Input aria-label="หมายเหตุ" value={p.note} onChange={(e) => setPack(i, { note: e.target.value })} /></td>
              <td>
                <Button type="button" variant="ghost" size="sm" aria-label="ลบแพ็ก" onClick={() => setPacks((ps) => ps.filter((_, j) => j !== i))}>✕</Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div>
        <Button type="button" variant="outline" size="sm" onClick={() => setPacks((ps) => [...ps, { coins: '', baht: '', note: '' }])}>+ เพิ่มแพ็ก</Button>
      </div>
      {errors.map((m) => <p key={m} className="text-sm text-destructive">{m}</p>)}
      <div className="flex justify-end">
        <Button onClick={save} disabled={busy}>บันทึก</Button>
      </div>
    </section>
  )
}

export function CoinSettingsPage() {
  const { data: me } = useMe()
  const { data: platforms, isLoading, error } = useCoinPlatforms()
  const [drafts, setDrafts] = useState<number[]>([])
  const [seq, setSeq] = useState(0)

  if (!me) return null
  if (!me.isAdmin) return <Navigate to="/admin/teams" replace />
  if (isLoading) return <p className="text-muted-foreground">กำลังโหลด…</p>
  if (error || !platforms) return <p className="text-destructive">โหลดข้อมูลเหรียญไม่สำเร็จ</p>

  const sorted = [...platforms].sort((a, b) => a.sort - b.sort)
  const maxSort = sorted.reduce((m, p) => Math.max(m, p.sort), 0)
  const keys = sorted.map((p) => p.key)

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">เหรียญ</h2>
        <Button onClick={() => { setDrafts((d) => [...d, seq]); setSeq((s) => s + 1) }}>+ เพิ่มเว็บ</Button>
      </div>
      {sorted.map((p) => (
        <CoinCard key={p.key} platform={p} isNew={false} taken={keys} sort={p.sort} onSaved={() => {}} />
      ))}
      {drafts.map((d, i) => (
        <CoinCard key={`new-${d}`} platform={null} isNew taken={keys} sort={maxSort + 1 + i} onSaved={() => setDrafts((ds) => ds.filter((x) => x !== d))} />
      ))}
    </div>
  )
}
