import { epLabel } from '@/lib/work/episodes'
import { DROP_META, STATUS_META } from '@/lib/work/colors'
import { thaiDateLabel } from '@/lib/work/time'
import type { DropReason, Status } from '@/features/work/types'

export interface AuditRow {
  id: number
  at: string
  user_id: string | null
  table_name: string
  row_id: string | null
  action: string
  diff: Record<string, unknown> | null
  story_id?: string | null
  team_id?: string | null
}

export type Summarizable = Pick<AuditRow, 'table_name' | 'action' | 'row_id' | 'diff'>
/** id -> display name (people and teams share one map; ids are uuids). */
export type Names = Record<string, string>

export const FIELD_LABEL: Record<string, string> = {
  code: 'รหัส', name: 'ชื่อ', orig_name: 'ชื่อต้นฉบับ', person_id: 'คนทำ', team_id: 'ทีม', days: 'วัน', month_dates: 'วันที่ของเดือน',
  link: 'link', gdrive: 'drive', dl_link: 'ลิงก์โหลด', last_ep: 'ตอนล่าสุด', coins_per_ep: 'เหรียญต่อตอน',
  platform: 'แพลตฟอร์ม', amount: 'จำนวนเงิน', note: 'หมายเหตุ', date: 'วันที่', month: 'เดือน', coins: 'เหรียญ', reimbursed: 'เบิกคืนแล้ว',
  status: 'สถานะ', role: 'บทบาท', user_id: 'บัญชี', ticked_at: 'ติ๊กเมื่อ', new_story_id: 'เรื่องใหม่', story_id: 'เรื่อง',
  deleted_at: 'ลบเมื่อ', done_at: 'เสร็จเมื่อ', open_date: 'วันเปิด', first_date: 'วันแรก',
  opening_coins: 'ยอดคงเหลือที่ตั้ง',
}
const SKIP = new Set(['updated_at', 'created_at', 'opening_at', 'month_dates_since', 'code_keys', 'chain_id'])
export const ID_FIELDS = new Set(['person_id', 'team_id', 'owner_person_id'])

/** Thai label for the audited table, shown on the global history page. */
export const TABLE_LABEL: Record<string, string> = {
  stories: 'งานประจำ', story_status: 'สถานะ', backlog_episodes: 'ตอนค้าง', day_links: 'ลิงก์วัน',
  new_stories: 'เรื่องใหม่', new_story_ticks: 'ติ๊กเรื่องใหม่', schedule_entries: 'กำหนดการ', team_notes: 'โน้ตทีม',
  expenses: 'ค่าใช้จ่าย', income: 'รายได้', coin_usage: 'ใช้เหรียญ', coin_platforms: 'แพลตฟอร์มเหรียญ',
  people: 'คน', teams: 'ทีม', team_members: 'สมาชิกทีม', profiles: 'บัญชีผู้ใช้',
}

export type HistoryType = 'all' | 'work' | 'new' | 'money' | 'admin'
export const TYPE_TABLES: Record<Exclude<HistoryType, 'all'>, string[]> = {
  work: ['stories', 'story_status', 'backlog_episodes', 'day_links'],
  new: ['new_stories', 'new_story_ticks', 'schedule_entries', 'team_notes'],
  money: ['expenses', 'income', 'coin_usage', 'coin_platforms'],
  admin: ['people', 'teams', 'team_members', 'profiles'],
}

export const show = (v: unknown): string => (v === null || v === undefined || v === '' ? '—' : Array.isArray(v) ? v.join(', ') : String(v))
/** Update diffs are `{field: [old, new]}`; insert/delete diffs are the plain row. */
export const pair = (v: unknown): [unknown, unknown] => (Array.isArray(v) && v.length === 2 ? [v[0], v[1]] : [undefined, v])
const statusLabel = (s: unknown) => STATUS_META[s as Status]?.label ?? show(s)
const baht = (n: unknown) => `฿${Number(n).toLocaleString('en-US')}`
const str = (v: unknown) => (typeof v === 'string' ? v : '')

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

export function generic(d: Record<string, unknown>, names: Names = {}): string {
  return Object.entries(d)
    .filter(([k]) => !SKIP.has(k))
    .map(([k, v]) => {
      const [o, n] = pair(v)
      const f = ID_FIELDS.has(k) ? (x: unknown) => (typeof x === 'string' ? names[x] ?? '—' : '—') : show
      return `${FIELD_LABEL[k] ?? k}: ${f(o)} → ${f(n)}`
    })
    .join(' · ')
}

