import { useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { supabase } from '@/lib/supabase'
import { epLabel } from '@/lib/work/episodes'
import { DROP_META, STATUS_META } from '@/lib/work/colors'
import { thaiDateLabel } from '@/lib/work/time'
import type { DropReason, Status, Story } from './types'
import { storyLabel } from './components/useFinishEp'

interface AuditRow {
  id: number
  at: string
  user_id: string | null
  table_name: string
  row_id: string | null
  action: string
  diff: Record<string, unknown> | null
}

type Summarizable = Pick<AuditRow, 'table_name' | 'action' | 'row_id' | 'diff'>

const FIELD_LABEL: Record<string, string> = {
  code: 'รหัส', name: 'ชื่อ', orig_name: 'ชื่อต้นฉบับ', person_id: 'คนทำ', team_id: 'ทีม', days: 'วัน', month_dates: 'วันที่ของเดือน',
  link: 'link', gdrive: 'drive', last_ep: 'ตอนล่าสุด', coins_per_ep: 'เหรียญต่อตอน',
}
const SKIP = new Set(['updated_at', 'created_at', 'month_dates_since', 'code_keys', 'chain_id'])

const show = (v: unknown): string => (v === null || v === undefined || v === '' ? '—' : Array.isArray(v) ? v.join(', ') : String(v))
/** Update diffs are `{field: [old, new]}`; insert/delete diffs are the plain row. */
const pair = (v: unknown): [unknown, unknown] => (Array.isArray(v) && v.length === 2 ? [v[0], v[1]] : [undefined, v])
const statusLabel = (s: unknown) => STATUS_META[s as Status]?.label ?? show(s)

function summarizeStatus(r: Summarizable, d: Record<string, unknown>): string {
  const day = typeof d.day === 'string' ? d.day : (r.row_id?.split(':')[2] ?? '')
  const next = r.action === 'delete' ? 'pending' : pair(d.status)[1] // pending is the absence of a row
  return `สถานะ ${day} → ${statusLabel(next)}`
}

function summarizeBacklog(r: Summarizable, d: Record<string, unknown>): string {
  const ep = typeof d.ep === 'string' ? d.ep : null
  if (r.action === 'insert') return `เพิ่มตอนค้าง ${ep ? epLabel(ep) : ''}`.trim()
  if (r.action === 'delete') return 'ลบตอนค้าง'
  const [, done] = pair(d.done_at)
  if ('done_at' in d) return done ? (ep ? `ทำ${epLabel(ep)} แล้ว` : 'ทำตอนค้างแล้ว') : 'ยกเลิกทำตอนค้าง'
  if ('deleted_at' in d) return pair(d.deleted_at)[1] ? 'ลบตอนค้าง' : 'กู้คืนตอนค้าง'
  return generic(d)
}

type Names = Record<string, string>
const ID_FIELDS = new Set(['person_id', 'team_id'])

function generic(d: Record<string, unknown>, names: Names = {}): string {
  return Object.entries(d)
    .filter(([k]) => !SKIP.has(k))
    .map(([k, v]) => {
      const [o, n] = pair(v)
      const f = ID_FIELDS.has(k) ? (x: unknown) => (typeof x === 'string' ? names[x] ?? '—' : '—') : show
      return `${FIELD_LABEL[k] ?? k}: ${f(o)} → ${f(n)}`
    })
    .join(' · ')
}

function summarizeStory(r: Summarizable, d: Record<string, unknown>, names: Names): string {
  if (r.action === 'insert') return 'เพิ่มเรื่อง'
  if (r.action === 'delete') return 'ลบเรื่อง (ถาวร)'
  const parts: string[] = []
  const rest: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(d)) {
    const n = pair(v)[1]
    if (k === 'deleted_at') parts.push(n ? 'ลบเรื่อง' : 'กู้คืนเรื่อง')
    else if (k === 'dropped') parts.push(n ? `ดรอป: ${DROP_META[n as DropReason]?.label ?? show(n)}` : 'เอาเรื่องกลับงานปกติ')
    else if (k === 'pause_until') parts.push(n ? `พักถึง ${thaiDateLabel(String(n))}` : 'ยกเลิกพัก')
    else rest[k] = v
  }
  const g = generic(rest, names)
  return [...parts, ...(g ? [g] : [])].join(' · ')
}

