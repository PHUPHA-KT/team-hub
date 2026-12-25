import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useTeams } from '@/features/admin/teams/api'
import { useMe } from '@/features/auth/useMe'
import { usePrefs } from '@/features/shell/usePrefs'
import { addCoinUse, useCoinPlatforms } from '@/features/money/api'
import { DayPicker } from '@/features/work/components/DayPicker'
import type { DayName } from '@/features/work/types'
import { platformForLink } from '@/lib/money/coins'
import { isLeadOf } from '@/lib/permissions'
import { parseMonthDates } from '@/lib/work/stories'
import { DAY_ORDER } from '@/lib/work/time'
import { createNewStory, newStoryFromSchedule, updateNewStory, useSchedule } from './api'
import type { NewStory, NewStoryInput } from './types'
import { useCodeCheck } from './useCodeCheck'

export interface NewStoryDialogProps {
  /** null = add. */
  card: NewStory | null
  initial?: Partial<NewStoryInput>
  /** Set when sending a schedule entry to new stories: saves through newStoryFromSchedule. */
  fromScheduleId?: string
  title?: string
  onClose: () => void
}

const selectCls = 'h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'
const MONTH_DAY: DayName = 'ตามวันที่'

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      {children}
    </div>
  )
}

export function NewStoryDialog({ card, initial, fromScheduleId, title, onClose }: NewStoryDialogProps) {
  const { data: me } = useMe()
  const { prefs } = usePrefs()
  const { data: teams = [] } = useTeams()
  const { data: schedule = [] } = useSchedule()
  const { check, dialog, open: checking } = useCodeCheck()
  // Until the entry's chain is known the check would flag the entry's own code.
  const awaitingChain = fromScheduleId !== undefined && !schedule.some((e) => e.id === fromScheduleId)

  const writable = teams.filter((t) => me && isLeadOf(me, t.id))
  const seed = card ?? initial
  // null = not picked yet: the default follows the teams as they load, so it is never '' once a team exists.
  const [teamPick, setTeamPick] = useState<string | null>(null)
  const teamId = teamPick ?? seed?.teamId ?? writable.find((t) => t.id === prefs.viewTeamId)?.id ?? writable[0]?.id ?? ''
  // Ticks belong to the members of the card's team, so a ticked card cannot change team.
  const ticked = Object.keys(card?.ticks ?? {}).length > 0
  const teamChanged = card !== null && teamId !== card.teamId
  const [code, setCode] = useState(seed?.code ?? '')
  const [link, setLink] = useState(seed?.link ?? '')
  const [gdrive, setGdrive] = useState(seed?.gdrive ?? '')
  const [dlLink, setDlLink] = useState(seed?.dlLink ?? '')
  const [days, setDays] = useState<DayName[]>(seed?.days ?? [])
  const [dates, setDates] = useState(seed?.monthDates?.join(', ') ?? '')
  const [busy, setBusy] = useState(false)
  // Bought episodes (add only): recorded as the team's coin usage once the story is saved.
  const { data: platforms = [] } = useCoinPlatforms()
  const [bought, setBought] = useState('')
  const [platformPick, setPlatformPick] = useState<string | null>(null)
  const [perPick, setPerPick] = useState<string | null>(null)
  const detected = platformForLink(link, platforms)
  const platformKey = platformPick ?? detected?.key ?? ''
  const platform = platforms.find((p) => p.key === platformKey)
  const per = perPick ?? (platform?.perEp ? String(platform.perEp) : '')
  const boughtN = Number(bought.trim())
  const perN = Number(per)
  const wantsCoins = bought.trim() !== ''

  async function save() {
    const trimmed = code.trim()
    if (!trimmed) return void toast.error('กรุณาใส่รหัสหรือชื่อเรื่อง')
    if (!teamId) return void toast.error('ยังไม่มีทีมที่เพิ่มเรื่องได้')
    const byDate = days.includes(MONTH_DAY)
    const monthDates = byDate ? parseMonthDates(dates) : []
    if (byDate && monthDates.length === 0) return void toast.error('ใส่วันที่ของเดือน เช่น 8, 18, 28')
    if (wantsCoins) {
      if (!Number.isInteger(boughtN) || boughtN <= 0) return void toast.error('จำนวนตอนที่ซื้อต้องเป็นจำนวนเต็มมากกว่า 0')
      if (!platform) return void toast.error('เลือกเว็บที่ซื้อ')
      if (!(perN > 0)) return void toast.error('ใส่เหรียญต่อตอน')
    }
    const picked = DAY_ORDER.filter((d) => days.includes(d))
    const input: NewStoryInput = {
      teamId, code: trimmed, link: link.trim(), gdrive: gdrive.trim(), dlLink: dlLink.trim(), monthDates,
      days: picked.length > 0 ? picked : ['ไม่ระบุวัน'],
    }
    setBusy(true)
    try {
      // The entry's own chain is allowed to share the code (schedule -> new story); the DB enforces the same rule.
      if (!card || card.code !== trimmed) {
        const chainId = card?.chainId ?? schedule.find((e) => e.id === fromScheduleId)?.chainId
        if (!(await check(trimmed, chainId))) return
      }
      const ok = card
        ? await updateNewStory(card.id, input)
        : fromScheduleId
          ? (await newStoryFromSchedule(fromScheduleId, input)) !== null
          : (await createNewStory(input)) !== null
      if (!ok) return
      if (!card && wantsCoins && platform) {
        const coins = boughtN * perN
        const saved = await addCoinUse({ teamId, platform: platform.key, coins, note: `เปิดเรื่องใหม่ ${trimmed} · ${boughtN} ตอน` })
        if (!saved) {
          toast.error('บันทึกเรื่องแล้ว แต่บันทึกเหรียญไม่สำเร็จ — ใส่เองที่หน้าค่าใช้จ่าย › ใช้เหรียญ')
          return onClose()
        }
        toast.success(`บันทึกแล้ว · ใช้ ${coins.toLocaleString()} ${platform.unit || 'เหรียญ'}`)
        return onClose()
      }
      toast.success('บันทึกแล้ว')
      onClose()
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Dialog open={!checking} onOpenChange={(o) => !o && !checking && onClose()}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void save() }}>
            <DialogHeader>
              <DialogTitle>{title ?? (card ? 'แก้ไขเรื่องเปิดใหม่' : 'เพิ่มเรื่องเปิดใหม่')}</DialogTitle>
            </DialogHeader>
            {!card?.promotedStoryId && writable.length > 1 && (
              <Field id="nd-team" label="ทีม">
                <select id="nd-team" className={selectCls} value={teamId} disabled={ticked} onChange={(e) => setTeamPick(e.target.value)}>
                  {writable.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
                {ticked && <p className="text-xs text-muted-foreground">มีคนติ๊กแล้ว เปลี่ยนทีมไม่ได้ — เอาติ๊กออกให้หมดก่อน</p>}
                {teamChanged && (
                  <p className="text-xs text-muted-foreground">
                    ถ้าลงเหรียญที่ซื้อไว้ตอนเพิ่มเรื่อง เหรียญจะยังอยู่กับทีมเดิม ต้องไปแก้เองที่หน้าค่าใช้จ่าย
                    {card.split && ' · แบ่งตอนไว้ให้คนทีมเดิม ย้ายแล้วต้องแบ่งใหม่'}
                  </p>
                )}
              </Field>
            )}
            <Field id="nd-code" label="รหัส/ชื่อเรื่อง">
              <Input id="nd-code" value={code} placeholder="เช่น 18-27 หรือ ชื่อเรื่อง" onChange={(e) => setCode(e.target.value)} />
            </Field>
            <Field id="nd-link" label="ลิงก์ต้นทาง (ไม่บังคับ)">
              <Input id="nd-link" value={link} placeholder="https://" onChange={(e) => setLink(e.target.value)} />
            </Field>
            <Field id="nd-drive" label="ลิงก์ Google Drive (ไม่บังคับ)">
              <Input id="nd-drive" value={gdrive} placeholder="https://drive.google.com/..." onChange={(e) => setGdrive(e.target.value)} />
            </Field>
            <Field id="nd-dl" label="ลิงก์โหลดไฟล์ (ไม่บังคับ)">
              <Input id="nd-dl" value={dlLink} placeholder="https://" onChange={(e) => setDlLink(e.target.value)} />
            </Field>
            <fieldset className="grid gap-1.5">
              <legend className="text-sm font-medium">วันที่ลง (ไม่บังคับ — ใช้ตอนย้ายเข้างานประจำ)</legend>
              <DayPicker days={days} dates={dates} onDays={setDays} onDates={setDates} omit={['จบแล้ว']} />
            </fieldset>
            {!card && (
              <fieldset className="grid gap-1.5">
                <legend className="text-sm font-medium">ตอนที่ซื้อแล้ว (ไม่บังคับ — นับเป็นเหรียญที่ทีมใช้)</legend>
                <div className="flex flex-wrap items-center gap-2">
                  <Input id="nd-bought" aria-label="จำนวนตอนที่ซื้อ" type="number" className="w-24" value={bought} placeholder="เช่น 6" onChange={(e) => setBought(e.target.value)} />
                  <span className="text-sm">ตอน</span>
                  {wantsCoins && (
                    <>
                      <select aria-label="เว็บที่ซื้อ" className={`${selectCls} w-auto`} value={platformKey} onChange={(e) => { setPlatformPick(e.target.value); setPerPick(null) }}>
                        {!platform && <option value="">— เลือกเว็บ —</option>}
                        {platforms.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
                      </select>
                      <span className="text-sm">×</span>
                      <Input aria-label="เหรียญต่อตอน" type="number" min={0} step="any" className="w-24" value={per} onChange={(e) => setPerPick(e.target.value)} />
                      <span className="text-sm">{platform?.unit || 'เหรียญ'}/ตอน</span>
                    </>
                  )}
                </div>
                {wantsCoins && boughtN > 0 && perN > 0 && (
                  <p className="text-xs text-muted-foreground">= {(boughtN * perN).toLocaleString()} {platform?.unit || 'เหรียญ'} · ลงเป็น "ใช้เหรียญ" ของทีมนี้ ดู/ลบได้ที่หน้าค่าใช้จ่าย</p>
                )}
              </fieldset>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>ยกเลิก</Button>
              <Button type="submit" disabled={busy || awaitingChain}>บันทึก</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {dialog}
    </>
  )
}
