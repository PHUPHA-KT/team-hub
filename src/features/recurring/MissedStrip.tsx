import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { missedToBacklog, setStatus } from '@/features/work/api'
import { usePrompt } from '@/features/work/components/PromptDialog'
import type { DayName, StatusMap, Story } from '@/features/work/types'
import { useUndo } from '@/features/work/undo'
import { DAY_PILL } from '@/lib/work/colors'
import { epLabel, guessNextEp, parseEpisodeInput } from '@/lib/work/episodes'
import { displayName, missedRows, statusKey } from '@/lib/work/stories'

export interface MissedStripProps {
  stories: readonly Story[]
  statuses: StatusMap
  /** Only stories this person is involved in (the page's person filter, or "me" on the today page). */
  personId?: string
  nameOf: (personId: string | null) => string
  /** Hide the write buttons (backup). */
  readOnly?: boolean
  defaultOpen?: boolean
  now?: Date
}

export function MissedStrip({ stories, statuses, personId, nameOf, readOnly, defaultOpen = false, now }: MissedStripProps) {
  const [open, setOpen] = useState(defaultOpen)
  const undo = useUndo()
  const prompt = usePrompt()
  const rows = missedRows(stories, statuses, now, personId)
  if (rows.length === 0) return null

  async function markDone(story: Story, key: string) {
    if (await setStatus(story.id, key, 'done')) {
      undo.offer(`"${displayName(story) || story.code}" → ทำแล้ว`, () => setStatus(story.id, key, 'pending'))
    }
  }

  async function toBacklog(story: Story, day: DayName, key: string) {
    const answer = await prompt({
      title: `"${displayName(story) || story.code}" (${day}) ตอนที่ยังไม่ได้ทำ — ใส่เข้าตอนค้าง`,
      placeholder: 'เช่น 24, 9.5, พิเศษ',
      defaultValue: guessNextEp(story.lastEp, story.backlog.map((b) => b.ep)),
    })
    if (answer === null) return
    const eps = parseEpisodeInput(answer)
    if (eps.length === 0) {
      toast.error('ใส่เลขตอน หรือชื่อตอน เช่น 24, 9.5, พิเศษ')
      return
    }
    if (await missedToBacklog(story.id, key, eps)) toast.success(`ใส่ตอนค้างแล้ว — ${eps.map(epLabel).join(', ')}`)
  }

  return (
    <section className="rounded-lg border border-border bg-card">
      <header className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
        <span>
          🕗 ผ่านวันแล้วยังไม่ได้ทำ{personId ? ` ของ${nameOf(personId)}` : ''} <b>{rows.length}</b> รายการ
        </span>
        <Button type="button" variant="ghost" size="sm" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          {open ? 'ซ่อน ▴' : 'ดู ▾'}
        </Button>
      </header>
      {open && (
        <ul className="divide-y divide-border border-t border-border">
          {rows.map(({ story, day }) => {
            const key = statusKey(story, day, now)
            const pill = DAY_PILL[day]
            const owner = nameOf(story.personId)
            return (
              <li key={`${story.id}:${day}`} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                <span className="shrink-0 rounded-full px-2 py-0.5 text-xs" style={{ background: pill.bg, color: pill.fg }}>
                  {day === 'ตามวันที่' ? `วันที่ ${key ? Number(key.slice(8, 10)) : '-'}` : day}
                </span>
                <span className="min-w-0 flex-1">
                  {story.code ? `${story.code} · ` : ''}{displayName(story) || '(ไม่มีชื่อ)'}
                  {owner && <small className="ml-1 text-muted-foreground">{owner}</small>}
                </span>
                {!readOnly && key && (
                  <>
                    <Button type="button" size="sm" onClick={() => void markDone(story, key)}>✓ ทำแล้ว</Button>
                    <Button type="button" size="sm" variant="outline" title="ยังไม่ได้ทำตอนนี้ — ใส่เข้าตอนค้าง แล้วตั้งวันนั้นเป็น เลื่อน" onClick={() => void toBacklog(story, day, key)}>
                      ＋ ค้าง
                    </Button>
                  </>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