const ROW_META = new Set(['id', 'legacy_id', 'created_by', 'updated_by', 'deleted_at', 'by_person', 'backlog_ep_id'])
const isUuid = (v: unknown) => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(v)

/** Insert/delete rows carry the whole row: list its meaningful fields as `label: value`, skipping ids and metadata. */
export function rowSummary(action: string, d: Record<string, unknown>, names: Names = {}): string {
  const parts = Object.entries(d)
    .filter(([k, v]) => !SKIP.has(k) && !ROW_META.has(k) && v !== null && v !== '' && (ID_FIELDS.has(k) || !isUuid(v)))
    .map(([k, v]) => `${FIELD_LABEL[k] ?? k}: ${ID_FIELDS.has(k) ? (typeof v === 'string' ? names[v] ?? '—' : '—') : show(v)}`)
  return [action === 'delete' ? 'ลบ' : 'เพิ่ม', ...parts].join(' · ')
}

/**
 * Handles the soft-delete flag shared by several tables, plus the remaining fields via `generic`.
 * `special` may claim a field (return a phrase) or decline (undefined) to leave it to the generic diff.
 */
function fields(d: Record<string, unknown>, names: Names, noun: string, special: (k: string, o: unknown, n: unknown) => string | undefined): string {
  const parts: string[] = []
  const rest: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(d)) {
    const [o, n] = pair(v)
    if (k === 'deleted_at') parts.push(n ? `ลบ${noun}` : `กู้คืน${noun}`)
    else {
      const s = special(k, o, n)
      if (s) parts.push(s)
      else rest[k] = v
    }
  }
  const g = generic(rest, names)
  return [...parts, ...(g ? [g] : [])].join(' · ')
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

function summarizeTick(r: Summarizable, d: Record<string, unknown>, names: Names): string {
  const who = names[str(pair(d.person_id)[1])] ?? ''
  if (r.action === 'insert') return `ติ๊ก ${who}`.trim()
  if (r.action === 'delete') return `ยกเลิกติ๊ก ${who}`.trim()
  return generic(d, names)
}

function summarizeNewStory(r: Summarizable, d: Record<string, unknown>, names: Names): string {
  const code = str(pair(d.code)[1])
  if (r.action === 'insert') return `เพิ่มเรื่องใหม่ ${code}`.trim()
  if (r.action === 'delete') return `ลบเรื่องใหม่ ${code} (ถาวร)`.trim()
  return fields(d, names, 'เรื่องใหม่', (k, _o, n) =>
    k === 'promoted_story_id' ? (n ? 'ย้ายไปงานประจำ' : 'ยกเลิกการย้ายไปงานประจำ')
    : k === 'done_at' ? (n ? 'ทำเสร็จแล้ว' : 'ยกเลิกทำเสร็จ')
    : undefined,
  )
}

function summarizeSchedule(r: Summarizable, d: Record<string, unknown>, names: Names): string {
  const code = str(pair(d.code)[1])
  if (r.action === 'insert') return `เพิ่มกำหนดการ ${code}`.trim()
  if (r.action === 'delete') return `ลบกำหนดการ ${code} (ถาวร)`.trim()
  return fields(d, names, 'กำหนดการ', (k, _o, n) => (k === 'sent_to_new' ? (n ? 'ส่งไปเรื่องใหม่' : 'ยกเลิกส่งไปเรื่องใหม่') : undefined))
}

function summarizeExpense(r: Summarizable, d: Record<string, unknown>, names: Names): string {
  const [plat, amt] = [str(pair(d.platform)[1]), pair(d.amount)[1]]
  const what = [plat, amt === undefined || amt === null ? '' : baht(amt)].filter(Boolean).join(' ')
  if (r.action === 'insert') return `เพิ่มค่าใช้จ่าย ${what}`.trim()
  if (r.action === 'delete') return `ลบค่าใช้จ่าย ${what} (ถาวร)`.trim()
  return fields(d, names, 'ค่าใช้จ่าย', (k, o, n) =>
    k === 'amount' ? `แก้ยอด ${baht(o)} → ${baht(n)}`
    : k === 'reimbursed' ? (n ? 'เบิกคืนแล้ว' : 'ยกเลิกเบิกคืน')
    : undefined,
  )
}

