import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useTeams } from '@/features/admin/teams/api'
import { useMe, type Me } from '@/features/auth/useMe'
import { usePrefs } from '@/features/shell/usePrefs'
import { useConfirm } from '@/features/work/components/ConfirmDialog'
import { TeamBadge } from '@/features/work/components/TeamBadge'
import { useUndo } from '@/features/work/undo'
import { isLeadOf } from '@/lib/permissions'
import { group, isFinished, progress } from '@/lib/newstory/progress'
import { cn } from '@/lib/utils'
import { StoryDialog } from '@/features/work/components/StoryDialog'
import { deleteNewStory, setTick, useNewStories, useSchedule } from './api'
import { HistoryDialog } from './HistoryDialog'
import { NewStoryCard } from './NewStoryCard'
import { NewStoryDialog } from './NewStoryDialog'
import { buildPromote } from './promote'
import { SplitDialog } from './SplitDialog'
import type { NewStory } from './types'

export function NewStoriesPage() {
  const { data: me } = useMe()
  const { isLoaded } = usePrefs()
  if (!me || !isLoaded) return null
  return <NewStoriesView me={me} />
}

type Dlg = { kind: 'promote'; card: NewStory } | { kind: 'form'; card: NewStory | null } | { kind: 'split'; card: NewStory } | { kind: 'history' } | null
const byNewest = (a: NewStory, b: NewStory) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0)

