import { useCallback, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useMe, type Me } from '@/features/auth/useMe'
import { usePrefs } from '@/features/shell/usePrefs'
import { useTeams, type Team } from '@/features/admin/teams/api'
import { useNewStories, useNewStoryTray, useSchedule } from '@/features/newstory/api'
import { buildPromote } from '@/features/newstory/promote'
import type { NewStory } from '@/features/newstory/types'
import { reassignStory, setStatus, useStatuses, useStories } from '@/features/work/api'
import type { DayName, Story } from '@/features/work/types'
import { useConfirm } from '@/features/work/components/ConfirmDialog'
import { ReassignDialog } from '@/features/work/components/ReassignDialog'
import { StoryDialog } from '@/features/work/components/StoryDialog'
import { useUndo } from '@/features/work/undo'
import { isLeadOf } from '@/lib/permissions'
import { PERSON_COLORS, PERSON_UNASSIGNED } from '@/lib/work/colors'
import { epLabel } from '@/lib/work/episodes'
import { displayName, epOwner, isEffectivelyDropped, itemDays, pendingEpsByPerson, weekEpCount } from '@/lib/work/stories'
import { DAY_ORDER, WEEKDAYS, isPaused, thaiDateLabel, workDay } from '@/lib/work/time'
import { dayLabel, planMove } from './moveRules'
import { ExportMenu, ExportSurface } from './CalendarExport'
import { exportFileName, exportHeader, type ExportKind } from './exportNames'
import { NoteTip, useNoteTip } from './NoteTip'
import { useCalendarDrag, type ChipRef } from './useCalendarDrag'

export function CalendarPage() {
  const { data: me } = useMe()
  const { isLoaded } = usePrefs()
  if (!me || !isLoaded) return null
  return <CalendarView me={me} />
}

const UNASSIGNED = ''
const MODE_KEY = 'teamhub.calendar.mode'
type Mode = 'team' | 'mine'
const SHORT_DAY: Partial<Record<DayName, string>> = {
  จันทร์: 'จ', อังคาร: 'อ', พุธ: 'พ', พฤหัสบดี: 'พฤ', ศุกร์: 'ศ', เสาร์: 'ส', อาทิตย์: 'อา',
}
const GRID_DAYS = DAY_ORDER.filter((d) => d !== 'จบแล้ว')
const shortDay = (d: DayName) => SHORT_DAY[d] ?? d

function readMode(): Mode {
  try {
    return localStorage.getItem(MODE_KEY) === 'mine' ? 'mine' : 'team'
  } catch {
    return 'team'
  }
}
/** Amber, because red already marks a story with pending episodes. */
const NOTE_FRAME = 'border-amber-500'
const NEW_PREFIX = 'new:'
const nameOfStory = (s: Story) => displayName(s) || s.code
const chipText = (s: Story) => (s.code ? `${s.code}-${displayName(s)}` : displayName(s))

interface ReassignAsk {
  story: Story
  newName: string
  resolve: (keepOld: boolean | null) => void
}

