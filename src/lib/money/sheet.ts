import type { Income } from '@/features/money/types'
import type { Story } from '@/features/work/types'
import type { IncomeRow } from '@/lib/money/income'
import { money, monthLabel } from '@/lib/money/format'
import { displayName } from '@/lib/work/stories'

export interface ImportItem {
  storyId: string
  code: string
  month: string
  amount: number
  changed: boolean
}
export interface ImportPlan {
  items: ImportItem[]
  notFound: string[]
  dup: string[]
  noAccess: string[]
  months: string[]
  total: number
}
export interface Header {
  row: number
  code: number
  amount: number
  month: number | null
}

/** Comma separator, quotes with "" escape, CR/LF/CRLF rows, BOM stripped. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '')
  const out: string[][] = []
  let row: string[] = []
  let cur = ''
  let q = false
  let any = false
  const endRow = () => {
    row.push(cur)
    out.push(row)
    row = []
    cur = ''
    any = false
  }
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!
    if (q) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cur += '"'
          i++
        } else q = false
      } else cur += ch
    } else if (ch === '"') {
      q = true
      any = true
    } else if (ch === ',') {
      row.push(cur)
      cur = ''
      any = true
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && src[i + 1] === '\n') i++
      endRow()
    } else {
      cur += ch
      any = true
    }
  }
  if (any || cur) endRow()
  return out
}

const pad = (n: number) => String(n).padStart(2, '0')

/** Excel serial (> 20000) or `YYYY[-/.]M`; a year > 2400 is Buddhist (−543); a bad month falls back. */
export function cellMonth(v: unknown, fallback: string): string {
  if (typeof v === 'number' && v > 20000) {
    const d = new Date(Math.round((v - 25569) * 86400000))
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`
  }
  const m = /(\d{4})[-/.](\d{1,2})/.exec(String(v ?? ''))
  if (!m) return fallback
  let y = Number(m[1])
  const mo = Number(m[2])
  if (y > 2400) y -= 543
  return mo >= 1 && mo <= 12 ? `${y}-${pad(mo)}` : fallback
}

const norm = (v: unknown) => String(v ?? '').trim().toLowerCase()

export function findHeader(rows: unknown[][]): Header | null {
  const pick = (cells: string[], word: string) => {
    const exact = cells.indexOf(word)
    return exact >= 0 ? exact : cells.findIndex((c) => c.includes(word))
  }
  for (let r = 0; r < rows.length; r++) {
    const cells = rows[r]!.map(norm)
    const code = pick(cells, 'รหัส')
    const amount = pick(cells, 'รายได้')
    if (code < 0 || amount < 0) continue
    const month = pick(cells, 'เดือน')
    return { row: r, code, amount, month: month >= 0 && month !== code && month !== amount ? month : null }
  }
  return null
}

const parseAmount = (v: unknown): number => {
  if (typeof v === 'number') return v
  return parseFloat(String(v ?? '').replace(/[,฿\s]/g, ''))
}

export function planIncomeImport(
  rows: unknown[][],
  a: {
    stories: Pick<Story, 'id' | 'code' | 'teamId'>[]
    canLead: (teamId: string) => boolean
    existing: Income[]
    fallbackMonth: string
  },
): ImportPlan | { error: 'noHeader' } {
  const h = findHeader(rows)
  if (!h) return { error: 'noHeader' }
  const byCode = new Map<string, Pick<Story, 'id' | 'code' | 'teamId'>[]>()
  for (const s of a.stories) {
    const k = norm(s.code)
    byCode.set(k, [...(byCode.get(k) ?? []), s])
  }
  const existing = new Map(a.existing.map((i) => [`${i.storyId}|${i.month}`, i.amount]))
  const items = new Map<string, ImportItem>()
  const notFound = new Set<string>()
  const dup = new Set<string>()
  const noAccess = new Set<string>()
  for (const row of rows.slice(h.row + 1)) {
    const raw = String(row[h.code] ?? '').trim()
    const amount = parseAmount(row[h.amount])
    if (!raw || !amount || Number.isNaN(amount)) continue
    const hits = byCode.get(raw.toLowerCase()) ?? []
    if (hits.length === 0) notFound.add(raw)
    else if (hits.length > 1) dup.add(raw)
    else if (!a.canLead(hits[0]!.teamId)) noAccess.add(raw)
    else {
      const s = hits[0]!
      const month = h.month === null ? a.fallbackMonth : cellMonth(row[h.month], a.fallbackMonth)
      const key = `${s.id}|${month}`
      items.set(key, { storyId: s.id, code: s.code, month, amount, changed: existing.get(key) !== amount })
    }
  }
  const list = [...items.values()]
  return {
    items: list,
    notFound: [...notFound],
    dup: [...dup],
    noAccess: [...noAccess],
    months: [...new Set(list.map((i) => i.month))].sort(),
    total: list.reduce((s, i) => s + i.amount, 0),
  }
}

export function importConfirmText(plan: ImportPlan, fileName: string): string {
  const head8 = (l: string[]) => l.slice(0, 8).join(', ')
  const lines = [
    `ไฟล์ ${fileName}`,
    `เดือน: ${plan.months.map(monthLabel).join(', ')}`,
    `ใส่ได้ ${plan.items.length} เรื่อง (เปลี่ยนจากเดิม ${plan.items.filter((i) => i.changed).length}) · รวม ${money(plan.total)}`,
  ]
  if (plan.notFound.length) lines.push(`ไม่พบรหัส ${plan.notFound.length}: ${head8(plan.notFound)}${plan.notFound.length > 8 ? ' …' : ''}`)
  if (plan.dup.length) lines.push(`รหัสซ้ำหลายเรื่อง (ข้าม) ${plan.dup.length}: ${head8(plan.dup)}`)
  if (plan.noAccess.length) lines.push(`ไม่มีสิทธิ์ (ข้าม) ${plan.noAccess.length}: ${head8(plan.noAccess)}${plan.noAccess.length > 8 ? ' …' : ''}`)
  lines.push('', 'ยอดของเรื่องที่มีอยู่แล้วจะถูกแทนด้วยยอดในไฟล์')
  return lines.join('\n')
}

export function incomeExportRows(
  rows: IncomeRow[],
  month: string,
  teamName: (id: string) => string,
): (string | number | null)[][] {
  const out: (string | number | null)[][] = [['เดือน', 'รหัส', 'เรื่อง', 'ทีม', 'รายได้', 'ค่าเหรียญ', 'กำไร']]
  for (const r of rows) {
    const cost = Math.round(r.cost)
    out.push([
      month,
      r.story.code,
      displayName(r.story),
      teamName(r.teamId),
      r.amount || null,
      cost || null,
      r.amount || cost ? r.amount - cost : null,
    ])
  }
  return out
}
