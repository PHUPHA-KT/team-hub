import { Button } from '@/components/ui/button'
import { agoLabel, group, progress } from '@/lib/newstory/progress'
import { computeSplit, formatEps, type SplitMode } from '@/lib/newstory/split'
import { DAY_PILL } from '@/lib/work/colors'
import { safeUrl } from '@/lib/work/stories'
import { cn } from '@/lib/utils'
import type { NewStory } from './types'

export interface NewStoryCardProps {
  card: NewStory
  /** Current members of the card's team. */
  members: { personId: string; name: string }[]
  nameOf: (personId: string) => string
  canTick: boolean
  canLead: boolean
  /** Ticks whose RPC is still in flight (personIds); their boxes stay disabled. */
  pendingTicks?: ReadonlySet<string>
  /** Team name tag, shown when several teams are in view. */
  teamTag?: string
  /** Current time for the age label (real elapsed time, Ref §2). */
  now: Date
  onTick: (card: NewStory, personId: string, on: boolean) => void
  onEdit: (card: NewStory) => void
  onDelete: (card: NewStory) => void
  onSplit?: (card: NewStory) => void
  onPromote?: (card: NewStory) => void
}

const linkCls = 'inline-flex items-center rounded-md border border-border bg-card px-2 py-0.5 text-xs hover:bg-muted'
const BADGE = {
  done: { text: 'เสร็จแล้ว', cls: 'bg-primary text-primary-foreground' },
  progress: { text: '', cls: 'bg-accent text-accent-foreground' },
  none: { text: 'ยังไม่เริ่ม', cls: 'bg-muted text-muted-foreground' },
} as const

export function NewStoryCard({ card, members, nameOf, canTick, canLead, pendingTicks, teamTag, now, onTick, onEdit, onDelete, onSplit, onPromote }: NewStoryCardProps) {
  const ids = members.map((m) => m.personId)
  const p = progress(ids, new Set(Object.keys(card.ticks)))
  const g = group(p)
  const departed = (card.split?.order ?? []).filter((id) => !ids.includes(id))
  const eps = card.split ? computeSplit(card.split.from, card.split.to, card.split.order, card.split.mode) : null
  const promoted = card.promotedStoryId !== null
  const missing = p.missing.map((id) => nameOf(id)).join(', ')
  const ago = agoLabel(card.createdAt, now)
  // An unknown day name (bad data) falls back to the neutral pill rather than crashing the card.
  const pill = card.days.length > 0 ? (DAY_PILL[card.days[0]!] ?? DAY_PILL['ไม่ระบุวัน']) : null
  const daysPill = pill && (
    <span className="rounded-full px-2 py-0.5 text-xs" style={{ background: pill.bg, color: pill.fg }}>
      {card.days.includes('ตามวันที่') ? `วันที่ ${card.monthDates.join('·')}` : card.days.join(' · ')}
    </span>
  )
  const meta = [p.done > 0 && g !== 'done' && !promoted ? `เหลือ: ${missing}` : '', ago].filter(Boolean).join(' · ')

  return (
    <article aria-label={card.code} className="grid gap-2 rounded-lg border border-border bg-card p-3 text-card-foreground">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-base font-semibold">{card.code}</h3>
        {daysPill}
        {card.link && <a className={linkCls} href={safeUrl(card.link)} target="_blank" rel="noopener noreferrer">🔗 ลิงก์</a>}
        {card.gdrive && <a className={linkCls} href={safeUrl(card.gdrive)} target="_blank" rel="noopener noreferrer">📁 Drive</a>}
        {card.dlLink && <a className={linkCls} href={safeUrl(card.dlLink)} target="_blank" rel="noopener noreferrer">⬇ ลิงก์โหลด</a>}
        <span className={cn('ml-auto rounded-full px-2 py-0.5 text-xs', BADGE[g].cls)}>
          {g === 'progress' ? `กำลังทำ ${p.done}/${p.total}` : BADGE[g].text}
        </span>
      </div>
      {meta && <div className="text-xs text-muted-foreground">{meta}</div>}

      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {teamTag && <span className="text-xs text-muted-foreground">{teamTag}</span>}
        {members.map((m) => (
          <TickBox key={m.personId} label={m.name} eps={eps?.[m.personId]} mode={card.split?.mode} on={m.personId in card.ticks} disabled={!canTick || !!pendingTicks?.has(m.personId)} onChange={(on) => onTick(card, m.personId, on)} />
        ))}
        {departed.map((id) => (
          <TickBox key={id} label={`${nameOf(id) || 'อดีตสมาชิก'} (ออกจากทีม)`} eps={eps?.[id]} mode={card.split?.mode} on={id in card.ticks} disabled onChange={() => {}} />
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {promoted ? (
          <span className="text-xs text-primary" title="เข้างานประจำแล้ว การ์ดนี้จะหายเองเมื่อทุกคนติ๊กครบ">
            ✓ อยู่ในงานประจำแล้ว{p.missing.length > 0 ? ` · รอ: ${missing}` : ''}
          </span>
        ) : (
          canLead && (
            <Button type="button" size="sm" variant={g === 'done' ? 'default' : 'outline'} aria-label="→ งานประจำ" title="ย้ายไปเป็นงานประจำรายสัปดาห์ (ไม่ต้องรอติ๊กครบ)" onClick={() => onPromote?.(card)}>
              → งานประจำ
            </Button>
          )
        )}
        {canTick && (
          <Button type="button" size="sm" variant="outline" title="แบ่งตอนให้สมาชิกทีม" onClick={() => onSplit?.(card)}>
            {card.split ? `✂ ตอน ${card.split.from}–${card.split.to}` : '✂ แบ่งตอน'}
          </Button>
        )}
        {canLead && (
          <span className="ml-auto flex gap-1">
            <Button type="button" size="sm" variant="ghost" aria-label="แก้ไข" title="แก้ไข" onClick={() => onEdit(card)}>✎</Button>
            <Button type="button" size="sm" variant="ghost" aria-label="ลบ" title="ลบ" onClick={() => onDelete(card)}>✕</Button>
          </span>
        )}
      </div>
    </article>
  )
}

function TickBox({ label, eps, mode, on, disabled, onChange }: { label: string; eps?: number[]; mode?: SplitMode; on: boolean; disabled: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className={cn('inline-flex items-center gap-1.5 text-sm', disabled && 'opacity-60')}>
      <input type="checkbox" checked={on} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
      {eps && <small className="text-xs text-muted-foreground">{eps.length ? `ตอน ${formatEps(eps, mode)}` : '—'}</small>}
    </label>
  )
}
