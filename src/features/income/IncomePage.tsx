import { useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useTeams } from '@/features/admin/teams/api'
import { useMe, type Me } from '@/features/auth/useMe'
import {
  fetchIncomeMonths, importIncome, setIncome, useCoinPlatforms, useCoinTotals, useCoinUsage, useExpenses, useIncome,
} from '@/features/money/api'
import { useConfirm } from '@/features/work/components/ConfirmDialog'
import { useDeletedStories, useStories } from '@/features/work/api'
import { coinStats, storyCoinCost } from '@/lib/money/coins'
import { money, monthLabel, shiftMonth } from '@/lib/money/format'
import { incomeRows, teamIncomeCard, type IncomeRow } from '@/lib/money/income'
import { importConfirmText, incomeExportRows, planIncomeImport } from '@/lib/money/sheet'
import { canRestoreTeamRow, isLeadOf } from '@/lib/permissions'
import { bangkokMonthKey } from '@/lib/work/time'
import { downloadXlsx, readSheet } from './excel'
import type { Income } from '@/features/money/types'
import { IncomeTable } from './IncomeTable'

const selectCls = 'h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'
const RED = '#c0392b'

export function IncomePage() {
  const { data: me } = useMe()
  if (!me) return null
  return <IncomeView me={me} />
}

