import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useMe, type Me } from '@/features/auth/useMe'
import { deleteExpense, setReimbursed, useExpenses } from '@/features/money/api'
import type { Expense } from '@/features/money/types'
import { useConfirm } from '@/features/work/components/ConfirmDialog'
import { chartBars, expenseMonthKey, isCleared, platformChips, sortExpenses, summarizeExpenses } from '@/lib/money/expenses'
import { fmtNum, money, monthLabel } from '@/lib/money/format'
import { canEditExpense } from '@/lib/permissions'
import { bangkokMonthKey } from '@/lib/work/time'
import { CoinBlock } from './CoinBlock'
import { ExpenseChart } from './ExpenseChart'
import { ExpenseDialog } from './ExpenseDialog'
import { MonthBanner } from './MonthBanner'

const UNDATED = 'ไม่ระบุ'
const selectCls = 'h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'

export function ExpensesPage() {
  const { data: me } = useMe()
  if (!me) return null
  return <ExpensesView me={me} />
}

function Card({ label, value, sub, color, tint }: { label: string; value: string; sub?: string; color?: string; tint?: boolean }) {
  return (
    <div className={`grid gap-0.5 rounded-lg border bg-card p-3 ${tint ? 'border-[#b9791b]/50' : ''}`}>
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-xl font-semibold" style={color ? { color } : undefined}>{value}</span>
      {sub && <span className="text-xs text-muted-foreground">{sub}</span>}
    </div>
  )
}

function Chip({ value, label, tone }: { value: string; label: string; tone?: 'blue' | 'amber' }) {
  const cls = tone === 'blue' ? 'bg-blue-500/15 text-blue-600 dark:text-blue-300' : tone === 'amber' ? 'bg-[#b9791b]/15 text-[#b9791b]' : 'bg-muted'
  return <span className={`rounded-full px-3 py-1 text-xs ${cls}`}><b>{value}</b> {label}</span>
}