function summarizeIncome(r: Summarizable, d: Record<string, unknown>, names: Names): string {
  const [month, amt] = [str(pair(d.month)[1]), pair(d.amount)[1]]
  const what = [month, amt === undefined || amt === null ? '' : baht(amt)].filter(Boolean).join(' ')
  if (r.action === 'insert') return `เพิ่มรายได้ ${what}`.trim()
  if (r.action === 'delete') return `ลบรายได้ ${what} (ถาวร)`.trim()
  return fields(d, names, 'รายได้', (k, o, n) => (k === 'amount' ? `แก้ยอด ${baht(o)} → ${baht(n)}` : undefined))
}

const ROLE_LABEL: Record<string, string> = { lead: 'หัวหน้าทีม', member: 'สมาชิก' }
const role = (v: unknown) => ROLE_LABEL[str(v)] ?? show(v)

function summarizeMember(r: Summarizable, d: Record<string, unknown>, names: Names): string {
  const who = names[str(pair(d.person_id)[1])] ?? '—'
  const team = names[str(pair(d.team_id)[1])] ?? '—'
  if (r.action === 'insert') return `เพิ่ม ${who} เข้าทีม ${team} (${role(d.role)})`
  if (r.action === 'delete') return `เอา ${who} ออกจากทีม ${team}`
  if ('role' in d) return `${who} ทีม ${team}: ${role(pair(d.role)[0])} → ${role(pair(d.role)[1])}`
  return generic(d, names)
}

function summarizePerson(r: Summarizable, d: Record<string, unknown>, names: Names): string {
  const name = str(pair(d.name)[1])
  if (r.action === 'insert') return `เพิ่มคน ${name}`.trim()
  if (r.action === 'delete') return `ลบคน ${name} (ถาวร)`.trim()
  return fields(d, names, 'คน', (k, o, n) =>
    k === 'user_id' ? (n ? 'ผูกบัญชี' : 'ยกเลิกการผูกบัญชี')
    : k === 'name' ? `เปลี่ยนชื่อ: ${show(o)} → ${show(n)}`
    : undefined,
  )
}

/** Thai one-line summary of an audit_log row (Ref §8 / Task 7). Falls back to `<field>: old → new`. */
export function summarizeAudit(r: Summarizable, names: Names = {}): string {
  const d = r.diff ?? {}
  const out =
    r.table_name === 'story_status' ? summarizeStatus(r, d)
    : r.table_name === 'backlog_episodes' ? summarizeBacklog(r, d)
    : r.table_name === 'stories' ? summarizeStory(r, d, names)
    : r.table_name === 'new_story_ticks' ? summarizeTick(r, d, names)
    : r.table_name === 'new_stories' ? summarizeNewStory(r, d, names)
    : r.table_name === 'schedule_entries' ? summarizeSchedule(r, d, names)
    : r.table_name === 'expenses' ? summarizeExpense(r, d, names)
    : r.table_name === 'income' ? summarizeIncome(r, d, names)
    : r.table_name === 'team_members' ? summarizeMember(r, d, names)
    : r.table_name === 'people' ? summarizePerson(r, d, names)
    : r.action === 'update' ? generic(d, names)
    : rowSummary(r.action, d, names)
  return out || '—'
}

/** Raw `field: old → new` lines (update) or `field: value` lines (insert/delete) for the expanded row. */
export function rawChanges(r: Pick<AuditRow, 'action' | 'diff'>, names: Names = {}): string[] {
  const upd = r.action === 'update'
  return Object.entries(r.diff ?? {}).map(([k, v]) => {
    const f = ID_FIELDS.has(k) ? (x: unknown) => (typeof x === 'string' ? names[x] ?? x : show(x)) : show
    const label = FIELD_LABEL[k] ?? k
    if (upd) {
      const [o, n] = pair(v)
      return `${label}: ${f(o)} → ${f(n)}`
    }
    return `${label}: ${f(v)}`
  })
}

const pad = (n: number) => String(n).padStart(2, '0')
/** `D/M/YYYY HH:MM` on the Bangkok wall clock (UTC+7). */
export function fmtBangkok(iso: string): string {
  const w = new Date(new Date(iso).getTime() + 7 * 3600e3)
  return `${w.getUTCDate()}/${w.getUTCMonth() + 1}/${w.getUTCFullYear()} ${pad(w.getUTCHours())}:${pad(w.getUTCMinutes())}`
}

/** Bangkok calendar date (YYYY-MM-DD) -> the UTC instant its day starts (00:00+07:00). */
export function bangkokDayStartUtc(ymd: string, plusDays = 0): string {
  return new Date(new Date(`${ymd}T00:00:00+07:00`).getTime() + plusDays * 86400e3).toISOString()
}