function NewStoriesView({ me }: { me: Me }) {
  const { prefs } = usePrefs()
  const { data: teams = [] } = useTeams()
  const { data: fetched = [] } = useNewStories()
  const { data: schedule = [] } = useSchedule()
  const undo = useUndo()
  const confirm = useConfirm()
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [mineOnly, setMineOnly] = useState(false)
  const [showDone, setShowDone] = useState(false)
  const [dlg, setDlg] = useState<Dlg>(null)
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set())
  const [now] = useState(() => new Date())

  useEffect(() => {
    const id = setTimeout(() => setSearch(searchInput), 150)
    return () => clearTimeout(id)
  }, [searchInput])

  const viewTeamId = prefs.viewTeamId
  const seeAll = me.isAdmin || me.isBackup
  const myTeamIds = me.teams.map((t) => t.teamId)
  // A helper sees the team's cards but is not one of the people who tick them.
  const myWorkTeamIds = me.teams.filter((t) => t.role !== 'helper').map((t) => t.teamId)
  const scoped = fetched.filter((c) => (viewTeamId ? c.teamId === viewTeamId : seeAll || myTeamIds.includes(c.teamId)))
  const scopeTeams = teams.filter((t) => (viewTeamId ? t.id === viewTeamId : seeAll || myTeamIds.includes(t.id)))
  const nameMap = new Map(teams.flatMap((t) => t.members).map((m) => [m.personId, m.name]))
  const nameOf = (id: string) => nameMap.get(id) ?? ''
  const membersOf = (c: NewStory) => teams.find((t) => t.id === c.teamId)?.members ?? []
  const myId = me.person?.id

  // Cards promoted and fully ticked are finished: they live on in history only.
  const active = scoped.filter((c) => c.deletedAt === null && !isFinished(c, membersOf(c).map((m) => m.personId)))
  const needle = search.trim().toLowerCase()
  const visible = active
    .filter((c) => !needle || c.code.toLowerCase().includes(needle))
    .filter((c) => !mineOnly || (myId !== undefined && membersOf(c).some((m) => m.personId === myId) && !(myId in c.ticks)))
    .sort(byNewest)
  const groupOf = (c: NewStory) => group(progress(membersOf(c).map((m) => m.personId), new Set(Object.keys(c.ticks))))
  const progressCards = visible.filter((c) => groupOf(c) === 'progress')
  const noneCards = visible.filter((c) => groupOf(c) === 'none')
  const doneCards = visible.filter((c) => groupOf(c) === 'done')

  const canAdd = !me.isBackup && (me.isAdmin || me.teams.some((t) => t.role === 'lead'))
  const multiTeam = !viewTeamId && scopeTeams.length > 1

  async function tick(c: NewStory, personId: string, on: boolean) {
    const key = `${c.id}:${personId}`
    if (pending.has(key)) return
    setPending((s) => new Set(s).add(key))
    let ok = false
    try {
      ok = await setTick(c.id, personId, on)
    } finally {
      setPending((s) => {
        const n = new Set(s)
        n.delete(key)
        return n
      })
    }
    if (!ok) return
    const who = nameOf(personId)
    undo.offer(`${on ? 'ติ๊ก' : 'เอาติ๊กออก'} ${who} "${c.code}"`, () => setTick(c.id, personId, !on))
  }

  async function remove(c: NewStory) {
    if (await confirm({ title: 'ลบเรื่อง', message: 'ลบเรื่องนี้? กู้คืนได้ในถังขยะภายใน 30 วัน · รหัสนี้ยังถูกจองไว้ (ถ้าพิมพ์ผิด ให้กดแก้ไขแทน)' })) await deleteNewStory(c.id)
  }

  const renderCard = (c: NewStory) => (
    <NewStoryCard
      key={c.id}
      card={c}
      members={membersOf(c)}
      nameOf={nameOf}
      canTick={!me.isBackup && (me.isAdmin || myWorkTeamIds.includes(c.teamId))}
      canLead={!me.isBackup && isLeadOf(me, c.teamId)}
      now={now}
      pendingTicks={new Set([...pending].filter((k) => k.startsWith(`${c.id}:`)).map((k) => k.slice(c.id.length + 1)))}
      teamTag={multiTeam ? <TeamBadge teams={teams} teamId={c.teamId} /> : undefined}
      onTick={(card, p, on) => void tick(card, p, on)}
      onEdit={(card) => setDlg({ kind: 'form', card })}
      onDelete={(card) => void remove(card)}
      onSplit={(card) => setDlg({ kind: 'split', card })}
      onPromote={(card) => setDlg({ kind: 'promote', card })}
    />
  )

  const section = (title: string, list: NewStory[]) =>
    list.length > 0 && (
      <section className="grid gap-2">
        <h2 className="text-sm font-semibold">{title} <small className="font-normal text-muted-foreground">{list.length}</small></h2>
        {list.map(renderCard)}
      </section>
    )

  const nothingPending = progressCards.length === 0 && noneCards.length === 0

  const promoting = dlg?.kind === 'promote' && !me.isBackup ? buildPromote(dlg.card, teams, me, schedule) : null

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-sm">
          <Input value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="ค้นหา..." aria-label="ค้นหา" className="pr-8" />
          {searchInput && (
            <button type="button" aria-label="ล้างคำค้น" title="ล้างคำค้น" className="absolute inset-y-0 right-2 text-muted-foreground" onClick={() => setSearchInput('')}>✕</button>
          )}
        </div>
        {canAdd && <Button onClick={() => setDlg({ kind: 'form', card: null })}>+ เพิ่มเรื่องเปิดใหม่</Button>}
        <Button variant="outline" title="เรื่องเปิดใหม่ทั้งหมด: มาเมื่อ / ใครได้ตอนไหน / เสร็จวันไหน" onClick={() => setDlg({ kind: 'history' })}>📜 ประวัติ</Button>
      </div>

      {me.person && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            aria-pressed={mineOnly}
            onClick={() => setMineOnly((v) => !v)}
            className={cn('rounded-full border px-3 py-1 text-xs transition-colors', mineOnly ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card hover:bg-muted')}
          >
            ⭐ ที่ฉันยังไม่ติ๊ก ({me.person.name})
          </button>
        </div>
      )}

      {active.length === 0 ? (
        <p className="py-8 text-center text-muted-foreground">ยังไม่มีเรื่องเปิดใหม่{canAdd ? ' — กดปุ่ม "+ เพิ่มเรื่องเปิดใหม่"' : ''}</p>
      ) : visible.length === 0 ? (
        <p className="py-8 text-center text-muted-foreground">ไม่มีเรื่องที่ตรงตัวกรอง</p>
      ) : (
        <>
          {section('🔧 กำลังทำ', progressCards)}
          {section('⬜ ยังไม่เริ่ม', noneCards)}
          {nothingPending && doneCards.length > 0 && <p className="py-4 text-center text-muted-foreground">ไม่มีเรื่องที่ค้างอยู่ 🎉</p>}
          {doneCards.length > 0 && (
            <section className="grid gap-2">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold">✅ เสร็จแล้ว <small className="font-normal text-muted-foreground">{doneCards.length}</small></h2>
                <Button type="button" size="sm" variant="ghost" onClick={() => setShowDone((v) => !v)}>{showDone ? 'ซ่อน' : 'ดู'}</Button>
              </div>
              {showDone && doneCards.map(renderCard)}
            </section>
          )}
        </>
      )}

      {promoting && <StoryDialog story={null} teams={promoting.teams} defaultTeamId={promoting.defaultTeamId} promote={promoting.promote} onClose={() => setDlg(null)} />}
      {dlg?.kind === 'form' && !me.isBackup && <NewStoryDialog card={dlg.card} onClose={() => setDlg(null)} />}
      {dlg?.kind === 'split' && !me.isBackup && <SplitDialog card={dlg.card} nameOf={nameOf} onClose={() => setDlg(null)} />}
      {dlg?.kind === 'history' && <HistoryDialog cards={[...scoped]} teams={teams} nameOf={nameOf} onClose={() => setDlg(null)} />}
    </div>
  )
}
