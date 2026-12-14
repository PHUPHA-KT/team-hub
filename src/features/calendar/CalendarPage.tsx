import { useRef, useState } from 'react'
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
import { DAY_ORDER, isPaused, thaiDateLabel } from '@/lib/work/time'
import { dayLabel, planMove } from './moveRules'
import { useCalendarDrag, type ChipRef } from './useCalendarDrag'

export function CalendarPage() {
  const { data: me } = useMe()
  const { isLoaded } = usePrefs()
  if (!me || !isLoaded) return null
  return <CalendarView me={me} />
}

const UNASSIGNED = ''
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

  const [selected, setSelected] = useState<ChipRef | null>(null)
  const [editId, setEditId] = useState<string | null>(null)
  const [promoteAt, setPromoteAt] = useState<{ card: NewStory; personId: string; day: DayName } | null>(null)
  const [ask, setAsk] = useState<ReassignAsk | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)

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

  const renderChip = (s: Story, day: DayName, prefix = '') => {
    const movable = canMove(s)
    const paused = isPaused(s.pauseUntil)
    const multi = itemDays(s).length > 1
    const byDate = s.monthDates.length > 0 && itemDays(s).includes('ตามวันที่')
    const pend = Object.entries(pendingEpsByPerson(s)).filter(([pid]) => pid !== s.personId)
    const isSel = selected?.id === s.id && selected.day === day
    const title = movable
      ? `ลากหรือคลิกเพื่อย้ายวัน/ย้ายคน${multi ? ' (ย้ายเฉพาะวันนี้)' : ''} · ดับเบิลคลิกเพื่อแก้ไข${paused && s.pauseUntil ? ` · พักถึง ${thaiDateLabel(s.pauseUntil)}` : ''}`
      : undefined
    return (
      <div
        key={`${s.id}:${day}`}
        data-testid={`chip-${s.id}-${day}`}
        data-chip-id={s.id}
        data-chip-day={day}
        data-draggable={movable ? 'true' : undefined}
        title={title}
        onDoubleClick={movable ? () => setEditId(s.id) : undefined}
        className={`rounded-md border px-2 py-1 text-xs select-none [-webkit-touch-callout:none] ${movable ? 'cursor-grab bg-card hover:border-primary' : 'bg-muted'} ${isSel ? 'ring-2 ring-primary' : ''}`}
      >
        <span>{prefix}{paused ? '⏸ ' : ''}{chipText(s)}</span>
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

  const renderCard = (pid: string, label: string, items: Story[], dropTarget: boolean) => {
    const color = pid ? colorOf(pid) : PERSON_UNASSIGNED
    return (
      <section key={pid || 'none'} className="overflow-hidden rounded-lg border border-border bg-card">
        <header className="px-3 py-1.5 text-sm font-semibold" style={{ background: color.bg, color: color.fg }}>
          {label} ({items.length} เรื่อง · {items.reduce((n, s) => n + weekEpCount(s), 0)} ตอน/สัปดาห์)
        </header>
        <table className="w-full table-fixed text-sm">
          <tbody>
            {DAY_ORDER.map((day) => {
              const here = items.filter((s) => itemDays(s).includes(day))
              return (
                <tr key={day} className="border-t border-border align-top">
                  <th scope="row" className="w-24 px-2 py-1 text-left text-xs font-medium text-muted-foreground">{dayLabel(day)}</th>
                  <td
                    data-testid={dropTarget ? `cell-${pid}-${day}` : undefined}
                    data-cell-person={dropTarget ? pid : undefined}
                    data-cell-day={dropTarget ? day : undefined}
                    className={`min-h-8 p-1 ${selected && dropTarget ? 'cursor-pointer hover:bg-primary/10' : ''}`}
                  >
                    <div className="grid gap-1">
                      {here.length === 0 ? <span className="text-muted-foreground">-</span> : here.map((s) => renderChip(s, day))}
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </section>
    )
  }

  const editStory = editId ? fetched.find((s) => s.id === editId) : undefined
  const leadable = teams.filter((t) => isLeadOf(me, t.id))
  const own = ask ? ask.story.backlog.filter((e) => epOwner(ask.story, e) === ask.story.personId) : []

  return (
    <div className="grid gap-4" ref={rootRef}>
      <p className="text-sm text-muted-foreground">
        ลากเรื่องไปวางช่องอื่น หรือคลิกเรื่องแล้วคลิกช่องที่จะย้ายไป (Esc ยกเลิก) · ดับเบิลคลิกเพื่อแก้ไข · มือถือแตะค้างแล้วลาก (ไม่รวมเรื่องที่ดรอป)
      </p>
      <div className="flex flex-wrap gap-2 text-xs">
        <span className="rounded-full border border-border px-2 py-0.5">เรื่อง ×3/สัปดาห์ ลงหลายวันต่อสัปดาห์</span>
        <span className="rounded-full border border-border px-2 py-0.5">เรื่อง 📅 8·18·28 ลงตามวันที่ของเดือน</span>
      </div>

      {(tray.length > 0 || newTray.length > 0) && (
        <section className="grid gap-2 rounded-lg border border-dashed border-border p-3">
          <p className="text-sm font-medium">🆕 เรื่องเปิดใหม่{tray.length > 0 && ' · ❔ ยังไม่ระบุคนทำ'} <span className="font-normal text-muted-foreground">ลากไปวางช่องคน × วัน เพื่อย้ายเข้างานประจำ · ดับเบิลคลิกงานประจำเพื่อแก้</span></p>
          <div className="flex flex-wrap gap-1">
            {newTray.map(renderNewChip)}
            {tray.map((s) => renderChip(s, itemDays(s)[0]!, '❔ '))}
          </div>
        </section>
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {members.map((m) => renderCard(m.personId, m.name, stories.filter((s) => s.personId === m.personId), true))}
        {unassignedCard.length > 0 && renderCard(UNASSIGNED, '❔ ยังไม่ระบุคนทำ', unassignedCard, false)}
      </div>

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
