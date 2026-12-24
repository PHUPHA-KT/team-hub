import { useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useTeams } from '@/features/admin/teams/api'
import { useMe, type Me } from '@/features/auth/useMe'
import { useConfirm } from '@/features/work/components/ConfirmDialog'
import { canRestoreTeamRow, isLeadOf } from '@/lib/permissions'
import { newLedgerKey, unlinkLedger, useTeamLedgers, type TeamLedger } from './api'
import { baht, defaultRound, type LedgerSummary } from './summary'
import { TEMPLATE_COPY_URL } from './template'

const RED = '#c0392b'
const STORIES_SHOWN = 10
const selectCls = 'h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'
const linkCls = 'inline-flex h-8 items-center rounded-lg border border-input px-2.5 text-sm font-medium hover:bg-muted'
const th = 'whitespace-nowrap px-2 py-1 text-left font-medium text-muted-foreground'
const thNum = 'whitespace-nowrap px-2 py-1 text-right font-medium text-muted-foreground'
const td = 'px-2 py-1'
const num = 'whitespace-nowrap px-2 py-1 text-right tabular-nums'

export function LedgerPage() {
  const { data: me } = useMe()
  if (!me) return null
  return <LedgerView me={me} />
}

function LedgerView({ me }: { me: Me }) {
  const { data: teams = [] } = useTeams()
  const { data: ledgers, isPending, error } = useTeamLedgers()
  const [picked, setPicked] = useState('')
  const mine = teams.filter((t) => isLeadOf(me, t.id))
  const team = mine.find((t) => t.id === picked) ?? mine[0]

  if (isPending) return <p className="text-sm text-muted-foreground">กำลังโหลด…</p>
  if (error) return <p role="alert" className="text-sm" style={{ color: RED }}>โหลดบัญชีทีมไม่ได้: {error.message}</p>
  if (!team) return <p className="text-sm text-muted-foreground">ยังไม่มีทีมที่คุณเป็นหัวหน้า</p>
  const ledger = ledgers.find((l) => l.teamId === team.id)

  return (
    <div className="grid gap-4">
      {mine.length > 1 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="เลือกทีม">
          {mine.map((t) => (
            <Button key={t.id} type="button" variant={t.id === team.id ? 'secondary' : 'outline'} aria-pressed={t.id === team.id} onClick={() => setPicked(t.id)}>
              {t.name}
            </Button>
          ))}
        </div>
      )}
      <TeamLedgerView key={team.id} teamId={team.id} teamName={team.name} ledger={ledger} canManage={canRestoreTeamRow(me, team.id)} />
    </div>
  )
}

