import type { Story } from '@/features/work/types'
import { workload } from '@/lib/work/stories'
import { cn } from 'cn'
import type { FilterMember } from './RecurringFilters'

export interface WorkloadCardsProps {
  stories: readonly Story[]
  members: FilterMember[]
  myPersonId?: string
  personFilter: string
  onPick: (personId: string) => void
  now?: Date
}

export function WorkloadCards({ stories, members, myPersonId, personFilter, onPick, now }: WorkloadCardsProps) {
  const load = workload(stories, members.map((m) => m.personId), now)
  return (
    <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
      {members.map((m) => {
        const w = load[m.personId]!
        return (
          <button
            key={m.personId}
            type="button"
            aria-pressed={personFilter === m.personId}
            onClick={() => onPick(m.personId)}
            className={cn(
              'rounded-lg border bg-card p-3 text-left text-sm transition-colors hover:bg-muted',
              personFilter === m.personId ? 'border-primary' : 'border-border',
              m.personId === myPersonId && 'ring-1 ring-primary/40',
            )}
          >
            <div className="font-semibold">{m.name}{m.personId === myPersonId ? ' ⭐' : ''}</div>
            <div className="text-xs text-muted-foreground">
              <b>{w.stories}</b> เรื่อง · <b>{w.week}</b> ตอน/สัปดาห์ · <b className={w.eps > 0 ? 'text-destructive' : undefined}>{w.eps}</b> ตอนค้าง
            </div>
          </button>
        )
      })}
    </div>
  )
}
