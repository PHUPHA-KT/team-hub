import { money, monthLabel } from '@/lib/money/format'
import type { ChartBar } from '@/lib/money/expenses'

const GREEN = '#1a9c6b'
const AMBER = '#b9791b'

export function ExpenseChart({ bars, onPick }: { bars: ChartBar[]; onPick: (month: string) => void }) {
  if (bars.length === 0) return null
  return (
    <section className="grid gap-2 rounded-lg border bg-card p-3">
      <h2 className="text-sm font-semibold">
        แนวโน้มรายเดือน ·{' '}
        <span className="mx-1 inline-block size-2.5 align-middle" style={{ background: GREEN }} />เคลียร์แล้ว{' '}
        <span className="mx-1 inline-block size-2.5 align-middle" style={{ background: AMBER }} />ค้างเบิก{' '}
        <span className="font-normal text-muted-foreground">(กดแท่งเพื่อดูเฉพาะเดือน)</span>
      </h2>
      <div className="flex gap-2 overflow-x-auto" style={{ height: 160 }} data-testid="expense-chart">
        {bars.map((b) => (
          <button
            key={b.month}
            type="button"
            title={`${monthLabel(b.month)}: ${money(b.total)} · ${b.cleared ? 'เคลียร์แล้ว' : 'ค้างเบิก'}`}
            onClick={() => onPick(b.month)}
            className={`flex h-full min-w-12 flex-1 flex-col items-center gap-1 rounded-md px-1 text-xs ${b.active ? 'bg-muted ring-2 ring-ring' : ''}`}
          >
            <span className="relative min-h-0 w-full flex-1">
              <span className="absolute inset-x-0 text-center text-muted-foreground" style={{ bottom: `${b.heightPct}%` }}>{b.label}</span>
              <span className="absolute inset-x-0 bottom-0 rounded-t" style={{ height: `${b.heightPct}%`, minHeight: 2, background: b.cleared ? GREEN : AMBER }} />
            </span>
            <span className="whitespace-nowrap">{b.cleared ? '✅' : '⏳'} {monthLabel(b.month)}</span>
          </button>
        ))}
      </div>
    </section>
  )
}
