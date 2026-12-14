import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import type { Team } from '@/features/admin/teams/api'
import { createStory, reassignStory, updateStory, type StoryInput } from '@/features/work/api'
import type { DayName, Story } from '@/features/work/types'
import { epLabel } from '@/lib/work/episodes'
import { displayName, epOwner, itemDays, parseMonthDates } from '@/lib/work/stories'
import { DAY_ORDER, EXCLUSIVE_DAYS, WEEKDAYS, workDay } from '@/lib/work/time'
import { ReassignDialog } from './ReassignDialog'

export interface StoryDialogProps {
  /** null = add. */
  story: Story | null
  /** Teams the user may write to (lead/admin). The team select shows only when there is more than one. */
  teams: Team[]
  defaultTeamId: string
  onClose: () => void
}

const MONTH_DAY: DayName = 'ตามวันที่'
const selectCls = 'h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      {children}
    </div>
  )
}

export function StoryDialog({ story, teams, defaultTeamId, onClose }: StoryDialogProps) {
  const [code, setCode] = useState(story?.code ?? '')
  const [name, setName] = useState(story?.name ?? '')
  const [origName, setOrigName] = useState(story?.origName ?? '')
  const [teamId, setTeamId] = useState(story?.teamId ?? defaultTeamId)
  const [personId, setPersonId] = useState(story?.personId ?? '')
  const [days, setDays] = useState<DayName[]>(story ? itemDays(story) : ['จันทร์'])
  const [dates, setDates] = useState(story?.monthDates.join(', ') ?? '')
  const [link, setLink] = useState(story?.link ?? '')
  const [gdrive, setGdrive] = useState(story?.gdrive ?? '')
  const [coins, setCoins] = useState(story?.coinsPerEp ? String(story.coinsPerEp) : '')
  const [busy, setBusy] = useState(false)
  const [reassign, setReassign] = useState<null | { patch: Partial<StoryInput>; to: { personId: string | null; teamId: string; days: DayName[] } }>(null)

  const team = teams.find((t) => t.id === teamId) ?? teams[0]
  const members = team?.members ?? []
  // The select can only show members of the chosen team; keep state in step with what it shows.
  const personValue = members.some((m) => m.personId === personId) ? personId : ''
  const byDate = days.includes(MONTH_DAY)

  function toggleDay(d: DayName, on: boolean) {
    if (!on) return setDays(days.filter((x) => x !== d))
    // The three special names exclude everything else; a weekday clears the special ones.
    setDays(EXCLUSIVE_DAYS.includes(d) ? [d] : [...days.filter((x) => !EXCLUSIVE_DAYS.includes(x)), d])
  }

  async function finish(run: () => Promise<boolean>) {
    setBusy(true)
    try {
      if (await run()) {
        toast.success('บันทึกแล้ว')
        onClose()
      }
    } finally {
      setBusy(false)
    }
  }

  async function save() {
    if (!name.trim() && !origName.trim()) return void toast.error('กรุณาใส่ชื่อเรื่อง (ชื่อแปลหรือต้นฉบับอย่างน้อย 1 ช่อง)')
    const monthDates = byDate ? parseMonthDates(dates) : []
    if (byDate && monthDates.length === 0) return void toast.error('ใส่วันที่ของเดือน เช่น 8, 18, 28')
    const finalDays = DAY_ORDER.filter((d) => days.includes(d))
    const per = personValue || null
    const coinsNum = parseFloat(coins)
    const fields = {
      code: code.trim(),
      name: name.trim(),
      origName: origName.trim(),
      monthDates,
      // Anti back-warn anchor: set on first becoming by-date, dropped when no longer by-date.
      monthDatesSince: byDate ? story?.monthDatesSince ?? workDay().ymd : null,
      link: link.trim(),
      gdrive: gdrive.trim(),
      coinsPerEp: coinsNum > 0 ? coinsNum : null,
    }
    if (!story) {
      return finish(async () => (await createStory({ ...fields, teamId, personId: per, days: finalDays.length ? finalDays : ['ไม่ระบุวัน'], lastEp: null })) !== null)
    }
    const to = { personId: per, teamId, days: finalDays.length ? finalDays : (['ไม่ระบุวัน'] as DayName[]) }
    const own = story.backlog.filter((e) => epOwner(story, e) === story.personId)
    if (per !== story.personId && story.personId && own.length > 0) return setReassign({ patch: fields, to })
    return finish(async () => updateStory(story.id, { ...fields, ...to }))
  }

  async function choose(keepOld: boolean) {
    const r = reassign
    if (!r || !story) return
    setReassign(null)
    await finish(async () => {
      // Plain fields first so a duplicate code fails before the owner moves.
      if (!(await updateStory(story.id, r.patch))) return false
      return reassignStory(story.id, { ...r.to, keepOldOwnerEps: keepOld })
    })
  }

  const own = story ? story.backlog.filter((e) => epOwner(story, e) === story.personId) : []
  const nameOfPerson = (id: string | null) => members.concat(teams.flatMap((t) => t.members)).find((m) => m.personId === id)?.name ?? ''

  return (
    <>
      <Dialog open={!reassign} onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void save() }}>
            <DialogHeader>
              <DialogTitle>{story ? 'แก้ไขเรื่องประจำ' : 'เพิ่มเรื่องประจำ'}</DialogTitle>
            </DialogHeader>
            <Field id="sd-code" label="รหัสเรื่อง (เช่น 4-9)">
              <Input id="sd-code" value={code} placeholder="ไม่บังคับ" onChange={(e) => setCode(e.target.value)} />
            </Field>
            <Field id="sd-name" label="ชื่อแปล (ไทย)">
              <Input id="sd-name" value={name} placeholder="ชื่อเรื่องภาษาไทย" onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field id="sd-orig" label="ชื่อต้นฉบับ">
              <Input id="sd-orig" value={origName} placeholder="เกาหลี / ญี่ปุ่น / อังกฤษ" onChange={(e) => setOrigName(e.target.value)} />
            </Field>
            {teams.length > 1 && (
              <Field id="sd-team" label="ทีม">
                <select id="sd-team" className={selectCls} value={teamId} onChange={(e) => { setTeamId(e.target.value); setPersonId('') }}>
                  {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </Field>
            )}
            <Field id="sd-person" label="คนทำ">
              <select id="sd-person" className={selectCls} value={personValue} onChange={(e) => setPersonId(e.target.value)}>
                <option value="">— ยังไม่ระบุ —</option>
                {members.map((m) => <option key={m.personId} value={m.personId}>{m.name}</option>)}
              </select>
            </Field>
            <fieldset className="grid gap-1.5">
              <legend className="text-sm font-medium">วัน</legend>
              <div className="flex flex-wrap gap-x-3 gap-y-1">
                {[...WEEKDAYS, ...EXCLUSIVE_DAYS].map((d) => (
                  <label key={d} className="inline-flex items-center gap-1 text-sm">
                    <input type="checkbox" checked={days.includes(d)} onChange={(e) => toggleDay(d, e.target.checked)} />
                    {d}
                  </label>
                ))}
              </div>
              {byDate && <Input value={dates} placeholder="วันที่ของเดือน เช่น 8, 18, 28" aria-label="วันที่ของเดือน" onChange={(e) => setDates(e.target.value)} />}
              <p className="text-xs text-muted-foreground">ติ๊กได้หลายวันถ้าเรื่องลงหลายวันต่อสัปดาห์ — แต่ละวันมีสถานะทำแล้ว/ยังไม่ทำแยกกัน</p>
            </fieldset>
            <Field id="sd-link" label="ลิงก์ต้นทาง (ไม่บังคับ)">
              <Input id="sd-link" value={link} placeholder="https://" onChange={(e) => setLink(e.target.value)} />
            </Field>
            <Field id="sd-coins" label="เหรียญต่อตอน (ไม่ใส่ = ตามเว็บ: Ridi 300 · Toptoon 3 · Mr.Blue 300 · Lezhin 3)">
              <Input id="sd-coins" type="number" min={0} value={coins} placeholder="Lezhin ใส่ 1–4 ตามเรื่อง" onChange={(e) => setCoins(e.target.value)} />
            </Field>
            <Field id="sd-drive" label="ลิงก์ Google Drive (ไม่บังคับ)">
              <Input id="sd-drive" value={gdrive} placeholder="https://drive.google.com/..." onChange={(e) => setGdrive(e.target.value)} />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>ยกเลิก</Button>
              <Button type="submit" disabled={busy}>บันทึก</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {reassign && story && (
        <ReassignDialog
          storyLabel={displayName(story) || story.code}
          oldName={nameOfPerson(story.personId)}
          newName={nameOfPerson(reassign.to.personId) || 'ไม่ระบุคน'}
          epsLabel={own.map((e) => epLabel(e.ep)).join(', ')}
          count={own.length}
          onChoose={(k) => void choose(k)}
          onCancel={() => setReassign(null)}
        />
      )}
    </>
  )
}
