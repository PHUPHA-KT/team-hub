import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useTeams } from '@/features/admin/teams/api'
import { useMe } from '@/features/auth/useMe'
import { deleteCoinUse, restoreCoinUse, useCoinPlatforms, useCoinTotals, useCoinUsage, useExpenses } from '@/features/money/api'
import type { CoinUse } from '@/features/money/types'
import { useStories } from '@/features/work/api'
import { useConfirm } from '@/features/work/components/ConfirmDialog'
import { coinStats, teamCoinCost } from '@/lib/money/coins'
import { fmtNum, money, monthLabel, rateLabel } from '@/lib/money/format'
import { canRestoreTeamRow, isLeadOf } from '@/lib/permissions'
import { fmtBangkok } from '@/lib/audit/summary'
import { CoinOpeningDialog } from './CoinOpeningDialog'
import { CoinUseDialog } from './CoinUseDialog'

const NOTE = 'นับตั้งแต่ตั้งยอดคงเหลือ (หรือตั้งแต่เริ่มใส่จำนวนเหรียญ ถ้ายังไม่ได้ตั้ง) · ใส่ตอนค้าง 1 ตอน = ใช้เหรียญตามเว็บ (Ridi 300 · Toptoon 3 · Mr.Blue 300 · Lezhin ตั้งรายเรื่อง ค่าเริ่มต้น 3) · คงเหลือไม่ตรงกับในแอป = มีตอนที่ลืมใส่'

