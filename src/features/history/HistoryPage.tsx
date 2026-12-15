import { useState } from 'react'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { useMe } from '@/features/auth/useMe'
import { canSeeMoney } from '@/lib/permissions'
import { fmtBangkok, rawChanges, summarizeAudit, TABLE_LABEL, type AuditRow, type HistoryType } from '@/lib/audit/summary'
import { fetchActorOptions, fetchHistoryPage, fetchTeamOptions, type Cursor, type HistoryFilters, type HistoryPage as Page } from './api'

const selectCls = 'h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'

const TYPES: { value: HistoryType; label: string; money?: boolean }[] = [
  { value: 'all', label: 'ทั้งหมด' },
  { value: 'work', label: 'งานประจำ' },
  { value: 'new', label: 'เรื่องใหม่' },
  { value: 'money', label: 'เงิน', money: true },
  { value: 'admin', label: 'หลังบ้าน' },
]

function HistoryItem({ row, page }: { row: AuditRow; page: Page }) {
  const [open, setOpen] = useState(false)
  const actor = row.user_id ? (page.actors[row.user_id] ?? 'ไม่ทราบชื่อ') : 'ระบบ'
  const story = row.story_id ? page.stories[row.story_id] : undefined
  const what = [TABLE_LABEL[row.table_name] ?? row.table_name, story, summarizeAudit(row, page.names)].filter(Boolean).join(' ')
  return (
    <li className="border-b border-border last:border-b-0">
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="w-full px-1 py-2 text-left text-sm hover:bg-muted/40">
        {`${fmtBangkok(row.at)} · ${actor} · ${what}`}
      </button>
      {open && (
        <ul className="mb-2 ml-3 grid gap-0.5 text-xs text-muted-foreground">
          {rawChanges(row, page.names).map((l, i) => <li key={i} className="break-words">{l}</li>)}
        </ul>
      )}
    </li>
  )
}

/** Global audit log (ประวัติ): who changed what, newest first, with server-side filters. */
export function HistoryPage() {
  const { data: me } = useMe()
  const [actor, setActor] = useState('')
  const [team, setTeam] = useState('')
  const [type, setType] = useState<HistoryType>('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [includeSystem, setIncludeSystem] = useState(false)

  const money = me ? canSeeMoney(me) : false
  const filters: HistoryFilters = { actor, team, type, from, to, includeSystem, canSeeMoney: money }
  const actors = useQuery({ queryKey: ['history_actors'], queryFn: fetchActorOptions, staleTime: 60_000 })
  const teams = useQuery({ queryKey: ['history_teams'], queryFn: fetchTeamOptions, staleTime: 60_000 })
  const q = useInfiniteQuery({
    queryKey: ['history', filters],
    enabled: !!me,
    staleTime: 0,
    initialPageParam: null as Cursor | null,
    queryFn: ({ pageParam }) => fetchHistoryPage(filters, pageParam),
    getNextPageParam: (last) => {
      const tail = last.rows[last.rows.length - 1]
      return last.more && tail ? { at: tail.at, id: tail.id } : undefined
    },
  })
  if (!me) return null
  const pages = q.data?.pages ?? []
  const empty = !q.isLoading && !q.isError && pages.every((p) => p.rows.length === 0)

  return (
    <div className="grid gap-4">
      <h1 className="text-lg font-semibold">📜 ประวัติ</h1>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label className="flex items-center gap-1">คน
          <select aria-label="คน" className={selectCls} value={actor} onChange={(e) => setActor(e.target.value)}>
            <option value="">ทั้งหมด</option>
            {(actors.data ?? []).map((a) => <option key={a.userId} value={a.userId}>{a.name}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-1">ทีม
          <select aria-label="ทีม" className={selectCls} value={team} onChange={(e) => setTeam(e.target.value)}>
            <option value="">ทั้งหมด</option>
            {(teams.data ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-1">ประเภท
          <select aria-label="ประเภท" className={selectCls} value={type} onChange={(e) => setType(e.target.value as HistoryType)}>
            {TYPES.filter((t) => !t.money || money).map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-1">จาก
          <input type="date" aria-label="จาก" className={selectCls} value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="flex items-center gap-1">ถึง
          <input type="date" aria-label="ถึง" className={selectCls} value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
        </label>
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={includeSystem} onChange={(e) => setIncludeSystem(e.target.checked)} />
          แสดงรายการจากระบบ (import)
        </label>
      </div>
      {q.isLoading && <p className="text-sm text-muted-foreground">กำลังโหลด...</p>}
      {q.isError && <p className="text-sm text-destructive">โหลดประวัติไม่สำเร็จ</p>}
      {empty && <p className="text-sm text-muted-foreground">ยังไม่มีประวัติในช่วงนี้</p>}
      {pages.some((p) => p.rows.length > 0) && (
        <ul className="rounded-md border border-border bg-card px-2">
          {pages.flatMap((p) => p.rows.map((r) => <HistoryItem key={r.id} row={r} page={p} />))}
        </ul>
      )}
      {q.hasNextPage && (
        <button type="button" disabled={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()} className="justify-self-center rounded-md border border-border px-3 py-1.5 text-sm hover:bg-muted disabled:opacity-50">
          โหลดเพิ่ม
        </button>
      )}
    </div>
  )
}