function TeamLedgerView({ teamId, teamName, ledger, canManage }: { teamId: string; teamName: string; ledger: TeamLedger | undefined; canManage: boolean }) {
  const [made, setMade] = useState<{ key: string; syncedAt: string | null } | null>(null)
  const [busy, setBusy] = useState(false)
  const confirm = useConfirm()
  const syncedAt = ledger?.syncedAt ?? null
  const synced = syncedAt !== null
  // Gone as soon as the sheet has sent something with it.
  const key = made && made.syncedAt === syncedAt ? made.key : ''

  async function makeKey() {
    if (synced && !(await confirm({ title: 'เปลี่ยนรหัสเชื่อม', message: `ชีตของ${teamName}ที่ใช้รหัสเดิมจะหยุดส่งยอด จนกว่าจะใส่รหัสใหม่ในชีต` }))) return
    setBusy(true)
    const k = await newLedgerKey(teamId)
    setBusy(false)
    if (k) setMade({ key: k, syncedAt })
  }
  async function unlink() {
    if (!(await confirm({ title: 'เลิกเชื่อมชีต', message: `ยอดของ${teamName}จะหายจากหน้านี้ ตัวชีตใน Google Sheets ยังอยู่ครบ` }))) return
    if (await unlinkLedger(teamId)) {
      setMade(null)
      toast.success('เลิกเชื่อมแล้ว')
    }
  }
  async function copyKey() {
    try {
      await navigator.clipboard.writeText(key)
      toast.success('คัดลอกรหัสแล้ว')
    } catch {
      toast.error('คัดลอกไม่ได้ เลือกข้อความแล้วคัดลอกเอง')
    }
  }

  const keyBox = key && (
    <div className="grid gap-2 rounded-lg border border-primary p-3 text-sm">
      <span>รหัสเชื่อมของ{teamName} (แสดงครั้งเดียว อย่าส่งต่อให้คนที่ไม่ได้ทำบัญชี)</span>
      <div className="flex flex-wrap items-center gap-2">
        <code data-testid="ledger-key" className="rounded bg-muted px-2 py-1 break-all">{key}</code>
        <Button type="button" variant="outline" onClick={() => void copyKey()}>คัดลอก</Button>
      </div>
      <span className="text-muted-foreground">ในชีต: เมนู บัญชีทีม → เชื่อมกับเว็บ → วางรหัสนี้</span>
    </div>
  )

  if (!ledger || syncedAt === null) {
    return (
      <Card title={`เริ่มใช้บัญชีของ${teamName}`}>
        {canManage ? (
          <ol className="grid list-decimal gap-3 pl-5 text-sm">
            <li>
              <p className="pb-1">สร้างชีตของทีมจากต้นแบบ แล้วกด "ทำสำเนา" ในหน้าที่เปิดขึ้นมา</p>
              <a className={linkCls} href={TEMPLATE_COPY_URL} target="_blank" rel="noreferrer">📒 สร้างชีตบัญชีทีม</a>
            </li>
            <li>
              <p className="pb-1">สร้างรหัสเชื่อมของทีมนี้</p>
              <Button type="button" disabled={busy} onClick={() => void makeKey()}>{ledger ? 'สร้างรหัสเชื่อมใหม่' : 'สร้างรหัสเชื่อม'}</Button>
            </li>
            <li>ในชีต เมนู บัญชีทีม → เชื่อมกับเว็บ → อนุญาตสิทธิ์ → วางรหัส ชื่อสมาชิกและเรื่องจะเข้าไปเอง</li>
          </ol>
        ) : <p className="text-sm text-muted-foreground">ทีมนี้ยังไม่ได้เชื่อมชีต</p>}
        {keyBox}
      </Card>
    )
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <a className={linkCls} href={ledger.sheetUrl} target="_blank" rel="noreferrer">📒 เปิดชีตบัญชี</a>
        {canManage && <Button type="button" variant="ghost" disabled={busy} onClick={() => void makeKey()}>เปลี่ยนรหัสเชื่อม</Button>}
        {canManage && <Button type="button" variant="ghost" onClick={() => void unlink()}>เลิกเชื่อม</Button>}
        <span className="text-sm text-muted-foreground">
          อัปเดตล่าสุด {new Date(syncedAt).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Bangkok' })} · แก้ตัวเลขได้ในชีตเท่านั้น
        </span>
      </div>
      {keyBox}
      {ledger.summary && ledger.summary.rounds.length > 0
        ? <Summary s={ledger.summary} />
        : <p className="text-sm text-muted-foreground">อ่านข้อมูลจากชีตไม่ได้ อาจเป็นชีตรุ่นเก่า ให้สร้างชีตใหม่จากต้นแบบ</p>}
    </>
  )
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid min-w-0 content-start gap-2 rounded-lg border border-border bg-card p-3">
      <h2 className="text-sm font-semibold">{title}</h2>
      {children}
    </section>
  )
}
function Table({ label, children }: { label: string; children: ReactNode }) {
  return <div className="overflow-x-auto"><table aria-label={label} className="w-full text-sm">{children}</table></div>
}
const red = (n: number) => (n < 0 ? { color: RED } : undefined)

