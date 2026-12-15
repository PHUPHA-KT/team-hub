import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { usePeople } from '@/features/admin/people/api'
import { useMe, type Me } from '@/features/auth/useMe'
import { deleteSchedule, markSchedule, useSchedule } from '@/features/newstory/api'
import { NewStoryDialog } from '@/features/newstory/NewStoryDialog'
import type { NewStoryInput, ScheduleEntry } from '@/features/newstory/types'
import { usePrefs } from '@/features/shell/usePrefs'
import { useConfirm } from '@/features/work/components/ConfirmDialog'
import { safeUrl } from '@/lib/work/stories'
import { COUNTDOWN_BADGE } from '@/lib/work/colors'
import { SCHEDULE_STATUS, bkkToday, byNextAsc, byOpenDesc, countdown, type ScheduleStatus } from '@/lib/newstory/schedule'
import { canWriteSchedule, isLeadOf } from '@/lib/permissions'
import { WEEKDAYS, addDaysYmd, thaiDateLabel } from '@/lib/work/time'
import type { DayName } from '@/features/work/types'
import { ScheduleActions } from './ScheduleActions'
import { ScheduleDialog } from './ScheduleDialog'
import { SerialBar } from './SerialBar'

const OPENED_KEEP_DAYS = 14

export function SchedulePage() {
  const { data: me } = useMe()
  const { isLoaded } = usePrefs()
  if (!me || !isLoaded) return null
  return <ScheduleView me={me} />
}

type Dlg = { kind: 'form'; entry: ScheduleEntry | null; code?: string } | { kind: 'send'; entry: ScheduleEntry } | null

const weekdayOf = (ymd: string): DayName => WEEKDAYS[(new Date(`${ymd}T00:00:00Z`).getUTCDay() + 6) % 7]!

