import { useNavigate } from 'react-router-dom'
import type { Team } from '@/features/admin/teams/api'
import { useNewStories, useSchedule } from '@/features/newstory/api'
import type { NewStory } from '@/features/newstory/types'
import { group, historyStatus, isFinished, progress } from '@/lib/newstory/progress'
import { SCHEDULE_STATUS, shortDate } from '@/lib/newstory/schedule'

const matches = (code: string, needle: string) => code.toLowerCase().includes(needle)

function newStatus(c: NewStory, team: Team | undefined): string {
  if (c.deletedAt) return 'ลบแล้ว'
  if (historyStatus(c) === 'done') return 'เสร็จแล้ว'
  const ids = team?.members.map((m) => m.personId) ?? []
  if (isFinished(c, ids)) return 'เสร็จแล้ว'
  if (c.promotedStoryId) return 'อยู่ในงานประจำแล้ว'
  const g = group(progress(ids, new Set(Object.keys(c.ticks))))
  return g === 'done' ? 'เสร็จแล้ว' : g === 'progress' ? 'กำลังทำ' : 'ยังไม่เริ่ม'
}

const row = 'flex w-full items-center gap-3 border-b border-border px-3 py-2 text-left text-sm last:border-0 hover:bg-muted'

/** Search hits from the new-story cards and the schedule, shown under the stories table. */
export function NewAndScheduleHits({ search, teams }: { search: string; teams: Team[] }) {
  const navigate = useNavigate()
  const { data: cards = [] } = useNewStories()
  const { data: entries = [] } = useSchedule()
  const needle = search.trim().toLowerCase()
  if (!needle) return null
  const newHits = cards.filter((c) => matches(c.code, needle))
  const schedHits = entries.filter((e) => matches(e.code, needle))
  const teamName = (id: string) => teams.find((t) => t.id === id)?.name ?? '—'

  return (
    <>
      <section className="grid gap-1">
        <h2 className="text-sm font-semibold">เรื่องเปิดใหม่ ({newHits.length})</h2>
        <div className="rounded-md border border-border bg-card">
          {newHits.map((c) => (
            <button key={c.id} type="button" data-testid={`new-hit-${c.id}`} className={row} onClick={() => navigate('/new')}>
              <span className="font-mono">{c.code}</span>
              <span className="text-muted-foreground">{teamName(c.teamId)}</span>
              <span className="ml-auto rounded-full border border-border px-2 py-0.5 text-xs">{newStatus(c, teams.find((t) => t.id === c.teamId))}</span>
            </button>
          ))}
        </div>
      </section>
      <section className="grid gap-1">
        <h2 className="text-sm font-semibold">กำหนดการ ({schedHits.length})</h2>
        <div className="rounded-md border border-border bg-card">
          {schedHits.map((e) => {
            const sw = SCHEDULE_STATUS[e.status]
            return (
              <button key={e.id} type="button" data-testid={`sched-hit-${e.id}`} className={row} onClick={() => navigate('/schedule')}>
                <span className="font-mono">{e.code}</span>
                <span className="text-muted-foreground">{e.openDate ? shortDate(e.openDate) : '—'}</span>
                <span className="ml-auto rounded-full px-2 py-0.5 text-xs" style={{ background: sw.bg, color: sw.fg }}>{sw.label}</span>
              </button>
            )
          })}
        </div>
      </section>
    </>
  )
}
