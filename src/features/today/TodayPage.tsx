import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useMe, type Me } from '@/features/auth/useMe'
import { useTeams } from '@/features/admin/teams/api'
import { setTick, useNewStories } from '@/features/newstory/api'
import { useStatuses, useStories } from '@/features/work/api'
import { BacklogDialog } from '@/features/work/components/BacklogDialog'
import { StoryRow } from '@/features/work/components/StoryRow'
import { storyLabel, useFinishEp } from '@/features/work/components/useFinishEp'
import type { BacklogEp, DayName, Story } from '@/features/work/types'
import { MissedStrip } from '@/features/recurring/MissedStrip'
import { StoryOverlays, type Overlay } from '@/features/recurring/StoryOverlays'
import { isLeadOf } from '@/lib/permissions'
import { epLabel } from '@/lib/work/episodes'
import { epOwner, isEffectivelyDropped, itemDays } from '@/lib/work/stories'
import { DAY_ORDER, isDateToday, thaiDateLabel, workDay } from '@/lib/work/time'

export function TodayPage() {
  const { data: me } = useMe()
  if (!me) return null
  if (!me.person) {
    if (me.isAdmin) return <Navigate to="/recurring" replace />
    return <p className="py-8 text-center text-muted-foreground">บัญชีนี้ยังไม่ได้ผูกกับคนในทีม จึงยังไม่มีงานส่วนตัว</p>
  }
  return <TodayView me={me} personId={me.person.id} />
}

function Section({ title, children, testId }: { title: string; children: React.ReactNode; testId?: string }) {
  return (
    <section data-testid={testId} className="grid gap-2">
      <h2 className="text-sm font-semibold">{title}</h2>
      {children}
    </section>
  )
}

function MyBacklogCard({ story, mine, personId, nameOf, me }: { story: Story; mine: BacklogEp[]; personId: string; nameOf: (id: string | null) => string; me: Me }) {
  const readOnly = me.isBackup || !(me.isAdmin || me.teams.some((t) => t.teamId === story.teamId))
  const finish = useFinishEp()
  const owner = nameOf(story.personId)
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm">
      <span className="font-medium">
        {story.code && <span className="text-muted-foreground">{story.code} · </span>}
        {storyLabel(story)}
      </span>
      {story.personId !== personId && owner && <small className="text-muted-foreground">เรื่องของ {owner}</small>}
      {mine.map((ep) => (
        <span key={ep.id} className="inline-flex items-center gap-1 rounded border border-border px-1.5 py-0.5 text-xs">
          {ep.ep}
          {!readOnly && (
            <button type="button" aria-label={`ทำ${epLabel(ep.ep)} เสร็จแล้ว`} className="text-muted-foreground hover:text-foreground" onClick={() => void finish(story, ep)}>
              ✕
            </button>
          )}
        </span>
      ))}
    </div>
  )
}

function TodayView({ me, personId }: { me: Me; personId: string }) {
  const { data: teams = [] } = useTeams()
  const { data: stories = [] } = useStories(null)
  const { data: statuses = {} } = useStatuses()
  const { data: newCards = [] } = useNewStories()
  const [overlay, setOverlay] = useState<Overlay | null>(null)
  const [pendingTicks, setPendingTicks] = useState<ReadonlySet<string>>(new Set())
  const [backlogStoryId, setBacklogStoryId] = useState<string | null>(null)

  const today = workDay()
  const nameMap = new Map(teams.flatMap((t) => t.members).map((m) => [m.personId, m.name]))
  const nameOf = (id: string | null) => (id ? nameMap.get(id) ?? '' : '')

  const rows = stories
    .filter((s) => s.personId === personId && !isEffectivelyDropped(s))
    .flatMap((s) => {
      const days: DayName[] = itemDays(s).filter((d) => d === today.weekday)
      if (days.length === 0 && isDateToday(s)) days.push('ตามวันที่')
      return days.map((rowDay) => ({ s, rowDay }))
    })
    .sort((a, b) => DAY_ORDER.indexOf(a.rowDay) - DAY_ORDER.indexOf(b.rowDay))

  const myBacklog = stories
    .map((s) => ({ s, mine: s.backlog.filter((ep) => epOwner(s, ep) === personId) }))
    .filter((g) => g.mine.length > 0)

  // New-story cards of my teams that still wait for my tick (finished promoted cards are history).
  const myTeamIds = new Set(teams.filter((t) => t.members.some((m) => m.personId === personId)).map((t) => t.id))
  const unticked = newCards.filter((c) => c.deletedAt === null && !(c.promotedStoryId && c.doneAt) && myTeamIds.has(c.teamId) && !(personId in c.ticks))

  async function tick(cardId: string) {
    if (pendingTicks.has(cardId)) return
    setPendingTicks((s) => new Set(s).add(cardId))
    try {
      await setTick(cardId, personId, true)
    } finally {
      setPendingTicks((s) => {
        const n = new Set(s)
        n.delete(cardId)
        return n
      })
    }
  }

  const backlogStory = backlogStoryId ? stories.find((s) => s.id === backlogStoryId) : undefined

  return (
    <div className="grid gap-6">
      <h1 className="text-lg font-semibold">วันนี้ {thaiDateLabel(today.ymd)}</h1>

      <Section title="งานวันนี้">
        {rows.length === 0 ? (
          <p className="py-4 text-center text-muted-foreground">วันนี้ไม่มีงานของคุณ 🎉</p>
        ) : (
          <div className="overflow-hidden rounded-lg border border-border">
            {rows.map(({ s, rowDay }) => (
              <StoryRow
                key={`${s.id}:${rowDay}`}
                story={s}
                rowDay={rowDay}
                statuses={statuses}
                me={me}
                canLead={!me.isBackup && isLeadOf(me, s.teamId)}
                onOpenBacklog={(st) => setBacklogStoryId(st.id)}
                nameOf={nameOf}
                onOpenMenu={(st) => setOverlay({ kind: 'menu', storyId: st.id })}
              />
            ))}
          </div>
        )}
      </Section>

      <MissedStrip stories={stories} statuses={statuses} personId={personId} nameOf={nameOf} readOnly={me.isBackup} />

      <Section title="ตอนค้างของฉัน" testId="my-backlog">
        {myBacklog.length === 0 ? (
          <p className="text-sm text-muted-foreground">ไม่มีตอนค้าง</p>
        ) : (
          myBacklog.map(({ s, mine }) => <MyBacklogCard key={s.id} story={s} mine={mine} personId={personId} nameOf={nameOf} me={me} />)
        )}
      </Section>

      <Section title="เรื่องใหม่ที่ยังไม่ติ๊ก" testId="new-stories">
        {unticked.length === 0 ? (
          <p className="text-sm text-muted-foreground">ติ๊กครบแล้ว 🎉</p>
        ) : (
          unticked.map((c) => (
            <label key={c.id} className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm">
              <input type="checkbox" checked={false} disabled={me.isBackup || pendingTicks.has(c.id)} onChange={() => void tick(c.id)} />
              <span className="font-medium">{c.code}</span>
            </label>
          ))
        )}
      </Section>

      {!me.isBackup && (
        <StoryOverlays
          me={me}
          teams={teams}
          stories={stories}
          overlay={overlay}
          setOverlay={setOverlay}
          defaultTeamId={null}
          nameOf={nameOf}
          onUndropped={() => {}}
        />
      )}
      {backlogStory && !me.isBackup && <BacklogDialog story={backlogStory} nameOf={nameOf} onClose={() => setBacklogStoryId(null)} />}
    </div>
  )
}