/** Thai one-line summary of an audit_log row (Ref §8 / Task 7). Falls back to `<field>: old → new`. */
export function summarizeAudit(r: Summarizable, names: Names = {}): string {
  const d = r.diff ?? {}
  const out =
    r.table_name === 'story_status' ? summarizeStatus(r, d)
    : r.table_name === 'backlog_episodes' ? summarizeBacklog(r, d)
    : r.table_name === 'stories' ? summarizeStory(r, d, names)
    : generic(d)
  return out || '—'
}

const pad = (n: number) => String(n).padStart(2, '0')
/** `D/M/YYYY HH:MM` on the Bangkok wall clock (UTC+7). */
export function fmtBangkok(iso: string): string {
  const w = new Date(new Date(iso).getTime() + 7 * 3600e3)
  return `${w.getUTCDate()}/${w.getUTCMonth() + 1}/${w.getUTCFullYear()} ${pad(w.getUTCHours())}:${pad(w.getUTCMinutes())}`
}

async function fetchHistory(storyId: string): Promise<{ rows: AuditRow[]; actors: Names; names: Names }> {
  const { data, error } = await supabase
    .from('audit_log')
    .select('id, at, user_id, table_name, row_id, action, diff')
    .eq('story_id', storyId)
    .order('at', { ascending: false })
    .limit(200)
  if (error) throw error
  const rows = (data ?? []) as unknown as AuditRow[]
  const ids = [...new Set(rows.map((r) => r.user_id).filter((x): x is string => !!x))]
  const actors: Record<string, string> = {}
  if (ids.length > 0) {
    // Not every viewer may read every person row; unresolved actors render as —.
    const { data: people } = await supabase.from('people').select('user_id, name').in('user_id', ids)
    for (const p of (people ?? []) as { user_id: string | null; name: string }[]) if (p.user_id) actors[p.user_id] = p.name
  }
  // person_id / team_id changes: resolve ids to names (unreadable ids render as —).
  const refs = (k: string) => [...new Set(rows.flatMap((r) => (r.table_name === 'stories' && r.diff && k in r.diff ? pair(r.diff[k]) : [])).filter((x): x is string => typeof x === 'string'))]
  const [pIds, tIds] = [refs('person_id'), refs('team_id')]
  const names: Names = {}
  if (pIds.length > 0) {
    const { data: ps } = await supabase.from('people').select('id, name').in('id', pIds)
    for (const p of (ps ?? []) as { id: string; name: string }[]) names[p.id] = p.name
  }
  if (tIds.length > 0) {
    const { data: ts } = await supabase.from('teams').select('id, name').in('id', tIds)
    for (const t of (ts ?? []) as { id: string; name: string }[]) names[t.id] = t.name
  }
  return { rows, actors, names }
}

export function StoryHistoryDialog({ story, onClose }: { story: Story; onClose: () => void }) {
  const { data, isLoading, isError } = useQuery({ queryKey: ['story_history', story.id], queryFn: () => fetchHistory(story.id), staleTime: 0 })
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{`🕘 ประวัติ — ${storyLabel(story)}`}</DialogTitle>
        </DialogHeader>
        {isLoading ? (
          <p className="text-sm text-muted-foreground">กำลังโหลด...</p>
        ) : isError ? (
          <p className="text-sm text-destructive">โหลดประวัติไม่สำเร็จ</p>
        ) : data && data.rows.length > 0 ? (
          <ul className="grid gap-2 text-sm">
            {data.rows.map((r) => (
              <li key={r.id} className="grid gap-0.5 border-b border-border pb-2 last:border-b-0">
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>{fmtBangkok(r.at)}</span>
                  <span>{(r.user_id && data.actors[r.user_id]) || '—'}</span>
                </div>
                <div>{summarizeAudit(r, data.names)}</div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">ยังไม่มีประวัติ</p>
        )}
        <DialogFooter>
          <Button type="button" onClick={onClose}>ปิด</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