function Summary({ s }: { s: LedgerSummary }) {
  const [picked, setPicked] = useState('')
  const [allStories, setAllStories] = useState(false)
  const round = s.rounds.find((r) => r.name === picked) ?? s.rounds.find((r) => r.name === defaultRound(s))!
  const stories = allStories ? round.stories : round.stories.slice(0, STORIES_SHOWN)
  const tiles: [string, number][] = [
    ['รายได้รวม', round.income], ['ค่าใช้จ่าย', round.expense], ['หลังหักทุกอย่าง', round.net], [`ได้คนละ (หาร ${s.sharers})`, round.each],
  ]
  const costs: [string, number][] = [
    ['ค่าโฆษณา Facebook', round.facebook], ['ค่าโฆษณา TikTok', round.tiktok], ['ค่าทำคลิป/ตัดต่อ', round.clips],
    ['ค่าตอน', round.episodes], ['ค่า Fixed', round.fixed], ['ค่าใช้จ่ายอื่น', round.other],
  ]

  return (
    <>
      <label className="flex items-center gap-2 text-sm">
        รอบ
        <select aria-label="รอบ" className={selectCls} value={round.name} onChange={(e) => setPicked(e.target.value)}>
          {s.rounds.toReversed().map((r) => <option key={r.name} value={r.name}>{r.name}{r.name === s.current ? ' (ปัจจุบัน)' : ''}</option>)}
        </select>
      </label>
      {round.warning && <p role="alert" className="text-sm" style={{ color: RED }}>ในชีต: {round.warning}</p>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map(([label, v]) => (
          <div key={label} className="grid gap-0.5 rounded-lg border bg-card p-3">
            <span className="text-xs text-muted-foreground">{label}</span>
            <span className="text-lg font-semibold tabular-nums sm:text-xl" style={red(v)}>{baht(v)}</span>
          </div>
        ))}
      </div>

      <Card title="ยอดของแต่ละคน (สะสมทุกรอบ)">
        <Table label="ยอดของแต่ละคน">
          <thead><tr><th className={th}>สมาชิก</th><th className={thNum}>คงเหลือ</th><th className={thNum}>ยอดยกมา</th><th className={thNum}>ส่วนแบ่ง</th><th className={thNum}>คืนเงินที่ออกก่อน</th><th className={thNum}>โอนไปแล้ว</th></tr></thead>
          <tbody>
            {s.people.map((p) => (
              <tr key={p.name} className="border-t border-border">
                <td className={td}>{p.name}</td>
                <td className={`${num} font-semibold`} style={red(p.left)}>{baht(p.left)}</td>
                <td className={num}>{baht(p.carried)}</td><td className={num}>{baht(p.share)}</td><td className={num}>{baht(p.refund)}</td><td className={num}>{baht(p.paid)}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={`รายได้แต่ละเว็บ · ${round.name}`}>
          <Table label="รายได้แต่ละเว็บ">
            <tbody>{s.sites.map((name, i) => <tr key={i} className="border-t border-border first:border-0"><td className={td}>{name}</td><td className={num}>{baht(round.sites[i] ?? 0)}</td></tr>)}</tbody>
          </Table>
        </Card>
        <Card title={`ค่าใช้จ่าย · ${round.name}`}>
          <Table label="ค่าใช้จ่าย">
            <tbody>{costs.map(([name, v]) => <tr key={name} className="border-t border-border first:border-0"><td className={td}>{name}</td><td className={num}>{baht(v)}</td></tr>)}</tbody>
          </Table>
        </Card>
      </div>

      <Card title={`รายได้แต่ละเรื่อง · ${round.name}`}>
        {round.stories.length === 0 ? <p className="text-sm text-muted-foreground">ยังไม่มีเรื่องที่มีรายได้ในรอบนี้</p> : (
          <Table label="รายได้แต่ละเรื่อง">
            <tbody>{stories.map((x, i) => <tr key={i} className="border-t border-border first:border-0"><td className={td}>{i + 1}. {x.name}</td><td className={num} style={red(x.total)}>{baht(x.total)}</td></tr>)}</tbody>
          </Table>
        )}
        {round.stories.length > STORIES_SHOWN && (
          <Button type="button" variant="ghost" className="justify-self-start" onClick={() => setAllStories((v) => !v)}>
            {allStories ? 'ย่อ' : `ดูทั้งหมด ${round.stories.length} เรื่อง`}
          </Button>
        )}
      </Card>

      <Card title="ทุกรอบ">
        <Table label="ทุกรอบ">
          <thead><tr><th className={th}>รอบ</th><th className={thNum}>รายได้</th><th className={thNum}>ค่าใช้จ่าย</th><th className={thNum}>หลังหัก</th><th className={thNum}>ได้คนละ</th></tr></thead>
          <tbody>
            {s.rounds.toReversed().map((r) => (
              <tr key={r.name} className="border-t border-border">
                <td className={`${td} whitespace-nowrap`}>{r.name}</td><td className={num}>{baht(r.income)}</td><td className={num}>{baht(r.expense)}</td>
                <td className={num} style={red(r.net)}>{baht(r.net)}</td><td className={num} style={red(r.each)}>{baht(r.each)}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
    </>
  )
}
