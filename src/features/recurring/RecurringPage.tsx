import { useEffect, useRef, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useMe, type Me } from '@/features/auth/useMe'
import { usePrefs } from '@/features/shell/usePrefs'
import { useTeams } from '@/features/admin/teams/api'
import { useStatuses, useStories } from '@/features/work/api'
import type { DayName, Story } from '@/features/work/types'
import { BacklogDialog } from '@/features/work/components/BacklogDialog'
import { StoryRow } from '@/features/work/components/StoryRow'
import { isLeadOf } from '@/lib/permissions'
import { PERSON_COLORS, PERSON_UNASSIGNED } from '@/lib/work/colors'
import { filterStories, isEffectivelyDropped, itemDays, pendingEpsByPerson, weekEpCount } from '@/lib/work/stories'
import { DAY_ORDER, WEEKDAYS, isDateToday, workDay } from '@/lib/work/time'
import { StoryOverlays, useStoryActions, type Overlay } from './StoryOverlays'
import { RecurringFilters, filterToggleLabel, type FilterMember } from './RecurringFilters'
import { MissedStrip } from './MissedStrip'
import { SeasonStrip } from './SeasonStrip'
import { DayLinksBar } from './DayLinksBar'
import { StatsBar } from './StatsBar'
import { WorkloadCards } from './WorkloadCards'

export interface RecurringPageProps {
  onAddStory?: () => void
  onOpenBacklog?: (story: Story) => void
  onOpenMenu?: (story: Story, rowDay: DayName) => void
  renderExtra?: (story: Story, rowDay: DayName) => ReactNode
}

export function RecurringPage(props: RecurringPageProps) {
  const { data: me } = useMe()
  const { isLoaded } = usePrefs()
  // The initial day filter depends on the saved auto_today, so wait for it.
  if (!me || !isLoaded) return null
  return <RecurringView me={me} {...props} />
}

type DayFilter = DayName | 'ทั้งหมด'

function dedupe(members: { personId: string; name: string }[]): FilterMember[] {
  const seen = new Set<string>()
  return members.filter((m) => !seen.has(m.personId) && seen.add(m.personId))
}

function rowDaysOf(s: Story, dayFilter: DayFilter, showDropped: boolean, today: DayName): DayName[] {
  const days = itemDays(s)
  if (showDropped || dayFilter === 'ทั้งหมด') return days
  const hit = days.filter((d) => d === dayFilter)
  if (hit.length > 0) return hit
  return dayFilter === today && isDateToday(s) ? ['ตามวันที่'] : []
}

