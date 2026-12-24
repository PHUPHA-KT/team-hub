import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useMe } from '@/features/auth/useMe'
import { useTeams } from '@/features/admin/teams/api'
import { useStories } from '@/features/work/api'
import { LastEpBadge } from '@/features/work/components/LastEpBadge'
import { SourceBadge } from '@/features/work/components/SourceBadge'
import { TeamBadge } from '@/features/work/components/TeamBadge'
import { isLeadOf } from '@/lib/permissions'
import { DROP_META } from '@/lib/work/colors'
import { linkHostLabel, nameMatches, safeUrl } from '@/lib/work/stories'
import { lcIsDue } from '@/lib/work/time'
import { compareLc, compareStories } from './allLogic'
import { LcCell } from './LcCell'
import { NameCell } from './NameCells'
import { NewAndScheduleHits } from './NewAndScheduleHits'
import { TrashList } from './TrashList'
import { Input } from '@/components/ui/input'

type LcFilter = 'due' | 'never' | 'all'
const chip = (on: boolean) =>
  `rounded-full border px-3 py-1 text-xs ${on ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card hover:bg-muted'}`

export function AllStoriesPage() {
  const { data: me } = useMe()
  const { data: stories = [] } = useStories(null)
  const { data: teams = [] } = useTeams()
  const [params] = useSearchParams()
  const q = params.get('q') ?? ''
  const [search, setSearch] = useState(q)
  const [seenQ, setSeenQ] = useState(q)
  if (q !== seenQ) {
    // A new global search while already on this page replaces the local search.
    setSeenQ(q)
    setSearch(q)
  }
  const [lcMode, setLcMode] = useState(false)
  const [lcFilter, setLcFilter] = useState<LcFilter>('due')
  const [trash, setTrash] = useState(false)
  const [now] = useState(() => new Date()) // day-granular LC counts; fixed per visit

  const names = useMemo(() => new Map(teams.flatMap((t) => [...t.members, ...t.helpers].map((m) => [m.personId, m.name] as const))), [teams])

  const active = stories.filter((s) => !s.dropped)
  const dueCount = active.filter((s) => lcIsDue(s.lcCheckedAt, now)).length
  const neverCount = active.filter((s) => !s.lcCheckedAt).length

  const rows = useMemo(() => {
    const t = now
    let list = stories.filter((s) => nameMatches(s, search))
    if (lcMode) {
      list = list.filter((s) => !s.dropped)
      if (lcFilter === 'due') list = list.filter((s) => lcIsDue(s.lcCheckedAt, t))
      else if (lcFilter === 'never') list = list.filter((s) => !s.lcCheckedAt)
      return [...list].sort((a, b) => compareLc(a, b, t))
    }
    return [...list].sort(compareStories)
  }, [stories, search, lcMode, lcFilter, now])

  if (!me) return null
  const canTrash = me.isAdmin || me.teams.some((t) => t.role === 'lead')
  const droppedTotal = stories.filter((s) => s.dropped).length
  const empty = stories.length === 0 ? 'ยังไม่มีเรื่อง' : lcMode && !search ? 'ไม่มีเรื่องที่ถึงรอบเช็ค 🎉' : 'ไม่พบเรื่องที่ตรงกับคำค้น'

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <Input className="max-w-xs" placeholder="ค้นหารหัสหรือชื่อเรื่อง..." value={search} onChange={(e) => setSearch(e.target.value)} />
        <span className="text-sm text-muted-foreground">
          {rows.length} / {stories.length} เรื่อง{droppedTotal > 0 ? ` · ดรอป ${droppedTotal}` : ''}
        </span>
        <button type="button" className={chip(lcMode)} title="ไล่เช็คว่าเรื่องไหนมีลิขสิทธิ์ (LC) แล้ว" onClick={() => setLcMode((v) => !v)}>
          {lcMode ? '🔎 เช็ค LC ✕' : '🔎 เช็ค LC'}
        </button>
        {canTrash && (
          <button type="button" className={chip(trash)} onClick={() => setTrash((v) => !v)}>🗑 ลบแล้ว (30 วัน)</button>
        )}
      </div>

      {lcMode && (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={chip(lcFilter === 'due')} onClick={() => setLcFilter('due')}>ถึงรอบเช็ค ({dueCount})</button>
          <button type="button" className={chip(lcFilter === 'never')} onClick={() => setLcFilter('never')}>ยังไม่เคยเช็ค ({neverCount})</button>
          <button type="button" className={chip(lcFilter === 'all')} onClick={() => setLcFilter('all')}>ทั้งหมด ({active.length})</button>
          <span className="text-xs text-muted-foreground">
            เช็คแล้ว {active.length - dueCount} / {active.length} เรื่อง · เช็คซ้ำทุก 30 วัน · ไม่รวมเรื่องที่ดรอป
          </span>
        </div>
      )}

      {trash && canTrash && <TrashList me={me} />}

      <div className="overflow-x-auto rounded-md border border-border bg-card">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs text-muted-foreground">
              <th className="px-3 py-2">รหัส</th>
              <th className="px-3 py-2">ชื่อเรื่อง</th>
              <th className="px-3 py-2">ตอนล่าสุด</th>
              <th className="px-3 py-2">ลิงก์ต้นทาง</th>
              {lcMode && <th className="px-3 py-2">เช็ค LC</th>}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr><td colSpan={lcMode ? 5 : 4} className="px-3 py-6 text-center text-muted-foreground">{empty}</td></tr>
            )}
            {rows.map((s) => {
              const drop = s.dropped ? DROP_META[s.dropped] : null
              return (
                <tr key={s.id} data-testid={`all-row-${s.id}`} className={`border-b border-border last:border-0 align-top ${drop ? 'opacity-70' : ''}`}>
                  <td className="px-3 py-2 font-mono">
                    <div data-testid="code">{s.code || '—'}</div>
                    {teams.length > 1 && <TeamBadge teams={teams} teamId={s.teamId} />}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap items-start gap-2">
                      <NameCell story={s} canEdit={isLeadOf(me, s.teamId)} />
                      {drop && (
                        <span className="rounded px-1.5 py-0.5 text-[10px] font-semibold" style={{ background: drop.bg, color: drop.fg }}>{drop.label}</span>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-2"><LastEpBadge story={s} readOnly={me.isBackup} /></td>
                  <td className="px-3 py-2">
                    {s.link ? (
                      <span className="flex items-center gap-1.5">
                        <SourceBadge link={s.link} />
                        <a className="text-primary hover:underline" href={safeUrl(s.link)} target="_blank" rel="noopener noreferrer" title={s.link}>
                          {linkHostLabel(s.link)} ↗
                        </a>
                      </span>
                    ) : '—'}
                  </td>
                  {lcMode && (
                    <td className="px-3 py-2">
                      <LcCell story={s} byName={s.lcCheckedBy ? (names.get(s.lcCheckedBy) ?? '—') : null} disabled={me.isBackup} now={now} />
                    </td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <NewAndScheduleHits search={search} teams={teams} />
    </div>
  )
}