export function CoinBlock({ month }: { month: string }) {
  const { data: me } = useMe()
  const { data: teams = [] } = useTeams()
  const { data: platforms = [] } = useCoinPlatforms()
  const { data: expenses = [] } = useExpenses()
  const { data: totals = {} } = useCoinTotals()
  const { data: usage = [] } = useCoinUsage(month)
  const { data: stories = [] } = useStories(null)
  const confirm = useConfirm()
  const [open, setOpen] = useState(false)
  const [dlg, setDlg] = useState(false)
  const [openingDlg, setOpeningDlg] = useState(false)
  if (!me) return null

  const stats = coinStats(expenses, totals, platforms)
  const rows = usage.filter((u) => !u.deletedAt && u.date.slice(0, 7) === month)
  const sorted = [...rows].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const platLabel = (k: string) => platforms.find((p) => p.key === k)?.label ?? k
  const teamName = (id: string) => teams.find((t) => t.id === id)?.name ?? 'ทีม?'
  const codeOf = new Map(stories.map((s) => [s.id, s.code]))

  const visible = teams.filter((t) => isLeadOf(me, t.id))
  const writable = teams.filter((t) => canRestoreTeamRow(me, t.id))
  const known = new Set(teams.map((t) => t.id))
  const extra = [...new Set(rows.map((u) => u.teamId))].filter((id) => !known.has(id))
  const cards = [...visible.map((t) => ({ id: t.id, name: t.name })), ...extra.map((id) => ({ id, name: 'ทีม?' }))]
  const hasRow = (k: string) => Boolean(stats[k]?.bought || stats[k]?.used || stats[k]?.opening !== null)
  const showTable = me.isAdmin || platforms.some((p) => hasRow(p.key))

  async function remove(u: CoinUse) {
    const code = (u.storyId && codeOf.get(u.storyId)) || platLabel(u.platform)
    if (await confirm({ title: 'ลบรายการ', message: `ลบรายการใช้ ${fmtNum(u.coins)} เหรียญ (${code})?` })) {
      if (await deleteCoinUse(u.id)) toast.success('ลบแล้ว — กู้คืนได้ในถังขยะ')
    }
  }

  /** Free episode charged by mistake: drops the automatic charge only, the episode stays in the backlog. */
  async function waive(u: CoinUse) {
    const what = [(u.storyId && codeOf.get(u.storyId)) || platLabel(u.platform), u.eps.join(', ')].filter(Boolean).join(' · ')
    if (!(await confirm({ title: 'ไม่คิดเหรียญ', message: `คืน ${fmtNum(u.coins)} เหรียญของ ${what}? ตอนนี้ยังอยู่ในคิวงานเหมือนเดิม` }))) return
    if (await deleteCoinUse(u.id)) {
      toast.success('ไม่คิดเหรียญตอนนี้แล้ว', { duration: 10_000, action: { label: 'เลิกทำ', onClick: () => void restoreCoinUse(u.id) } })
    }
  }

  return (
    <section className="grid gap-3 rounded-lg border bg-card p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-base font-semibold">🪙 เหรียญ — แยกตามทีม</h2>
        {me.isAdmin && (
          <Button type="button" size="sm" variant="outline" className="ml-auto" onClick={() => setOpeningDlg(true)}>ตั้งยอดคงเหลือ</Button>
        )}
        {writable.length > 0 && (
          <Button type="button" size="sm" variant="outline" className={me.isAdmin ? undefined : 'ml-auto'} onClick={() => setDlg(true)}>+ ใช้เหรียญ (ใส่เอง)</Button>
        )}
      </div>

      {showTable && (
        <div className="grid gap-1">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-2 py-1 font-medium">เว็บ</th>
                  <th className="px-2 py-1 font-medium">บาท/เหรียญ (เฉลี่ย)</th>
                  <th className="px-2 py-1 text-right font-medium">ยอดตั้ง</th>
                  <th className="px-2 py-1 text-right font-medium">เติม</th>
                  <th className="px-2 py-1 text-right font-medium">ใช้</th>
                  <th className="px-2 py-1 text-right font-medium">คงเหลือตามระบบ</th>
                </tr>
              </thead>
              <tbody>
                {platforms.filter((p) => me.isAdmin || hasRow(p.key)).map((p) => {
                  const s = stats[p.key]!
                  return (
                    <tr key={p.key} className="border-t">
                      <td className="px-2 py-1 font-semibold">{p.label}</td>
                      <td className="px-2 py-1">
                        {s.rateSource === 'topups' && rateLabel(s.rate)}
                        {s.rateSource === 'packs' && (
                          <span title="ยังไม่มียอดเติมที่ใส่เหรียญ — ใช้ราคาเฉลี่ยจากตารางแพ็กในหลังบ้าน › เหรียญ">
                            ≈ {rateLabel(s.rate)} <span className="text-xs text-muted-foreground">(ตารางแพ็ก)</span>
                          </span>
                        )}
                        {s.rateSource === 'none' && (
                          <span className="text-destructive">ยังไม่มีราคา — ใส่เหรียญในยอดเติม หรือราคาบาทในตารางแพ็ก</span>
                        )}
                      </td>
                      <td className="px-2 py-1 text-right">
                        {s.opening === null ? '—' : (
                          <span title={s.openingAt ? `ตั้งเมื่อ ${fmtBangkok(s.openingAt)}` : undefined}>
                            {fmtNum(s.opening)}
                            {s.openingAt && <span className="block text-xs text-muted-foreground">{fmtBangkok(s.openingAt)}</span>}
                          </span>
                        )}
                      </td>
                      <td className="px-2 py-1 text-right">{fmtNum(s.boughtSince)}</td>
                      <td className="px-2 py-1 text-right">{fmtNum(s.used)}</td>
                      <td className="px-2 py-1 text-right">
                        <span className={s.remaining < 0 ? 'text-destructive' : undefined}>{fmtNum(s.remaining)} {p.unit}</span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground">{NOTE}</p>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map((t) => {
          const c = teamCoinCost(rows, stats, t.id)
          const parts = Object.entries(c.coinsByPlatform).map(([k, v]) => `${platLabel(k)} ${fmtNum(v)}`)
          return (
            <div key={t.id} className="grid gap-0.5 rounded-lg border p-3">
              <span className="text-xs text-muted-foreground">🪙 {t.name} ใช้ไป ({monthLabel(month)})</span>
              <span className="text-xl font-semibold">≈ {money(c.baht)}</span>
              <span className="text-xs text-muted-foreground">{parts.length ? parts.join(' · ') : 'ยังไม่มี'}</span>
            </div>
          )
        })}
      </div>

      <div>
        <Button type="button" variant="ghost" size="sm" onClick={() => setOpen((o) => !o)}>
          {open ? '▲ ซ่อนรายการ' : `▼ รายการใช้ (${rows.length})`}
        </Button>
        {open && (sorted.length === 0 ? (
          <p className="py-3 text-center text-sm text-muted-foreground">ยังไม่มีรายการ</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-2 py-1 font-medium">วันที่</th>
                  <th className="px-2 py-1 font-medium">ทีม</th>
                  <th className="px-2 py-1 font-medium">เว็บ</th>
                  <th className="px-2 py-1 font-medium">เรื่อง / ตอน</th>
                  <th className="px-2 py-1 text-right font-medium">เหรียญ</th>
                  <th className="px-2 py-1 font-medium">โดย</th>
                  <th className="px-2 py-1"><span className="sr-only">จัดการ</span></th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((u) => {
                  const story = (u.storyId && codeOf.get(u.storyId)) || '—'
                  const what = story + (u.eps.length ? ` · ${u.eps.join(', ')}` : '') + (u.note ? ` · ${u.note}` : '')
                  return (
                    <tr key={u.id} className="border-t">
                      <td className="px-2 py-1">{u.date}</td>
                      <td className="px-2 py-1">{teamName(u.teamId)}</td>
                      <td className="px-2 py-1">{platLabel(u.platform)}</td>
                      <td className="px-2 py-1">{what}</td>
                      <td className="px-2 py-1 text-right">{fmtNum(u.coins)}</td>
                      <td className="px-2 py-1">{u.byName || '—'}</td>
                      <td className="px-2 py-1">
                        {/* Auto rows (from adding a backlog episode) never reach the trash, so waiving one offers undo in the toast. */}
                        {u.backlogEpId && canRestoreTeamRow(me, u.teamId) && (
                          <Button type="button" size="sm" variant="ghost" title="ตอนฟรี — คืนเหรียญของตอนนี้" onClick={() => void waive(u)}>ไม่คิดเหรียญ</Button>
                        )}
                        {!u.backlogEpId && canRestoreTeamRow(me, u.teamId) && (
                          <Button type="button" size="sm" variant="ghost" title="ลบรายการนี้ (บันทึกผิด)" aria-label="ลบรายการนี้" onClick={() => void remove(u)}>✕</Button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ))}
      </div>

      {dlg && <CoinUseDialog teams={writable} platforms={platforms} onClose={() => setDlg(false)} />}
      {openingDlg && <CoinOpeningDialog platforms={platforms} stats={stats} onClose={() => setOpeningDlg(false)} />}
    </section>
  )
}
