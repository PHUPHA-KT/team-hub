import type { ReactNode } from 'react'
import type { DayName } from '@/features/work/types'
import { DAY_ORDER } from '@/lib/work/time'
import { cn } from 'cn'

export interface FilterMember {
  personId: string
  name: string
}

export interface RecurringFiltersProps {
  myPerson: { id: string; name: string } | null
  myPendingTotal: number
  today: DayName
  autoToday: boolean
  dayFilter: DayName | 'ทั้งหมด'
  personFilter: string
  showDropped: boolean
  showOnlyPending: boolean
  members: FilterMember[]
  onMyWork: () => void
  onMyPending: () => void
  onToggleDropped: () => void
  onToggleAuto: () => void
  onDay: (d: DayName | 'ทั้งหมด') => void
  onPerson: (id: string) => void
}

function Chip({ active, tone, title, onClick, children }: { active?: boolean; tone?: 'danger'; title?: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      title={title}
      onClick={onClick}
      className={cn(
        'rounded-full border px-3 py-1 text-xs transition-colors',
        tone === 'danger'
          ? 'border-destructive/40 bg-destructive/10 text-destructive'
          : active
            ? 'border-primary bg-primary text-primary-foreground'
            : 'border-border bg-card hover:bg-muted',
      )}
    >
      {children}
    </button>
  )
}

export function RecurringFilters(p: RecurringFiltersProps) {
  const personName = p.members.find((m) => m.personId === p.personFilter)?.name
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-2">
        {p.myPerson && (
          <>
            <Chip active={p.personFilter === p.myPerson.id} onClick={p.onMyWork}>⭐ งานของฉัน ({p.myPerson.name})</Chip>
            <Chip title="เฉพาะเรื่องที่ฉันมีตอนค้างต้องเคลียร์" active={p.showOnlyPending && p.personFilter === p.myPerson.id} onClick={p.onMyPending}>
              ⚠️ งานค้างของฉัน ({p.myPendingTotal})
            </Chip>
          </>
        )}
        <Chip active={p.showDropped} onClick={p.onToggleDropped}>{p.showDropped ? '⬅ กลับงานปกติ' : '📥 ดูเรื่องดรอป/จบ'}</Chip>
        {p.showOnlyPending && (
          <Chip tone="danger" onClick={() => p.onDay('ทั้งหมด')}>
            ⚠️ เฉพาะงานค้าง{personName ? ` ของ${personName}` : ''} (กดเพื่อออก)
          </Chip>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <Chip title="เปิดเว็บแล้วกรองมาที่วันนี้อัตโนมัติ" active={p.autoToday} onClick={p.onToggleAuto}>
          📍 วันนี้อัตโนมัติ: {p.autoToday ? 'เปิด' : 'ปิด'}
        </Chip>
        <Chip active={p.dayFilter === 'ทั้งหมด'} onClick={() => p.onDay('ทั้งหมด')}>ทั้งหมด</Chip>
        {DAY_ORDER.map((d) => (
          <Chip key={d} active={p.dayFilter === d} onClick={() => p.onDay(d)}>{d === p.today ? `📍 ${d}` : d}</Chip>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <Chip active={p.personFilter === 'ทั้งหมด'} onClick={() => p.onPerson('ทั้งหมด')}>ทั้งหมด</Chip>
        {p.members.map((m) => (
          <Chip key={m.personId} active={p.personFilter === m.personId} onClick={() => p.onPerson(m.personId)}>{m.name}</Chip>
        ))}
      </div>
    </div>
  )
}

export interface FilterToggleInput {
  open: boolean
  dayFilter: DayName | 'ทั้งหมด'
  personName: string | undefined
  showOnlyPending: boolean
  showDropped: boolean
}

/** Mobile filter-toggle text: the button name plus the non-default filters, or the close label while open. */
export function filterToggleLabel(i: FilterToggleInput): string {
  if (i.open) return '✕ ปิดตัวกรอง'
  const parts = [
    i.dayFilter !== 'ทั้งหมด' ? i.dayFilter : '',
    i.personName ?? '',
    i.showOnlyPending ? 'เฉพาะตอนค้าง' : '',
    i.showDropped ? 'ดรอป/จบ' : '',
  ].filter(Boolean)
  return ['🔍 ตัวกรอง', ...parts].join(' · ')
}