function RecurringView({ me, onAddStory, onOpenBacklog, onOpenMenu, renderExtra }: { me: Me } & RecurringPageProps) {
  const { prefs, setPrefs } = usePrefs()
  const { data: teams = [] } = useTeams()
  const viewTeamId = prefs.viewTeamId
  const { data: fetched = [] } = useStories(viewTeamId)
  const { data: statuses = {} } = useStatuses()

  const [, setTick] = useState(0)
  const today = workDay().weekday
  const [dayFilter, setDayFilterState] = useState<DayFilter>(prefs.autoToday ? today : 'ทั้งหมด')
  const [personFilter, setPersonFilter] = useState('ทั้งหมด')
  const [backlogStoryId, setBacklogStoryId] = useState<string | null>(null)
  const [showDropped, setShowDropped] = useState(false)
  const [showOnlyPending, setShowOnlyPending] = useState(false)
  const [overlay, setOverlay] = useState<Overlay | null>(null)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')

  // Auto-today: follow the work-day rollover only while the filter is still the one auto-today set.
  const lastAutoDay = useRef<DayName | null>(prefs.autoToday ? today : null)
  const dayRef = useRef(dayFilter)
  const autoRef = useRef(prefs.autoToday)
  useEffect(() => {
    dayRef.current = dayFilter
    autoRef.current = prefs.autoToday
  }, [dayFilter, prefs.autoToday])
  useEffect(() => {
    const id = setInterval(() => {
      const t = workDay().weekday
      if (autoRef.current && lastAutoDay.current !== null && dayRef.current === lastAutoDay.current && t !== lastAutoDay.current) {
        lastAutoDay.current = t
        setDayFilterState(t)
      }
      setTick((n) => n + 1) // re-read workDay() for the 📍 marker
    }, 60_000)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    const id = setTimeout(() => setSearch(searchInput), 150)
    return () => clearTimeout(id)
  }, [searchInput])

  const seeAll = me.isAdmin || me.isBackup
  const myTeamIds = me.teams.map((t) => t.teamId)
  const stories = viewTeamId || seeAll ? fetched : fetched.filter((s) => myTeamIds.includes(s.teamId))
  const scopeTeams = teams.filter((t) => (viewTeamId ? t.id === viewTeamId : seeAll || myTeamIds.includes(t.id)))
  const scopeMembers = dedupe(scopeTeams.flatMap((t) => t.members))
  const colorIndex = new Map(dedupe(teams.flatMap((t) => t.members)).map((m, i) => [m.personId, i]))
  const nameMap = new Map(teams.flatMap((t) => [...t.helpers, ...t.members]).map((m) => [m.personId, m.name]))
  const nameOf = (personId: string | null) => (personId ? nameMap.get(personId) ?? '' : '')
  const openBacklog = onOpenBacklog ?? ((s: Story) => setBacklogStoryId(s.id))
  const backlogStory = backlogStoryId ? fetched.find((s) => s.id === backlogStoryId) : undefined
  const teamNameOf = (personId: string) => scopeTeams.find((t) => t.members.some((m) => m.personId === personId))?.name

  const myPersonId = me.person?.id
  const myPendingTotal = myPersonId ? stories.reduce((n, s) => n + (pendingEpsByPerson(s)[myPersonId] ?? 0), 0) : 0

  const resetPending = () => setShowOnlyPending(false)
  const setDay = (d: DayFilter) => { setDayFilterState(d); resetPending() }
  const setPerson = (p: string) => { setPersonFilter(p); resetPending() }

  function showPending() {
    setPersonFilter('ทั้งหมด')
    setDayFilterState('ทั้งหมด')
    setShowDropped(false)
    setShowOnlyPending(true)
    window.scrollTo?.({ top: 0 })
  }

  function undropped(s: Story) {
    const first = s.days[0]
    setShowDropped(false)
    setShowOnlyPending(false)
    setDayFilterState(first && (WEEKDAYS as readonly string[]).includes(first) ? first : 'ทั้งหมด')
    lastAutoDay.current = null
    setPersonFilter('ทั้งหมด')
  }
  const actions = useStoryActions({ nameOf, onUndropped: undropped, setOverlay })

  function toggleAuto() {
    const on = !prefs.autoToday
    void setPrefs({ autoToday: on }).catch(() => toast.error('บันทึกการตั้งค่าไม่สำเร็จ'))
    if (on) {
      lastAutoDay.current = today
      setDayFilterState(today)
      resetPending()
      toast.success('เปิดเว็บแล้วจะกรองมาที่วันนี้อัตโนมัติ (เปลี่ยนวันตอน 1 ทุ่ม)')
    } else {
      lastAutoDay.current = null
      toast.success('ปิดการกรองวันนี้อัตโนมัติแล้ว')
    }
  }

  function myPending() {
    if (!myPersonId) return
    if (showOnlyPending && personFilter === myPersonId) return resetPending()
    setPersonFilter(myPersonId)
    setDayFilterState('ทั้งหมด')
    setShowDropped(false)
    setShowOnlyPending(true)
  }

  const filtered = filterStories(stories, { teamId: viewTeamId, dayFilter, personFilter, showDropped, showOnlyPending, search })

  const groups = [...scopeMembers.map((m) => m.personId), ''].map((pid) => {
    const items = filtered.filter((s) => (pid ? s.personId === pid : !scopeMembers.some((m) => m.personId === s.personId)))
    const rows = items
      .flatMap((s) => rowDaysOf(s, dayFilter, showDropped, today).map((rowDay) => ({ s, rowDay })))
      .sort((a, b) => DAY_ORDER.indexOf(a.rowDay) - DAY_ORDER.indexOf(b.rowDay))
    return { pid, items, rows }
  }).filter((g) => g.items.length > 0)

  const canAdd = !me.isBackup && (me.isAdmin || me.teams.some((t) => t.role === 'lead'))
  const multiTeam = scopeTeams.length > 1

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-sm">
          <Input value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="ค้นหารหัสหรือชื่อเรื่อง..." aria-label="ค้นหา" className="pr-8" />
          {searchInput && (
            <button type="button" aria-label="ล้างคำค้น" title="ล้างคำค้น" className="absolute inset-y-0 right-2 text-muted-foreground" onClick={() => setSearchInput('')}>
              ✕
            </button>
          )}
        </div>
        {canAdd && <Button onClick={onAddStory ?? (() => setOverlay({ kind: 'add' }))}>+ เพิ่มเรื่อง</Button>}
      </div>

      <DayLinksBar me={me} />

      <StatsBar stories={stories} statuses={statuses} onShowPending={showPending} />

      {!showDropped && (
        <>
          <MissedStrip
            stories={stories}
            statuses={statuses}
            personId={personFilter === 'ทั้งหมด' ? undefined : personFilter}
            nameOf={nameOf}
            readOnly={me.isBackup}
          />
          <SeasonStrip
            stories={stories}
            personFilter={personFilter}
            memberIds={scopeMembers.map((m) => m.personId)}
            nameOf={nameOf}
            canCheck={(s) => !me.isBackup && (me.isAdmin || me.teams.some((t) => t.teamId === s.teamId))}
            canEdit={(s) => !me.isBackup && isLeadOf(me, s.teamId)}
            onEdit={(s) => setOverlay({ kind: 'edit', storyId: s.id })}
          />
        </>
      )}

      <Button type="button" variant="outline" className="justify-start md:hidden" aria-expanded={filtersOpen} onClick={() => setFiltersOpen((v) => !v)}>
        {filterToggleLabel({
          open: filtersOpen,
          dayFilter,
          personName: scopeMembers.find((m) => m.personId === personFilter)?.name,
          showOnlyPending,
          showDropped,
        })}
      </Button>
      <div className={filtersOpen ? 'grid gap-4' : 'hidden gap-4 md:grid'}>
        <WorkloadCards stories={stories} members={scopeMembers} myPersonId={myPersonId} personFilter={personFilter} onPick={setPerson} />
        <RecurringFilters
          myPerson={me.person}
          myPendingTotal={myPendingTotal}
          today={today}
          autoToday={prefs.autoToday}
          dayFilter={dayFilter}
          personFilter={personFilter}
          showDropped={showDropped}
          showOnlyPending={showOnlyPending}
          members={scopeMembers}
          onMyWork={() => me.person && setPerson(me.person.id)}
          onMyPending={myPending}
          onToggleDropped={() => { setShowDropped((v) => !v); resetPending() }}
          onToggleAuto={toggleAuto}
          onDay={setDay}
          onPerson={setPerson}
        />
      </div>

      {groups.length === 0 ? (
        <p className="py-8 text-center text-muted-foreground">{showDropped ? 'ยังไม่มีเรื่องที่ดรอป/จบซีซั่น' : 'ไม่พบเรื่องที่ตรงกับตัวกรอง'}</p>
      ) : (
        groups.map((g) => {
          const member = scopeMembers.find((m) => m.personId === g.pid)
          const color = g.pid ? PERSON_COLORS[(colorIndex.get(g.pid) ?? 0) % PERSON_COLORS.length]! : PERSON_UNASSIGNED
          const team = g.pid && multiTeam ? teamNameOf(g.pid) : undefined
          return (
            <section key={g.pid || 'none'} className="overflow-hidden rounded-lg border border-border">
              <header className="flex items-center justify-between px-3 py-1.5 text-sm font-semibold" style={{ background: color.bg, color: color.fg }}>
                <span>{member ? member.name : 'ยังไม่ระบุคนทำ'}{team ? ` · ${team}` : ''}</span>
                <span className="text-xs font-normal">{g.items.length} เรื่อง · {g.items.reduce((n, s) => n + weekEpCount(s), 0)} ตอน/สัปดาห์</span>
              </header>
              {g.rows.map(({ s, rowDay }) => (
                <StoryRow
                  key={`${s.id}:${rowDay}`}
                  story={s}
                  rowDay={rowDay}
                  statuses={statuses}
                  me={me}
                  canLead={!me.isBackup && isLeadOf(me, s.teamId)}
                  onOpenBacklog={openBacklog}
                  nameOf={nameOf}
                  onOpenMenu={onOpenMenu ?? ((st) => setOverlay({ kind: 'menu', storyId: st.id }))}
                  droppedMode={showDropped && isEffectivelyDropped(s)}
                  onUndrop={(st) => void actions.undrop(st)}
                  onEdit={(st) => setOverlay({ kind: 'edit', storyId: st.id })}
                  onDelete={(st) => void actions.remove(st)}
                  onChangeDrop={(st) => setOverlay({ kind: 'change', storyId: st.id })}
                  extra={renderExtra?.(s, rowDay)}
                />
              ))}
            </section>
          )
        })
      )}
      {!me.isBackup && (
        <StoryOverlays
          me={me}
          teams={teams}
          stories={fetched}
          overlay={overlay}
          setOverlay={setOverlay}
          defaultTeamId={viewTeamId}
          nameOf={nameOf}
          onUndropped={undropped}
        />
      )}
      {backlogStory && !me.isBackup && <BacklogDialog story={backlogStory} nameOf={nameOf} onClose={() => setBacklogStoryId(null)} />}
    </div>
  )
}
