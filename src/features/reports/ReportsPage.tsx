import { useMemo, useState } from 'react'
import { useMe, type Me } from '@/features/auth/useMe'
import { useCoinPlatforms, useCoinTotals, useExpenses } from '@/features/money/api'
import { usePrefs } from '@/features/shell/usePrefs'
import { coinStats } from '@/lib/money/coins'
import { oldestOpen, openNow, openSeries } from '@/lib/reports/backlog'
import { moneyByMonth } from '@/lib/reports/money'
import { PERIODS, periodOf, type PeriodKey } from '@/lib/reports/period'
import { reportTeamIds } from '@/lib/reports/scope'
import { problemStories, workByPerson } from '@/lib/reports/work'
import { canSeeMoney } from '@/lib/permissions'
import { useMoneyReport, useWorkReport } from './api'
import { MoneySection, OpenBacklog, ProblemStories, WorkByPerson } from './Sections'

/** Reports (รายงาน): work per person, problem stories, open backlog and — for leads and admins — money. */
export function ReportsPage() {
  const { data: me } = useMe()
  if (!me) return null
  return <ReportsView me={me} />
}

function ReportsView({ me }: { me: Me }) {
  const { prefs } = usePrefs()
  const [key, setKey] = useState<PeriodKey>('this')
  const period = useMemo(() => periodOf(key), [key])
  const teamIds = reportTeamIds(me, prefs.viewTeamId)
  const scopeKey = teamIds ? teamIds.join(',') : '*'
  const seeMoney = canSeeMoney(me)

  const work = useWorkReport(period, teamIds)
  const moneyQ = useMoneyReport(period, teamIds, seeMoney)
  const expenses = useExpenses()
  const platforms = useCoinPlatforms()
  const totals = useCoinTotals()

  const people = work.data?.people
  const nameOf = (id: string | null) => (id === null ? 'ไม่ระบุคน' : (people?.[id] ?? 'ไม่ทราบชื่อ'))

  const report = useMemo(() => {
    if (!work.data) return null
    const { stories, statuses, eps } = work.data
    const names = work.data.people
    const nm = (id: string | null) => (id === null ? 'ไม่ระบุคน' : (names[id] ?? 'ไม่ทราบชื่อ'))
    return {
      byPerson: workByPerson({ stories, statuses, eps, period, nameOf: nm }),
      problems: problemStories(stories, statuses, period),
      openNow: openNow(stories, eps),
      series: openSeries(stories, eps, period),
      oldest: oldestOpen(stories, eps),
    }
  }, [work.data, period])

  const money = useMemo(() => {
    if (!seeMoney || !moneyQ.data || !expenses.data || !platforms.data || !totals.data) return null
    const scope = scopeKey === '*' ? null : new Set(scopeKey.split(','))
    return moneyByMonth({
      months: period.months,
      usage: moneyQ.data.usage,
      income: moneyQ.data.income,
      expenses: expenses.data,
      stats: coinStats(expenses.data, totals.data, platforms.data),
      teamOk: (id) => !scope || scope.has(id),
    })
  }, [seeMoney, moneyQ.data, expenses.data, platforms.data, totals.data, period, scopeKey])

  return (
    <div className="grid gap-4">
      <h1 className="text-lg font-semibold">📊 รายงาน</h1>
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="ช่วงเวลา" className="inline-flex overflow-hidden rounded-lg border border-border text-sm">
          {PERIODS.map((p) => (
            <button
              key={p.key}
              type="button"
              aria-pressed={key === p.key}
              onClick={() => setKey(p.key)}
              className={`px-3 py-1.5 ${key === p.key ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'}`}
            >
              {p.label}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">ข้อมูลนับจากที่ย้ายมาเว็บใหม่ (14/12/2026) ก่อนหน้านั้นเป็นข้อมูลจากเว็บเก่า</p>
      </div>
      {work.isLoading && <p className="text-sm text-muted-foreground">กำลังโหลด...</p>}
      {work.isError && <p className="text-sm text-destructive">โหลดรายงานไม่สำเร็จ</p>}
      {report && (
        <>
          <WorkByPerson rows={report.byPerson} months={period.months} nameOf={nameOf} />
          <ProblemStories rows={report.problems} nameOf={nameOf} />
          <OpenBacklog now={report.openNow} series={report.series} oldest={report.oldest} nameOf={nameOf} />
        </>
      )}
      {seeMoney && (moneyQ.isError || expenses.isError || platforms.isError || totals.isError) && <p className="text-sm text-destructive">โหลดข้อมูลเงินไม่สำเร็จ</p>}
      {seeMoney && money && <MoneySection rows={money.rows} total={money.total} />}
    </div>
  )
}