function ScheduleView({ me }: { me: Me }) {
  const { data: people = [] } = usePeople()
  const { data: entries = [] } = useSchedule()
  const confirm = useConfirm()
  const [dlg, setDlg] = useState<Dlg>(null)
  const [showAllOpened, setShowAllOpened] = useState(false)
  const [now] = useState(() => new Date())

  const canAdd = canWriteSchedule(me, null)
  const nameOf = (id: string | null) => (id === null ? '' : people.find((p) => p.id === id)?.name ?? '(ออกจากระบบแล้ว)')

  const upcoming = entries.filter((e) => e.status !== 'opened').sort(byNextAsc)
  const cutoff = addDaysYmd(bkkToday(now), -OPENED_KEEP_DAYS)
  const opened = entries.filter((e) => e.status === 'opened').sort(byOpenDesc)
  const recent = opened.filter((e) => e.openDate === null || e.openDate >= cutoff)
  const hidden = opened.length - recent.length
  const shownOpened = showAllOpened ? opened : recent

  async function mark(e: ScheduleEntry, status: ScheduleStatus) {
    if (await markSchedule(e.id, status)) {
      toast.success(status === 'firstout' ? `✓ ${e.code} — ตอนแรกออกแล้ว · กด → เรื่องเปิดใหม่ ให้ทีมเริ่มทำ` : `✓ ${e.code} — เปิดแล้ว`)
    }
  }

  async function remove(e: ScheduleEntry) {
    if (await confirm({ title: 'ลบกำหนดการ', message: 'ลบกำหนดการนี้? กู้คืนได้ในถังขยะภายใน 30 วัน · รหัสนี้ยังถูกจองไว้ (ถ้าพิมพ์ผิด ให้กดแก้ไขแทน)' })) await deleteSchedule(e.id)
  }

  // Team: the entry's own team, else one of the assignee's teams, both only if I lead them; otherwise the dialog falls back to the view team.
  function sendInitial(e: ScheduleEntry): Partial<NewStoryInput> {
    const personTeams = people.find((p) => p.id === e.personId)?.teams.filter((t) => t.role !== 'helper').map((t) => t.teamId) ?? []
    const teamId = [e.teamId, ...personTeams].find((t): t is string => t !== null && isLeadOf(me, t))
    return {
      ...(teamId ? { teamId } : {}),
      code: e.code,
      link: e.link,
      days: e.openDate ? [weekdayOf(e.openDate)] : [],
    }
  }

  const dateCell = (e: ScheduleEntry) =>
    e.firstDate ? (
      <div className="grid text-xs">
        <span>ตอนแรก {thaiDateLabel(e.firstDate, now)}</span>
        <span>ที่เหลือ {e.openDate ? thaiDateLabel(e.openDate, now) : '—'}</span>
      </div>
    ) : (
      <span>{e.openDate ? thaiDateLabel(e.openDate, now) : '—'}</span>
    )

  const countdownCell = (e: ScheduleEntry) => {
    const c = countdown(e, now)
    if (!c) return null
    if (c.tone === 'plain') return <span className="text-xs text-muted-foreground">{c.text}</span>
    return <span className="rounded-full px-2 py-0.5 text-xs font-medium text-white" style={{ background: COUNTDOWN_BADGE[c.tone] }}>{c.text}</span>
  }

  const actionsOf = (e: ScheduleEntry) => (
    <ScheduleActions
      entry={e}
      canWrite={canWriteSchedule(me, e.teamId)}
      onMark={(en, s) => void mark(en, s)}
      onSend={(en) => setDlg({ kind: 'send', entry: en })}
      onEdit={(en) => setDlg({ kind: 'form', entry: en })}
      onDelete={(en) => void remove(en)}
    />
  )

  // Phones get cards instead of the table (Ref §7.5); same rows, same permission checks, same actions.
  const cards = (testId: string, list: ScheduleEntry[]) => (
    <div data-testid={testId} className="grid gap-2 sm:hidden">
      {list.map((e) => {
        const sw = SCHEDULE_STATUS[e.status]
        const href = e.link ? safeUrl(e.link) : '#'
        const date = e.firstDate
          ? `ตอนแรก ${thaiDateLabel(e.firstDate, now)} · ที่เหลือ ${e.openDate ? thaiDateLabel(e.openDate, now) : '—'}`
          : e.openDate ? thaiDateLabel(e.openDate, now) : '—'
        const meta = [date, nameOf(e.personId), countdown(e, now)?.text].filter(Boolean).join(' · ')
        return (
          <article key={e.id} aria-label={e.code} className="grid gap-1.5 rounded-lg border bg-card p-3 text-sm">
            <div className="flex items-center gap-2">
              <span className="font-medium">{e.code}</span>
              {href !== '#' && <a href={href} target="_blank" rel="noopener noreferrer" aria-label="ลิงก์">🔗</a>}
              <span className="ml-auto rounded-full px-2 py-0.5 text-xs" style={{ background: sw.bg, color: sw.fg }}>{sw.label}</span>
            </div>
            <div className="text-xs text-muted-foreground">{meta}</div>
            {e.note && <p className="rounded-md bg-muted/50 px-2 py-1 text-muted-foreground">{e.note}</p>}
            {actionsOf(e)}
          </article>
        )
      })}
    </div>
  )

  const table = (label: string, list: ScheduleEntry[]) => (
    <div className="hidden overflow-x-auto rounded-lg border bg-card sm:block">
      <table aria-label={label} className="w-full text-sm">
        <thead className="text-left text-xs text-muted-foreground">
          <tr>
            {['วันที่เปิด', 'นับถอยหลัง', 'เรื่อง', 'คนทำ', 'สถานะ', 'หมายเหตุ'].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}
            <th className="px-3 py-2 font-medium"><span className="sr-only">จัดการ</span></th>
          </tr>
        </thead>
        <tbody>
          {list.map((e) => {
            const sw = SCHEDULE_STATUS[e.status]
            const href = e.link ? safeUrl(e.link) : '#'
            return (
              <tr key={e.id} className="border-t align-top">
                <td className="px-3 py-2">{dateCell(e)}</td>
                <td className="px-3 py-2">{countdownCell(e)}</td>
                <td className="px-3 py-2 font-medium">
                  <span data-testid="code">{e.code}</span>
                  {href !== '#' && <a href={href} target="_blank" rel="noopener noreferrer" aria-label="ลิงก์" className="ml-1.5">🔗</a>}
                </td>
                <td className="px-3 py-2">{nameOf(e.personId) || '—'}</td>
                <td className="px-3 py-2">
                  <span className="rounded-full px-2 py-0.5 text-xs" style={{ background: sw.bg, color: sw.fg }}>{sw.label}</span>
                </td>
                <td className="px-3 py-2 text-muted-foreground">{e.note || '—'}</td>
                <td className="px-3 py-2">
                  {actionsOf(e)}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )

  return (
    <div className="grid gap-4">
      <div className="grid gap-2">
        {canAdd && (
          <div>
            <Button onClick={() => setDlg({ kind: 'form', entry: null })}>+ เพิ่มกำหนดการ</Button>
          </div>
        )}
        <SerialBar canAdd={canAdd} onPick={(code) => setDlg({ kind: 'form', entry: null, code })} />
      </div>

      {entries.length === 0 ? (
        <p className="py-8 text-center text-muted-foreground">ยังไม่มีกำหนดการเปิดเรื่อง{canAdd ? ' — กดปุ่ม "+ เพิ่มกำหนดการ" เพื่อวางแผนล่วงหน้า' : ''}</p>
      ) : (
        <>
          <section className="grid gap-2">
            <h2 className="text-sm font-semibold">📅 กำลังจะเปิด</h2>
            {upcoming.length === 0 ? <p className="text-muted-foreground">ไม่มีเรื่องที่รอเปิด</p> : <>{cards('sched-cards-upcoming', upcoming)}{table('กำลังจะเปิด', upcoming)}</>}
          </section>
          {opened.length > 0 && (
            <section className="grid gap-2">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold">✅ เปิดแล้ว</h2>
                {!showAllOpened && hidden > 0 && <Button type="button" size="sm" variant="ghost" onClick={() => setShowAllOpened(true)}>ดูทั้งหมด (+{hidden})</Button>}
                {showAllOpened && <Button type="button" size="sm" variant="ghost" onClick={() => setShowAllOpened(false)}>ซ่อนที่เก่ากว่า 14 วัน</Button>}
              </div>
              {shownOpened.length > 0 && <>{cards('sched-cards-opened', shownOpened)}{table('เปิดแล้ว', shownOpened)}</>}
            </section>
          )}
        </>
      )}

      {dlg?.kind === 'form' && canAdd && <ScheduleDialog entry={dlg.entry} initialCode={dlg.code} onClose={() => setDlg(null)} />}
      {dlg?.kind === 'send' && (
        <NewStoryDialog card={null} fromScheduleId={dlg.entry.id} initial={sendInitial(dlg.entry)} title="เพิ่มเรื่องเปิดใหม่ (จากกำหนดการ)" onClose={() => setDlg(null)} />
      )}
    </div>
  )
}