function ExpensesView({ me }: { me: Me }) {
  const { data: expenses = [] } = useExpenses()
  const confirm = useConfirm()
  const [params, setParams] = useSearchParams()
  const [dlg, setDlg] = useState<{ expense: Expense | null } | null>(null)

  const summary = summarizeExpenses(expenses)
  const months = [...summary.datedMonths].reverse()
  const monthKeys = summary.byMonth[UNDATED] ? [...months, UNDATED] : months
  const raw = params.get('m') ?? 'all'
  // A month with no rows left (e.g. after deleting its last row) stays selectable from the URL.
  const filter = monthKeys.includes(raw) || /^\d{4}-(0[1-9]|1[0-2])$/.test(raw) ? raw : 'all'
  const optionKeys = filter !== 'all' && !monthKeys.includes(filter) ? [filter, ...monthKeys] : monthKeys

  function setMonth(m: string) {
    setParams((p) => {
      const next = new URLSearchParams(p)
      if (m === 'all') next.delete('m')
      else next.set('m', m)
      return next
    }, { replace: true })
  }

  const view = sortExpenses(filter === 'all' ? expenses : expenses.filter((e) => expenseMonthKey(e) === filter))
  const viewTotal = view.reduce((s, e) => s + e.amount, 0)
  const viewReimb = view.reduce((s, e) => s + (e.reimbursed ? e.amount : 0), 0)
  const outstanding = summary.grandTotal - summary.reimbursedTotal
  const monthTotals = filter === 'all' ? null : summary.byMonth[filter]

  async function tickMonth(val: boolean) {
    if (await setReimbursed(view.map((e) => e.id), val)) toast.success(val ? 'ติ๊กเคลียร์ทั้งเดือนแล้ว' : 'ยกเลิกเคลียร์ทั้งเดือนแล้ว')
  }

  async function remove(e: Expense) {
    if (await confirm({ title: 'ลบค่าใช้จ่าย', message: 'ลบรายการนี้? (ย้ายไปถังขยะ กู้คืนได้)' })) {
      if (await deleteExpense(e.id)) toast.success('บันทึกแล้ว')
    }
  }

  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card label="รวมที่สำรองจ่าย" value={money(summary.grandTotal)} />
        <Card
          label="⏳ ค้างเบิก (บริษัทยังไม่คืน)"
          value={money(outstanding)}
          color={outstanding > 0 ? '#b9791b' : '#1a9c6b'}
          tint={outstanding > 0}
          sub={outstanding > 0 ? `ค้าง ${summary.outstandingMonths} เดือน` : 'เคลียร์ครบแล้ว 🎉'}
        />
        <Card label="✅ เบิกคืนแล้ว" value={money(summary.reimbursedTotal)} color="#1a9c6b" />
        <Card label="เฉลี่ย/เดือน" value={money(summary.avgPerMonth)} />
      </div>

      <CoinBlock month={filter === 'all' ? bangkokMonthKey() : filter} />

      <ExpenseChart bars={chartBars(summary, filter)} onPick={setMonth} />

      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => setDlg({ expense: null })}>+ เพิ่มค่าใช้จ่าย</Button>
        <select aria-label="เดือน" className={selectCls} value={filter} onChange={(e) => setMonth(e.target.value)}>
          <option value="all">ทุกเดือน</option>
          {optionKeys.map((k) => {
            const t = summary.byMonth[k] ?? { total: 0, reimbursed: 0 }
            return <option key={k} value={k}>{isCleared(t) ? '✅' : '⏳'} {monthLabel(k)} · {money(t.total)}</option>
          })}
        </select>
        {filter !== 'all' && <Button type="button" variant="ghost" onClick={() => setMonth('all')}>✕ ดูทุกเดือน</Button>}
      </div>

      {monthTotals && view.length > 0 && (
        <MonthBanner month={filter} totals={monthTotals} canTick={view.every((e) => canEditExpense(me, e))} onTick={(v) => void tickMonth(v)} />
      )}

      {view.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {platformChips(view).map((c) => <Chip key={c.platform} value={fmtNum(c.total)} label={c.platform} />)}
          <Chip tone="blue" value={fmtNum(viewTotal)} label={filter === 'all' ? 'รวมทั้งหมด' : 'รวมเดือนนี้'} />
          {viewTotal > viewReimb && <Chip tone="amber" value={fmtNum(viewTotal - viewReimb)} label="ค้างเบิก" />}
        </div>
      )}

      {view.length === 0 ? (
        <p className="py-8 text-center text-muted-foreground">
          {expenses.length === 0 ? 'ยังไม่มีรายการค่าใช้จ่าย — กดปุ่ม "+ เพิ่มค่าใช้จ่าย"' : 'ไม่มีรายการในเดือนที่เลือก'}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-center font-medium">เบิกคืน</th>
                <th className="px-3 py-2 font-medium">วันที่</th>
                <th className="px-3 py-2 font-medium">แพลตฟอร์ม</th>
                <th className="px-3 py-2 text-right font-medium">จำนวนเงิน</th>
                <th className="px-3 py-2 font-medium">หมายเหตุ</th>
                <th className="px-3 py-2 font-medium"><span className="sr-only">จัดการ</span></th>
              </tr>
            </thead>
            <tbody>
              {view.map((e) => {
                const canEdit = canEditExpense(me, e)
                return (
                  <tr key={e.id} className="border-t" style={e.reimbursed ? { opacity: 0.65 } : undefined}>
                    <td className="px-3 py-2 text-center">
                      <input
                        type="checkbox"
                        title="บริษัทเคลียร์คืนแล้ว"
                        aria-label={`เบิกคืน ${e.platform}`}
                        checked={e.reimbursed}
                        disabled={!canEdit}
                        onChange={() => void setReimbursed([e.id], !e.reimbursed)}
                      />
                    </td>
                    <td className="px-3 py-2">{e.date || '—'}</td>
                    <td className="px-3 py-2 font-semibold">{e.platform}</td>
                    <td className="px-3 py-2 text-right">{fmtNum(e.amount)}</td>
                    <td className="px-3 py-2 text-muted-foreground">{e.note || '—'}</td>
                    <td className="whitespace-nowrap px-3 py-2">
                      {canEdit && (
                        <>
                          <Button type="button" size="sm" variant="ghost" title="แก้ไข" aria-label="แก้ไข" onClick={() => setDlg({ expense: e })}>✎</Button>
                          <Button type="button" size="sm" variant="ghost" aria-label="ลบ" onClick={() => void remove(e)}>✕</Button>
                        </>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {dlg && <ExpenseDialog key={dlg.expense?.id ?? 'new'} expense={dlg.expense} onClose={() => setDlg(null)} />}
    </div>
  )
}
