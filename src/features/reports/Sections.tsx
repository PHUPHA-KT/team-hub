import type { ReactNode } from 'react'
import { money, monthLabel } from '@/lib/money/format'
import type { OldestEp, OpenNow, WeekPoint } from '@/lib/reports/backlog'
import type { MoneyRow } from '@/lib/reports/money'
import type { PersonWork, ProblemStory } from '@/lib/reports/work'
import type { RStory } from '@/lib/reports/types'

export const EMPTY = 'ยังไม่มีข้อมูลในช่วงนี้'
const RED = '#c0392b'
const th = 'whitespace-nowrap px-2 py-1 text-left font-medium text-muted-foreground'
const td = 'whitespace-nowrap px-2 py-1'
const num = 'whitespace-nowrap px-2 py-1 text-right tabular-nums'

export function Card({ title, children, testId }: { title: string; children: ReactNode; testId?: string }) {
  return (
    <section data-testid={testId} className="grid gap-2 rounded-lg border border-border bg-card p-3">
      <h2 className="text-sm font-semibold">{title}</h2>
      {children}
    </section>
  )
}

function Table({ children, label }: { children: ReactNode; label: string }) {
  return (
    <div className="overflow-x-auto">
      <table aria-label={label} className="w-full min-w-max text-sm">{children}</table>
    </div>
  )
}

function Bar({ value, max, label }: { value: number; max: number; label: string }) {
  const pct = max > 0 ? Math.round((value / max) * 100) : 0
  return (
    <div role="img" aria-label={label} className="h-2 w-24 overflow-hidden rounded bg-muted sm:w-40">
      <div className="h-full rounded bg-primary" style={{ width: `${pct}%` }} />
    </div>
  )
}

const storyLabel = (s: RStory) => [s.code, s.name].filter(Boolean).join(' ')

