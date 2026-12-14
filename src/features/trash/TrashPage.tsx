import type { ReactNode } from 'react'
import { toast } from 'sonner'
import { useMe, type Me } from '@/features/auth/useMe'
import { TrashList } from '@/features/all/TrashList'
import { restoreCoinUse, restoreExpense, useDeletedCoinUse, useDeletedExpenses } from '@/features/money/api'
import { restoreNewStory, restoreSchedule, useDeletedNewStories, useDeletedSchedule } from '@/features/newstory/api'
import { useDeletedStories } from '@/features/work/api'
import { canEditExpense, canRestoreTeamRow, canWriteSchedule } from '@/lib/permissions'
import { fmtShortDate } from '@/lib/work/time'

interface Row {
  id: string
  title: string
  deletedAt: string
  canRestore: boolean
  restore: () => Promise<boolean>
}

function Section({ title, rows }: { title: string; rows: Row[] }) {
  if (rows.length === 0) return null
  return (
    <section aria-label={title} className="rounded-md border border-border bg-card p-3">
      <h2 className="mb-2 text-sm font-semibold">{title}</h2>
      <ul className="grid gap-1.5">
        {rows.map((r) => (
          <li key={r.id} className="flex items-center gap-3 text-sm">
            <span className="flex-1">{r.title}</span>
            <span className="text-xs text-muted-foreground">ลบเมื่อ {fmtShortDate(r.deletedAt)}</span>
            {r.canRestore && (
              <button type="button" className="rounded-md border border-border px-2 py-1 text-xs hover:bg-muted" onClick={() => void r.restore().then((ok) => ok && toast.success('กู้คืนแล้ว'))}>
                ↩ กู้คืน
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

const baht = (n: number) => `฿${n.toLocaleString('en-US')}`

/** Everything the user deleted in the last 30 days, grouped by kind; each row restores only when the user's rights allow it. */
export function TrashPage() {
  const { data: me } = useMe()
  const stories = useDeletedStories().data ?? []
  const newStories = useDeletedNewStories().data ?? []
  const schedule = useDeletedSchedule().data ?? []
  const expenses = useDeletedExpenses().data ?? []
  const usage = useDeletedCoinUse().data ?? []
  if (!me) return null
  const m: Me = me

  const newRows: Row[] = newStories.map((c) => ({
    id: c.id, title: c.code, deletedAt: c.deletedAt ?? '', canRestore: canRestoreTeamRow(m, c.teamId), restore: () => restoreNewStory(c.id),
  }))
  const schedRows: Row[] = schedule.map((e) => ({
    id: e.id, title: e.code, deletedAt: e.deletedAt, canRestore: canWriteSchedule(m, e.teamId), restore: () => restoreSchedule(e.id),
  }))
  const expRows: Row[] = expenses.map((e) => ({
    id: e.id, title: `${e.platform} · ${baht(e.amount)}`, deletedAt: e.deletedAt ?? '', canRestore: canEditExpense(m, e), restore: () => restoreExpense(e.id),
  }))
  const useRows: Row[] = usage.map((u) => ({
    id: u.id, title: `${u.platform} · ${u.coins.toLocaleString('en-US')}`, deletedAt: u.deletedAt ?? '', canRestore: canRestoreTeamRow(m, u.teamId), restore: () => restoreCoinUse(u.id),
  }))

  const empty = stories.length + newRows.length + schedRows.length + expRows.length + useRows.length === 0
  const storiesSection: ReactNode = stories.length > 0 && (
    <div className="grid gap-2">
      <h2 className="text-sm font-semibold">เรื่องประจำ</h2>
      <TrashList me={m} />
    </div>
  )

  return (
    <div className="grid gap-4">
      <h1 className="text-lg font-semibold">🗑 ถังขยะ (30 วัน)</h1>
      {empty && <p className="text-sm text-muted-foreground">ไม่มีของที่ลบใน 30 วันนี้</p>}
      {storiesSection}
      <Section title="เรื่องเปิดใหม่" rows={newRows} />
      <Section title="กำหนดการ" rows={schedRows} />
      <Section title="ค่าใช้จ่าย" rows={expRows} />
      <Section title="ใช้เหรียญ" rows={useRows} />
    </div>
  )
}
