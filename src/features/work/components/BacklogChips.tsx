import type { BacklogEp, Story } from '@/features/work/types'
import { BACKLOG_COUNT_FG, backlogCountColor } from '@/lib/work/colors'
import { epLabel } from '@/lib/work/episodes'
import { backlogByOwner, hasForeignBacklog } from '@/lib/work/stories'
import { useFinishEp } from './useFinishEp'

export const UNKNOWN = 'ไม่ระบุคน'
export const CURRENT_OWNER = 'คนทำปัจจุบัน'

export interface BacklogChipsProps {
  story: Story
  nameOf: (personId: string | null) => string
  readOnly: boolean
}

/** Row content under the title: red count pill, then a chip per episode (✕ = finish). */
export function BacklogChips({ story, nameOf, readOnly }: BacklogChipsProps) {
  const finish = useFinishEp()
  if (story.backlog.length === 0) return null
  const foreign = hasForeignBacklog(story)
  const current = nameOf(story.personId) || CURRENT_OWNER

  function chip(ep: BacklogEp, ownerId: string | null) {
    const isForeign = ownerId !== story.personId
    const title = `ทำ${epLabel(ep.ep)} เสร็จแล้ว${isForeign ? ` — ตอนนี้ ${nameOf(ownerId) || UNKNOWN} ต้องเคลียร์ ไม่ใช่ของ ${current}` : ''}`
    return (
      <span key={ep.id} className="inline-flex items-center gap-1 rounded border border-border bg-card px-1.5 py-0.5 text-xs" title={title}>
        {ep.ep}
        {!readOnly && (
          <button type="button" aria-label={`ทำ${epLabel(ep.ep)} เสร็จแล้ว`} className="text-muted-foreground hover:text-foreground" onClick={() => void finish(story, ep)}>
            ✕
          </button>
        )}
      </span>
    )
  }

  return (
    <div data-testid="backlog-chips" className="mt-1 grid gap-1">
      {backlogByOwner(story).map((g, i) => (
        <div key={g.ownerId ?? 'none'} className="flex flex-wrap items-center gap-1">
          {i === 0 && (
            <span className="rounded-full px-2 py-0.5 text-xs font-medium" style={{ background: backlogCountColor(story.backlog.length), color: BACKLOG_COUNT_FG }}>
              ค้าง {story.backlog.length} ตอน
            </span>
          )}
          {foreign && g.ownerId !== story.personId && (
            <span className="rounded-full border border-border px-2 py-0.5 text-xs">{nameOf(g.ownerId) || UNKNOWN}</span>
          )}
          <span className="text-xs text-muted-foreground">ตอน</span>
          {g.eps.map((ep) => chip(ep, g.ownerId))}
          {foreign && g.ownerId !== story.personId && <span className="text-xs text-muted-foreground">{nameOf(g.ownerId) || UNKNOWN}ต้องเคลียร์</span>}
        </div>
      ))}
    </div>
  )
}