export function WorkByPerson({ rows, months, nameOf }: { rows: PersonWork[]; months: string[]; nameOf: (id: string | null) => string }) {
  const max = Math.max(0, ...rows.map((r) => r.done))
  return (
    <Card title="งานต่อคน">
      {rows.length === 0 ? <p className="text-sm text-muted-foreground">{EMPTY}</p> : (
        <Table label="งานต่อคน">
          <thead>
            <tr className="border-b border-border">
              <th className={th}>คน</th><th className={th}>ตอนที่ทำแล้ว</th><th className={th}>ข้าม</th><th className={th}>ดีเลย์</th><th className={th} />
              {months.length > 1 && months.map((m) => <th key={m} className={th}>{monthLabel(m)}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.personId ?? 'none'} className="border-b border-border last:border-b-0">
                <td className={td}>{nameOf(r.personId)}</td>
                <td className={num}>{r.done}</td>
                <td className={num}>{r.skipped}</td>
                <td className={num}>{r.delayed}</td>
                <td className={td}><Bar value={r.done} max={max} label={`${nameOf(r.personId)} ทำแล้ว ${r.done} ตอน`} /></td>
                {months.length > 1 && months.map((m) => <td key={m} className={num}>{r.doneByMonth[m] ?? 0}</td>)}
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  )
}

export function ProblemStories({ rows, nameOf }: { rows: ProblemStory[]; nameOf: (id: string | null) => string }) {
  return (
    <Card title="เรื่องที่ดีเลย์/ข้ามบ่อย">
      {rows.length === 0 ? <p className="text-sm text-muted-foreground">{EMPTY}</p> : (
        <Table label="เรื่องที่ดีเลย์/ข้ามบ่อย">
          <thead>
            <tr className="border-b border-border">
              <th className={th}>เรื่อง</th><th className={th}>คนทำ</th><th className={th}>ข้าม</th><th className={th}>ดีเลย์</th><th className={th}>ทั้งหมด</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.story.id} className="border-b border-border last:border-b-0">
                <td className={td}>{storyLabel(r.story)}</td>
                <td className={td}>{nameOf(r.story.personId)}</td>
                <td className={num}>{r.skipped}</td>
                <td className={num}>{r.delayed}</td>
                <td className={num}>{r.total}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  )
}

const dm = (ymd: string) => `${Number(ymd.slice(8, 10))}/${Number(ymd.slice(5, 7))}`

export function OpenBacklog({ now, series, oldest, nameOf }: {
  now: OpenNow
  series: WeekPoint[]
  oldest: OldestEp[]
  nameOf: (id: string | null) => string
}) {
  const max = Math.max(0, ...series.map((p) => p.open))
  const empty = now.total === 0 && max === 0
  return (
    <Card title="ตอนค้าง">
      {empty ? <p className="text-sm text-muted-foreground">{EMPTY}</p> : (
        <>
          <Table label="ตอนค้างต่อคน">
            <thead><tr className="border-b border-border"><th className={th}>คน</th><th className={th}>ค้างตอนนี้</th></tr></thead>
            <tbody>
              {now.byPerson.map((r) => (
                <tr key={r.personId ?? 'none'} className="border-b border-border">
                  <td className={td}>{nameOf(r.personId)}</td><td className={num}>{r.open}</td>
                </tr>
              ))}
              <tr className="font-medium"><td className={td}>รวม</td><td className={num}>{now.total}</td></tr>
            </tbody>
          </Table>
          {series.length > 0 && (
            <div className="grid gap-1">
              <h3 className="text-xs text-muted-foreground">ตอนค้างตอนสิ้นสัปดาห์</h3>
              <div className="flex items-end gap-1 overflow-x-auto pb-1" role="list" aria-label="ตอนค้างตามสัปดาห์">
                {series.map((p) => (
                  <div key={p.ymd} role="listitem" className="flex w-9 shrink-0 flex-col items-center gap-0.5 text-[11px]">
                    <span className="tabular-nums">{p.open}</span>
                    <div className="flex h-16 w-5 items-end rounded bg-muted">
                      <div className="w-full rounded bg-primary" style={{ height: `${max > 0 ? Math.round((p.open / max) * 100) : 0}%` }} />
                    </div>
                    <span className="text-muted-foreground">{dm(p.ymd)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          <h3 className="text-xs text-muted-foreground">ตอนค้างนานสุด</h3>
          {oldest.length === 0 ? <p className="text-sm text-muted-foreground">{EMPTY}</p> : (
            <Table label="ตอนค้างนานสุด">
              <thead><tr className="border-b border-border"><th className={th}>เรื่อง</th><th className={th}>ตอน</th><th className={th}>คนทำ</th><th className={th}>ค้างมา (วัน)</th></tr></thead>
              <tbody>
                {oldest.map((o, i) => (
                  <tr key={i} className="border-b border-border last:border-b-0">
                    <td className={td}>{storyLabel(o.story)}</td><td className={td}>{o.ep}</td><td className={td}>{nameOf(o.ownerId)}</td><td className={num}>{o.ageDays}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </>
      )}
    </Card>
  )
}

const profitCell = (n: number) => <td className={num} style={n < 0 ? { color: RED } : undefined}>{money(n)}</td>

export function MoneySection({ rows, total }: { rows: MoneyRow[]; total: MoneyRow }) {
  const empty = rows.every((r) => !r.coinCost && !r.income && !r.expenses)
  return (
    <Card title="เงิน" testId="money-section">
      {empty ? <p className="text-sm text-muted-foreground">{EMPTY}</p> : (
        <>
          <Table label="เงินรายเดือน">
            <thead>
              <tr className="border-b border-border">
                <th className={th}>เดือน</th><th className={th}>ค่าเหรียญ</th><th className={th}>รายได้</th><th className={th}>กำไร</th><th className={th}>ค่าใช้จ่ายซื้อเหรียญ (ทุกทีม)</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.month} className="border-b border-border">
                  <td className={td}>{monthLabel(r.month)}</td><td className={num}>{money(r.coinCost)}</td><td className={num}>{money(r.income)}</td>
                  {profitCell(r.profit)}<td className={num}>{money(r.expenses)}</td>
                </tr>
              ))}
              <tr className="font-medium">
                <td className={td}>รวม</td><td className={num}>{money(total.coinCost)}</td><td className={num}>{money(total.income)}</td>
                {profitCell(total.profit)}<td className={num}>{money(total.expenses)}</td>
              </tr>
            </tbody>
          </Table>
          <p className="text-xs text-muted-foreground">ค่าเหรียญ = เหรียญที่ใช้ × ราคาเฉลี่ยต่อเหรียญ (เหมือนหน้ารายได้) · กำไร = รายได้ − ค่าเหรียญ</p>
        </>
      )}
    </Card>
  )
}