function CalendarView({ me }: { me: Me }) {
  const { prefs } = usePrefs()
  const { data: teams = [] } = useTeams()
  const viewTeamId = prefs.viewTeamId
  const { data: fetched = [] } = useStories(viewTeamId)
  const { data: statuses = {} } = useStatuses()
  const { data: trayItems = [] } = useNewStoryTray()
  const { data: newCards = [] } = useNewStories()
  const { data: schedule = [] } = useSchedule()
  const confirm = useConfirm()
  const undo = useUndo()
  const { tip, handlers: noteHandlers } = useNoteTip()

  const [selected, setSelected] = useState<ChipRef | null>(null)
  const [editId, setEditId] = useState<string | null>(null)
  const [promoteAt, setPromoteAt] = useState<{ card: NewStory; personId: string; day: DayName } | null>(null)
  const [ask, setAsk] = useState<ReassignAsk | null>(null)
  const [exporting, setExporting] = useState<ExportKind | null>(null)
  const exportDone = useCallback(() => setExporting(null), [])
  const [storedMode, setStoredMode] = useState<Mode>(readMode)
  const rootRef = useRef<HTMLDivElement>(null)
  const mode: Mode = me.person ? storedMode : 'team'
  function chooseMode(m: Mode) {
    setStoredMode(m)
    try {
      localStorage.setItem(MODE_KEY, m)
    } catch {
      /* storage unavailable: the choice just won't persist */
    }
  }

  const seeAll = me.isAdmin || me.isBackup
  const myTeamIds = me.teams.map((t) => t.teamId)
  const scopeTeams = teams.filter((t) => (viewTeamId ? t.id === viewTeamId : seeAll || myTeamIds.includes(t.id)))
  const stories = (viewTeamId || seeAll ? fetched : fetched.filter((s) => myTeamIds.includes(s.teamId))).filter((s) => !isEffectivelyDropped(s))
  const seen = new Set<string>()
  const members = scopeTeams.flatMap((t) => t.members).filter((m) => !seen.has(m.personId) && seen.add(m.personId))
  const allMembers = teams.flatMap((t) => t.members)
  const nameOf = (pid: string | null) => (pid ? allMembers.find((m) => m.personId === pid)?.name ?? '' : '')
  const colorOf = (pid: string) => PERSON_COLORS[allMembers.filter((m, i, a) => a.findIndex((x) => x.personId === m.personId) === i).findIndex((m) => m.personId === pid) % PERSON_COLORS.length] ?? PERSON_UNASSIGNED

  const canMove = (s: Story) => !me.isBackup && isLeadOf(me, s.teamId)
  const memberIds = new Set(members.map((m) => m.personId))
  const unowned = stories.filter((s) => !s.personId || !memberIds.has(s.personId))
  const tray = unowned.filter((s) => !s.code.startsWith('0-'))
  const unassignedCard = unowned.filter((s) => s.code.startsWith('0-'))

  /** The team a person belongs to: the story's own team first, then one the user leads. */
  function teamOfPerson(pid: string, story: { teamId: string }): Team | undefined {
    const mine = teams.filter((t) => t.members.some((m) => m.personId === pid))
    return mine.find((t) => t.id === story.teamId) ?? mine.find((t) => isLeadOf(me, t.id)) ?? mine[0]
  }

  function askReassign(story: Story, newName: string): Promise<boolean | null> {
    return new Promise((resolve) => setAsk({ story, newName, resolve }))
  }
  function answer(v: boolean | null) {
    ask?.resolve(v)
    setAsk(null)
  }

  // Backup and plain members never see promote chips; the server enforces the same.
  const newTray = me.isBackup ? [] : trayItems.filter((i) => isLeadOf(me, i.teamId))

  function dropNew(chip: ChipRef, personId: string, day: DayName) {
    if (day === 'จบแล้ว') return void toast.error('วางในช่อง "จบแล้ว" ไม่ได้ — เลือกวันที่ลง')
    const card = newCards.find((c) => c.id === chip.id.slice(NEW_PREFIX.length))
    if (card) setPromoteAt({ card, personId, day })
  }

  async function moveStory(chip: ChipRef, toPersonId: string, toDay: DayName) {
    if (chip.id.startsWith(NEW_PREFIX)) return dropNew(chip, toPersonId, toDay)
    const story = stories.find((s) => s.id === chip.id)
    if (!story || !canMove(story)) return
    const toTeamId = teamOfPerson(toPersonId, story)?.id ?? story.teamId
    if (toTeamId !== story.teamId && !isLeadOf(me, toTeamId)) return void toast.error('เฉพาะหัวหน้าทีม')

    const plan = planMove(story, toPersonId, toDay, chip.day)
    if (plan.kind === 'noop') return
    if (plan.kind === 'error') return void toast.error(plan.toast)

    let days: DayName[]
    let carry: { from: string; to: string } | undefined
    if (plan.kind === 'confirmCollapse') {
      const ok = await confirm({
        title: `เปลี่ยนเป็น ${plan.day}`,
        message: `เปลี่ยนทั้งเรื่อง "${nameOfStory(story)}" เป็น "${plan.day}"?\n(เอาทุกวันออก: ${itemDays(story).join(', ')})`,
      })
      if (!ok) return
      days = [plan.day]
    } else {
      days = plan.days
      carry = plan.statusCarry
    }

    // Ref §5: the old owner's own backlog needs an answer before the owner changes.
    let keepOld = false
    const own = story.backlog.filter((e) => epOwner(story, e) === story.personId)
    if (toPersonId !== story.personId && story.personId && own.length > 0) {
      const choice = await askReassign(story, nameOf(toPersonId))
      if (choice === null) return
      keepOld = choice
    }

    const before = { personId: story.personId, teamId: story.teamId, days: story.days }
    if (!(await reassignStory(story.id, { personId: toPersonId, teamId: toTeamId, days, keepOldOwnerEps: keepOld }))) return

    const prevStatus = carry ? statuses[story.id]?.[carry.from] : undefined
    const carried = carry && prevStatus ? carry : undefined
    if (carried && prevStatus) {
      // Only clear the old key once the new one is stored (R1: pending deletes without the days check).
      if (await setStatus(story.id, carried.to, prevStatus)) await setStatus(story.id, carried.from, 'pending')
    }

    undo.offer(`ย้าย "${nameOfStory(story)}" → ${nameOf(toPersonId)} · ${dayLabel(toDay)}`, async () => {
      if (!(await reassignStory(story.id, { ...before, keepOldOwnerEps: false }))) return false
      if (carried && prevStatus) {
        if (await setStatus(story.id, carried.from, prevStatus)) await setStatus(story.id, carried.to, 'pending')
      }
      return true
    })
  }

  useCalendarDrag({ rootRef, selected, onSelect: setSelected, onDrop: (c, p, d) => void moveStory(c, p, d) })

  const renderChip = (s: Story, day: DayName, prefix = '', ex = false) => {
    const movable = canMove(s)
    const paused = isPaused(s.pauseUntil)
    const multi = itemDays(s).length > 1
    const byDate = s.monthDates.length > 0 && itemDays(s).includes('ตามวันที่')
    const pend = Object.entries(pendingEpsByPerson(s)).filter(([pid]) => pid !== s.personId)
    const isSel = !ex && selected?.id === s.id && selected.day === day
    const done = statuses[s.id]?.[day] === 'done'
    const cue = done ? 'border-l-[3px] border-l-emerald-500' : s.backlog.length > 0 ? 'border-l-[3px] border-l-destructive' : ''
    const title = movable
      ? `ลากหรือคลิกเพื่อย้ายวัน/ย้ายคน${multi ? ' (ย้ายเฉพาะวันนี้)' : ''} · ดับเบิลคลิกเพื่อแก้ไข${paused && s.pauseUntil ? ` · พักถึง ${thaiDateLabel(s.pauseUntil)}` : ''}`
      : chipText(s)
    // The export copy is static: no test ids / data-chip-* (the drag hook would pick them up), no handlers, no clamping.
    const live = ex
      ? {}
      : { 'data-testid': `chip-${s.id}-${day}`, 'data-chip-id': s.id, 'data-chip-day': day, 'data-draggable': movable ? 'true' : undefined, title: s.note ? undefined : title, onDoubleClick: movable ? () => setEditId(s.id) : undefined, ...(s.note && noteHandlers(s.id)) }
    return (
      <div
        key={`${s.id}:${day}`}
        {...live}
        className={`${ex ? '' : 'line-clamp-2'} break-all rounded-md border px-2 py-1 text-xs select-none [-webkit-touch-callout:none] ${s.note ? NOTE_FRAME : ''} ${cue} ${movable && !ex ? `cursor-grab bg-card ${s.note ? '' : 'hover:border-primary'}` : ex ? 'bg-card' : 'bg-muted'} ${isSel ? 'ring-2 ring-primary' : ''}`}
      >
        <span>{prefix}{s.note && '📝 '}{paused ? '⏸ ' : ''}{chipText(s)}</span>
        {multi && <span className="ml-1 text-muted-foreground">×{weekEpCount(s)}/สัปดาห์</span>}
        {byDate && <span className="ml-1 text-muted-foreground">📅 {s.monthDates.join('·')}</span>}
        {s.backlog.length > 0 && (
          <span className="ml-1 text-destructive">
            (ค้าง {s.backlog.length}{pend.length > 0 ? ` · ${pend.map(([pid, n]) => `${nameOf(pid)} ${n}`).join(', ')}` : ''})
          </span>
        )}
      </div>
    )
  }

  const renderNewChip = (i: (typeof newTray)[number]) => {
    const day = i.days[0] ?? 'ไม่ระบุวัน'
    const id = `${NEW_PREFIX}${i.id}`
    const isSel = selected?.id === id
    return (
      <div
        key={id}
        data-testid={`newchip-${i.id}`}
        data-chip-id={id}
        data-chip-day={day}
        data-draggable="true"
        title="ลากไปวางช่องคน × วัน"
        className={`cursor-grab rounded-md border bg-card px-2 py-1 text-xs select-none hover:border-primary [-webkit-touch-callout:none] ${isSel ? 'ring-2 ring-primary' : ''}`}
      >
        {i.code || '(ไม่มีรหัส)'}
        {i.teamName && members.length > 0 && scopeTeams.length > 1 && <span className="ml-1 text-muted-foreground">{i.teamName}</span>}
      </div>
    )
  }

  const today = workDay().weekday
  const usesDay = (d: DayName) => stories.some((s) => itemDays(s).includes(d))
  const gridDays = GRID_DAYS.filter((d) => (d !== 'ตามวันที่' && d !== 'ไม่ระบุวัน') || usesDay(d))
  const rows = [
    ...members.map((m) => ({ pid: m.personId, label: m.name, items: stories.filter((s) => s.personId === m.personId), dropTarget: true })),
    ...(unassignedCard.length > 0 ? [{ pid: UNASSIGNED, label: '❔ ยังไม่ระบุคนทำ', items: unassignedCard, dropTarget: false }] : []),
  ]
  const cols = {
    gridTemplateColumns: `minmax(8rem,10rem) repeat(${gridDays.length}, minmax(0,1fr))`,
    // Columns share the page width; below this the grid scrolls sideways instead of squeezing chips.
    minWidth: `${8 + gridDays.length * 5.5}rem`,
  }
  const todayTint = (d: DayName) => (d === today ? 'bg-primary/5' : '')

  const renderTeamGrid = (ex = false) => {
    const stk = ex ? '' : 'sticky left-0 z-10'
    return (
    <div className={`${ex ? '' : 'overflow-x-auto'} rounded-lg border border-border bg-card`}>
      <div className="grid text-sm" style={ex ? { ...cols, minWidth: undefined } : cols} data-testid={ex ? undefined : 'team-grid'}>
        <div className={`${stk} border-b border-border bg-card px-3 py-2 text-xs font-medium text-muted-foreground`}>คน</div>
        {gridDays.map((d) => (
          <div
            key={d}
            data-testid={ex ? undefined : `head-${d}`}
            className={`border-b border-l border-border px-2 py-2 text-center text-xs font-semibold ${d === today ? 'bg-primary/10 text-primary' : 'text-muted-foreground'}`}
          >
            {d === today ? `${shortDay(d)} (วันนี้)` : shortDay(d)}
          </div>
        ))}
        {rows.map(({ pid, label, items, dropTarget }, i) => {
          const color = pid ? colorOf(pid) : PERSON_UNASSIGNED
          // Alternate row shading plus a heavier divider so each person's row reads as one band.
          const band = i % 2 === 1
          const divider = 'border-b-2 border-b-foreground/25'
          const cellBg = (day: DayName) => (day === today ? (band ? 'bg-primary/10' : 'bg-primary/5') : band ? 'bg-muted/60' : '')
          return [
            <div key={`${pid || 'none'}:name`} className={`${stk} px-3 py-2 ${divider} ${band ? 'bg-muted' : 'bg-card'}`} style={{ borderLeft: `4px solid ${color.fg}` }}>
              <div className="truncate font-semibold">{label}</div>
              <div className="text-xs text-muted-foreground">{items.length} เรื่อง · {items.reduce((n, s) => n + weekEpCount(s), 0)} ตอน/สัปดาห์</div>
            </div>,
            ...gridDays.map((day) => {
              const here = items.filter((s) => itemDays(s).includes(day))
              return (
                <div
                  key={`${pid || 'none'}:${day}`}
                  data-testid={dropTarget && !ex ? `cell-${pid}-${day}` : undefined}
                  data-cell-person={dropTarget && !ex ? pid : undefined}
                  data-cell-day={dropTarget && !ex ? day : undefined}
                  className={`grid min-h-10 content-start gap-1 border-l border-border p-1 ${divider} ${cellBg(day)} ${!ex && selected && dropTarget ? 'cursor-pointer hover:bg-primary/10' : ''}`}
                >
                  {here.map((s) => renderChip(s, day, '', ex))}
                </div>
              )
            }),
          ]
        })}
        <div className={`${stk} bg-card px-3 py-2 text-xs font-semibold`}>รวม</div>
        {gridDays.map((day) => (
          <div key={day} data-testid={ex ? undefined : `total-${day}`} className={`border-l border-border px-2 py-2 text-center text-xs font-semibold ${todayTint(day)}`}>
            {rows.reduce((n, r) => n + r.items.filter((s) => itemDays(s).includes(day)).length, 0)}
          </div>
        ))}
      </div>
    </div>
    )
  }

  const mine = me.person ? stories.filter((s) => s.personId === me.person!.id) : []
  const renderMine = (ex = false) => {
    const ti = WEEKDAYS.indexOf(today)
    const order: DayName[] = [
      ...Array.from({ length: 7 }, (_, k) => WEEKDAYS[(ti + k) % 7]!),
      ...(['ตามวันที่', 'ไม่ระบุวัน'] as DayName[]).filter((d) => mine.some((s) => itemDays(s).includes(d))),
    ]
    return (
      <div className={`grid gap-3 ${ex ? 'grid-cols-4' : 'sm:grid-cols-2 xl:grid-cols-4'}`}>
        {order.map((day, k) => {
          const here = mine.filter((s) => itemDays(s).includes(day))
          const full = dayLabel(day)
          const title = k === 0 ? `วันนี้ · ${full}` : k === 1 ? `พรุ่งนี้ · ${full}` : full
          const isToday = k === 0
          const done = here.filter((s) => statuses[s.id]?.[day] === 'done').length
          return (
            <section key={day} data-testid={ex ? undefined : `mine-${day}`} className={`overflow-hidden rounded-lg border bg-card ${isToday ? 'border-primary' : 'border-border'}`}>
              <header className={`flex items-center justify-between gap-2 px-3 py-1.5 text-sm font-semibold ${isToday ? 'bg-primary/10' : ''}`}>
                <span>{title}</span>
                <span className="text-xs font-normal text-muted-foreground">
                  {here.length === 0 ? 'ว่าง' : isToday ? `${done}/${here.length} ทำแล้ว` : `${here.length} เรื่อง`}
                </span>
              </header>
              <div className="grid gap-1 p-2">
                {here.length === 0 && <span className="text-sm text-muted-foreground">ไม่มีงาน</span>}
                {here.map((s) => {
                  const isDone = statuses[s.id]?.[day] === 'done'
                  const dot = isDone ? 'bg-emerald-500' : s.backlog.length > 0 ? 'bg-destructive' : 'bg-muted-foreground/40'
                  return (
                    <div
                      key={s.id}
                      data-testid={ex ? undefined : `mine-row-${s.id}-${day}`}
                      onDoubleClick={!ex && canMove(s) ? () => setEditId(s.id) : undefined}
                      {...(!ex && s.note && noteHandlers(s.id))}
                      className={`flex items-center gap-2 text-sm ${s.note ? `rounded-md border px-1.5 py-0.5 ${NOTE_FRAME}` : ''}`}
                    >
                      <span className={`size-2 shrink-0 rounded-full ${dot}`} />
                      <span className={`min-w-0 flex-1 ${ex ? 'break-words' : 'truncate'}`} title={s.note ? undefined : `${s.code} ${nameOfStory(s)}`}>
                        {s.note && '📝 '}{isPaused(s.pauseUntil) && '⏸ '}{s.code} {displayName(s)}
                      </span>
                      {s.backlog.length > 0 && <span className="shrink-0 text-xs text-destructive">ค้าง {s.backlog.length}</span>}
                    </div>
                  )
                })}
              </div>
            </section>
          )
        })}
      </div>
    )
  }

  const tipStory = tip ? stories.find((s) => s.id === tip.id && s.note) : undefined
  const editStory = editId ? fetched.find((s) => s.id === editId) : undefined
  const leadable = teams.filter((t) => isLeadOf(me, t.id))
  const own = ask ? ask.story.backlog.filter((e) => epOwner(ask.story, e) === ask.story.personId) : []

  return (
    <div className="grid gap-4" ref={rootRef}>
      <div className="flex flex-wrap items-center gap-2">
        {me.person && (
          <div role="group" aria-label="มุมมองตารางงาน" className="inline-flex w-fit rounded-lg border border-border p-0.5 text-sm">
            {([['team', 'ทั้งทีม'], ['mine', 'ของฉัน']] as const).map(([m, label]) => (
              <button
                key={m}
                type="button"
                aria-pressed={mode === m}
                onClick={() => chooseMode(m)}
                className={`rounded-md px-3 py-1 ${mode === m ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'}`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        <ExportMenu canMine={!!me.person} onPick={setExporting} />
      </div>
      {mode === 'team' && <p className="text-sm text-muted-foreground">
        ลากเรื่องไปวางช่องอื่น หรือคลิกเรื่องแล้วคลิกช่องที่จะย้ายไป (Esc ยกเลิก) · ดับเบิลคลิกเพื่อแก้ไข · มือถือแตะค้างแล้วลาก (ไม่รวมเรื่องที่ดรอป)
      </p>}
      <div className="flex flex-wrap gap-2 text-xs">
        <span className="rounded-full border border-border px-2 py-0.5">เรื่อง ×3/สัปดาห์ ลงหลายวันต่อสัปดาห์</span>
        <span className="rounded-full border border-border px-2 py-0.5">เรื่อง 📅 8·18·28 ลงตามวันที่ของเดือน</span>
        <span className={`rounded-full border px-2 py-0.5 ${NOTE_FRAME}`}>📝 มีหมายเหตุ ชี้ค้างไว้ (มือถือแตะ) เพื่ออ่าน</span>
      </div>

      {mode === 'team' && (tray.length > 0 || newTray.length > 0) && (
        <section className="grid gap-2 rounded-lg border border-dashed border-border p-3">
          <p className="text-sm font-medium">🆕 เรื่องเปิดใหม่{tray.length > 0 && ' · ❔ ยังไม่ระบุคนทำ'} <span className="font-normal text-muted-foreground">ลากไปวางช่องคน × วัน เพื่อย้ายเข้างานประจำ · ดับเบิลคลิกงานประจำเพื่อแก้</span></p>
          <div className="flex flex-wrap gap-1">
            {newTray.map(renderNewChip)}
            {tray.map((s) => renderChip(s, itemDays(s)[0]!, '❔ '))}
          </div>
        </section>
      )}

      {mode === 'team' ? renderTeamGrid() : renderMine()}

      {tip && tipStory && <NoteTip anchor={tip.el} title={chipText(tipStory)} note={tipStory.note} />}
      {exporting && (
        <ExportSurface
          header={exportHeader({ teamName: viewTeamId ? teams.find((t) => t.id === viewTeamId)?.name : null, personName: exporting === 'mine' ? me.person?.name : null })}
          filename={exportFileName(exporting, me.person?.name)}
          width={exporting === 'team' ? Math.max(1100, 160 + gridDays.length * 150) : 1100}
          onDone={exportDone}
        >
          {exporting === 'team' ? renderTeamGrid(true) : renderMine(true)}
        </ExportSurface>
      )}
      {editStory && !me.isBackup && (
        <StoryDialog story={editStory} teams={leadable} defaultTeamId={editStory.teamId} onClose={() => setEditId(null)} />
      )}
      {promoteAt && !me.isBackup && (() => {
        const b = buildPromote(promoteAt.card, teams, me, schedule, { personId: promoteAt.personId, day: promoteAt.day, dayLabel: dayLabel(promoteAt.day) })
        return <StoryDialog story={null} teams={b.teams} defaultTeamId={b.defaultTeamId} promote={b.promote} onClose={() => setPromoteAt(null)} />
      })()}
      {ask && (
        <ReassignDialog
          storyLabel={nameOfStory(ask.story)}
          oldName={nameOf(ask.story.personId)}
          newName={ask.newName || 'ไม่ระบุคน'}
          epsLabel={own.map((e) => epLabel(e.ep)).join(', ')}
          count={own.length}
          onChoose={answer}
          onCancel={() => answer(null)}
        />
      )}
    </div>
  )
}