function IncomeView({ me }: { me: Me }) {
  const [params, setParams] = useSearchParams()
  const rawM = params.get('m')
  const month = rawM && /^\d{4}-(0[1-9]|1[0-2])$/.test(rawM) ? rawM : bangkokMonthKey()
  const [teamFilter, setTeamFilter] = useState('')
  const [showAll, setShowAll] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const confirm = useConfirm()

  const { data: allStories = [] } = useStories(null)
  const { data: deletedStories = [] } = useDeletedStories()
  const { data: teams = [] } = useTeams()
  const { data: income = [] } = useIncome(month)
  const { data: usage = [] } = useCoinUsage(month)
  const { data: totals = {} } = useCoinTotals()
  const { data: expenses = [] } = useExpenses()
  const { data: platforms = [] } = useCoinPlatforms()

  const visibleTeams = teams.filter((t) => isLeadOf(me, t.id))
  const visible = new Set(visibleTeams.map((t) => t.id))
  const teamOk = (id: string) => visible.has(id) && (!teamFilter || id === teamFilter)
  const teamName = (id: string) => teams.find((t) => t.id === id)?.name ?? ''

  const stats = coinStats(expenses, totals, platforms)
  const { rows, orphans } = incomeRows({
    stories: allStories,
    income,
    cost: storyCoinCost(usage, stats),
    teamOk,
    showAll,
  })

  const incomeTeam = new Map(income.map((i) => [i.storyId, i.teamId]))
  const canEdit = (r: IncomeRow) => canRestoreTeamRow(me, incomeTeam.get(r.story.id) ?? r.story.teamId)
  const deletedCode = new Map(deletedStories.map((s) => [s.id, s.code]))

  function setMonth(m: string) {
    setParams((p) => {
      const next = new URLSearchParams(p)
      next.set('m', m)
      return next
    }, { replace: true })
  }

  async function exportXlsx() {
    try {
      await downloadXlsx(
        `รายได้-${teamFilter ? teamName(teamFilter) : 'ทุกทีม'}-${month}.xlsx`,
        `รายได้ ${month}`,
        incomeExportRows(rows, month, teamName),
        [10, 14, 36, 10, 12, 12, 12],
      )
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'ส่งออกไม่ได้')
    }
  }

  async function onFile(file: File) {
    let sheet: unknown[][]
    try {
      sheet = await readSheet(file)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'อ่านไฟล์ไม่ได้')
      return
    }
    const first = planIncomeImport(sheet, {
      stories: allStories,
      canLead: (t) => isLeadOf(me, t),
      existing: [],
      fallbackMonth: month,
    })
    if ('error' in first) {
      toast.error('ไม่พบหัวตาราง — ต้องมีคอลัมน์ "รหัส" และ "รายได้"')
      return
    }
    let existing: Income[]
    try {
      existing = await fetchIncomeMonths(first.months)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'อ่านยอดเดิมไม่ได้')
      return
    }
    const plan = planIncomeImport(sheet, {
      stories: allStories,
      canLead: (t) => isLeadOf(me, t),
      existing,
      fallbackMonth: month,
    })
    if ('error' in plan) {
      toast.error('ไม่พบหัวตาราง — ต้องมีคอลัมน์ "รหัส" และ "รายได้"')
      return
    }
    if (plan.items.length === 0) {
      toast.error('ไม่มีแถวที่ใส่ได้' + (plan.notFound.length ? ` — ไม่พบรหัส: ${plan.notFound.slice(0, 5).join(', ')}` : ''))
      return
    }
    if (!(await confirm({ title: 'นำเข้ารายได้', message: importConfirmText(plan, file.name) }))) return
    const changed = plan.items.filter((i) => i.changed)
    const n = await importIncome(changed)
    if (n === null) return
    toast.success(`นำเข้าแล้ว ${n} เรื่อง`)
    if (plan.months.length === 1) setMonth(plan.months[0]!)
  }

  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {visibleTeams.map((t) => {
          const c = teamIncomeCard(income, usage, stats, t.id)
          return (
            <div key={t.id} className={`grid gap-0.5 rounded-lg border bg-card p-3 ${teamFilter === t.id ? 'border-primary' : ''}`}>
              <span className="text-xs text-muted-foreground">{t.name} · {monthLabel(month)}</span>
              <span className="text-xl font-semibold" style={c.net < 0 ? { color: RED } : undefined}>{money(c.net)}</span>
              <span className="text-xs text-muted-foreground">{`รายได้ ${money(c.income)} − ค่าเหรียญ ${money(c.cost)}`}</span>
            </div>
          )
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" aria-label="เดือนก่อน" onClick={() => setMonth(shiftMonth(month, -1))}>◀</Button>
        <input
          type="month"
          aria-label="เดือน"
          className={selectCls}
          value={month}
          onChange={(e) => e.target.value && setMonth(e.target.value)}
        />
        <Button type="button" variant="outline" aria-label="เดือนถัดไป" onClick={() => setMonth(shiftMonth(month, 1))}>▶</Button>
        <select aria-label="ทีม" className={selectCls} value={teamFilter} onChange={(e) => setTeamFilter(e.target.value)}>
          <option value="">ทุกทีม</option>
          {visibleTeams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <Button type="button" variant={showAll ? 'secondary' : 'outline'} onClick={() => setShowAll((v) => !v)}>
          {showAll ? '✓ ' : ''}รวมเรื่องดรอป/จบ
        </Button>
        <Button type="button" variant="ghost" title="ดาวน์โหลดตารางเดือนนี้เป็นไฟล์ Excel" onClick={() => void exportXlsx()}>📤 Export Excel</Button>
        <Button
          type="button"
          variant="ghost"
          title="นำเข้ายอดรายได้จากไฟล์ Excel/CSV: ต้องมีคอลัมน์ รหัส และ รายได้ (เดือน ไม่บังคับ)"
          onClick={() => fileRef.current?.click()}
        >
          📥 Import Excel
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept=".xlsx,.csv"
          hidden
          data-testid="income-file"
          onChange={(e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (f) void onFile(f)
          }}
        />
      </div>

      <p className="text-sm text-muted-foreground">
        กรอกรายได้ของแต่ละเรื่องในเดือนนี้ (บาท) — บันทึกเองเมื่อกดออกจากช่อง · ค่าเหรียญคิดจากตอนที่ใส่ตอนค้างในเดือนนี้ × ราคาเฉลี่ยต่อเหรียญ ·{' '}
        {teamFilter ? `แสดงเฉพาะ${teamName(teamFilter)}` : 'แสดงทุกทีม'}
      </p>

      <IncomeTable
        rows={rows}
        orphans={orphans}
        canEdit={canEdit}
        orphanCode={(id) => deletedCode.get(id) ?? '—'}
        teamName={teamName}
        showTeam={!teamFilter && visibleTeams.length > 1}
        onSave={(id, v) => void setIncome(id, month, v)}
      />
    </div>
  )
}
