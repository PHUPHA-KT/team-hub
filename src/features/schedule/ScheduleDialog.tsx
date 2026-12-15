import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { usePeople } from '@/features/admin/people/api'
import { useTeams } from '@/features/admin/teams/api'
import { useMe } from '@/features/auth/useMe'
import { createSchedule, updateSchedule } from '@/features/newstory/api'
import type { ScheduleEntry, ScheduleInput } from '@/features/newstory/types'
import { useCodeCheck } from '@/features/newstory/useCodeCheck'
import { usePrefs } from '@/features/shell/usePrefs'
import { SCHEDULE_STATUS, bkkToday, type ScheduleStatus } from '@/lib/newstory/schedule'
import { canWriteSchedule, isLeadOf } from '@/lib/permissions'
import { TeamNoteBox } from './TeamNoteBox'

export interface ScheduleDialogProps {
  /** null = add. */
  entry: ScheduleEntry | null
  /** Add mode only: seeds the code field and puts the cursor at its end. */
  initialCode?: string
  onClose: () => void
}

const selectCls = 'h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'
const STATUSES = Object.keys(SCHEDULE_STATUS) as ScheduleStatus[]

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      {children}
    </div>
  )
}

export function ScheduleDialog({ entry, initialCode, onClose }: ScheduleDialogProps) {
  const { data: me } = useMe()
  const { prefs } = usePrefs()
  const { data: teams = [] } = useTeams()
  const { data: people = [] } = usePeople()
  const { check, dialog, open: checking } = useCodeCheck()

  const writable = teams.filter((t) => me && canWriteSchedule(me, t.id))
  // null = not picked yet: the default follows the teams as they load. An explicit '— ไม่ระบุทีม —' is ''.
  const [teamPick, setTeamPick] = useState<string | null>(null)
  const teamId = teamPick ?? (entry ? entry.teamId ?? '' : writable.find((t) => t.id === prefs.viewTeamId)?.id ?? writable[0]?.id ?? '')
  const [code, setCode] = useState(entry?.code ?? initialCode ?? '')
  const [firstDate, setFirstDate] = useState(entry?.firstDate ?? '')
  const [openDate, setOpenDate] = useState(entry?.openDate ?? '')
  const [personId, setPersonId] = useState(entry?.personId ?? '')
  const [status, setStatus] = useState<ScheduleStatus>(entry?.status ?? 'planned')
  const [link, setLink] = useState(entry?.link ?? '')
  const [note, setNote] = useState(entry?.note ?? '')
  const [busy, setBusy] = useState(false)

  const today = () => bkkToday(new Date())
  // People with no current team (or removed since) are still pickable, and a stored person that no longer exists stays shown.
  // Helpers (ผู้ช่วย) are listed under the teams they work in, not the ones they help.
  const byTeam = teams.map((t) => ({ t, list: people.filter((p) => p.teams.some((x) => x.teamId === t.id && x.role !== 'helper')) })).filter((g) => g.list.length > 0)
  const unteamed = people.filter((p) => !p.teams.some((x) => x.role !== 'helper'))
  const unknownPerson = personId !== '' && !people.some((p) => p.id === personId)

  async function save() {
    const trimmed = code.trim()
    if (!trimmed) return void toast.error('กรุณาใส่รหัสหรือชื่อเรื่อง')
    const input: ScheduleInput = {
      teamId: teamId || null,
      code: trimmed,
      openDate: openDate || null,
      firstDate: firstDate || null,
      personId: personId || null,
      link: link.trim(),
      note: note.trim(),
      status,
    }
    setBusy(true)
    try {
      if (!entry || entry.code !== trimmed) {
        if (!(await check(trimmed, entry?.chainId))) return
      }
      const ok = entry ? await updateSchedule(entry.id, input) : (await createSchedule(input)) !== null
      if (ok) {
        toast.success('บันทึกแล้ว')
        onClose()
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      {/* While the code-check dialog is up this one is hidden; its dismissals must not close the form. */}
      <Dialog open={!checking} onOpenChange={(o) => !o && !checking && onClose()}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void save() }}>
            <DialogHeader>
              <DialogTitle>{entry ? 'แก้ไขกำหนดการ' : 'เพิ่มกำหนดการเปิดเรื่อง'}</DialogTitle>
            </DialogHeader>
            <Field id="sc-team" label="ทีม">
              <select id="sc-team" className={selectCls} value={teamId} onChange={(e) => setTeamPick(e.target.value)}>
                {me && canWriteSchedule(me, null) && <option value="">— ไม่ระบุทีม —</option>}
                {writable.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </Field>
            {!entry && teamId && me && <TeamNoteBox teamId={teamId} canEdit={isLeadOf(me, teamId)} />}
            <Field id="sc-first" label="วันตอนแรกออก (ไม่บังคับ — เรื่องที่ตอนแรกมาก่อน)">
              <div className="flex gap-2">
                <Input id="sc-first" type="date" value={firstDate} onChange={(e) => setFirstDate(e.target.value)} />
                <Button type="button" variant="outline" onClick={() => setFirstDate(today())}>วันนี้</Button>
              </div>
            </Field>
            <Field id="sc-open" label="วันที่จะเปิด (ตอนที่เหลือ / ทั้งเรื่อง)">
              <div className="flex gap-2">
                <Input id="sc-open" type="date" value={openDate} onChange={(e) => setOpenDate(e.target.value)} />
                <Button type="button" variant="outline" onClick={() => setOpenDate(today())}>วันนี้</Button>
              </div>
            </Field>
            <Field id="sc-code" label="รหัส/ชื่อเรื่อง">
              <Input
                id="sc-code"
                value={code}
                placeholder="เช่น 18-28 หรือ ชื่อเรื่อง"
                onChange={(e) => setCode(e.target.value)}
                ref={(el) => {
                  if (el && initialCode && !entry && document.activeElement !== el) {
                    el.focus()
                    el.setSelectionRange(el.value.length, el.value.length)
                  }
                }}
              />
            </Field>
            <Field id="sc-person" label="คนทำ (ไม่บังคับ)">
              <select id="sc-person" className={selectCls} value={personId} onChange={(e) => setPersonId(e.target.value)}>
                <option value="">— ยังไม่ระบุ —</option>
                {unknownPerson && <option value={personId}>(ออกจากระบบแล้ว)</option>}
                {byTeam.map(({ t, list }) => (
                  <optgroup key={t.id} label={t.name}>
                    {list.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </optgroup>
                ))}
                {unteamed.length > 0 && (
                  <optgroup label="ไม่มีทีม">
                    {unteamed.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </optgroup>
                )}
              </select>
            </Field>
            <Field id="sc-status" label="สถานะ">
              <select id="sc-status" className={selectCls} value={status} onChange={(e) => setStatus(e.target.value as ScheduleStatus)}>
                {STATUSES.map((s) => <option key={s} value={s}>{SCHEDULE_STATUS[s].label}</option>)}
              </select>
            </Field>
            <Field id="sc-link" label="ลิงก์ (ไม่บังคับ)">
              <Input id="sc-link" value={link} placeholder="https://" onChange={(e) => setLink(e.target.value)} />
            </Field>
            <Field id="sc-note" label="หมายเหตุ (ไม่บังคับ)">
              <Input id="sc-note" value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>ยกเลิก</Button>
              <Button type="submit" disabled={busy}>บันทึก</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {dialog}
    </>
  )
}
