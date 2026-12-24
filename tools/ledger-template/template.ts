import type { Cell, Workbook, Worksheet } from 'exceljs'

/**
 * Blank team ledger (บัญชีทีม), uploaded once to Google Sheets as the template every team copies.
 * All numbers are live formulas. Code.gs is attached to the uploaded sheet and depends on the cell positions here.
 * One tab per round. Round "25-MM" = income cut off on the 25th plus expenses dated 26th of the previous month → 25th.
 * Websites show cumulative totals, so each round earns (latest − previous round) × our share.
 */
export interface LedgerInput {
  teamName: string
  members: string[]
  stories: { code: string; name: string }[]
  /** First round, "YYYY-MM". */
  firstRound: string
}

const T = { sum: 'สรุป', month: 'ยอดรายเดือน', out: 'บันทึกเงินออก', cfg: 'ตั้งค่า', base: 'ฐานเริ่มต้น', help: 'วิธีใช้' } as const
/** Starting values only: each team edits its own copy on the settings sheet. The last site only reports one total. */
const SITES: [name: string, share: number][] = [['ReadRealm (RR)', 0.73], ['ReadToon (RT)', 0.84], ['Chaply', 0.8], ['Kairew', 0.84], ['Ducktoon', 0.85]]
const TYPES = ['ค่าโฆษณา Facebook', 'ค่าโฆษณา TikTok', 'ค่าทำคลิป/ตัดต่อ TikTok', 'ค่าใช้จ่ายอื่น'] as const

const ROUNDS = 12
const PER_STORY = SITES.length - 1
const MAX_MEMBERS = 12
const MAX_FIXED = 20
const FIXED_SHOWN = 10
const STORY_ROWS = 200
const OUT_LAST = 1000
// Settings sheet rows
const M1 = 9, M2 = M1 + MAX_MEMBERS - 1
const S1 = M2 + 3, S2 = S1 + SITES.length - 1
const F1 = S2 + 3, F2 = F1 + MAX_FIXED - 1
// Round sheets: story rows start here; columns come in threes (previous, latest, earned) per site
const R1 = 12
const prevCol = (j: number) => col(2 + 3 * j)
const lastCol = (j: number) => col(3 + 3 * j)
const gotCol = (j: number) => col(4 + 3 * j)
const TOTAL_COL = col(2 + 3 * PER_STORY), CHECK_COL = col(3 + 3 * PER_STORY), RANK_COL = col(4 + 3 * PER_STORY)
// Monthly sheet rows
const H1 = 6, H2 = H1 + ROUNDS - 1

const YELLOW = 'FFFFF2CC', GREY = 'FFF3F3F3', HEAD = 'FF1F4E79', SECTION = 'FF2E75B6', BLUE = 'FFDDEBF7', GREEN = 'FFE2EFDA', RED = 'FFC00000', INK = 'FF1F3864', MUTED = 'FF666666'
const FONT = 'Arial'
const NUM = '#,##0.00;[Red]-#,##0.00', DMY = 'd/m/yyyy', MONTH = 'mm/yyyy'

const TEAM = `'${T.cfg}'!$B$7`
const CFG = `'${T.cfg}'!`, OUT = `'${T.out}'!`, MON = `'${T.month}'!`
const SHARE = `${CFG}$B$4`, CUR = `${CFG}$B$6`

function col(n: number): string {
  let s = ''
  for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s
  return s
}
const LINE = { style: 'thin' as const, color: { argb: 'FFD9D9D9' } }
const BORDER = { top: LINE, left: LINE, bottom: LINE, right: LINE }

interface Look { bg?: string; fmt?: string; bold?: boolean; color?: string; size?: number; input?: boolean }
function put(ws: Worksheet, ref: string, v: string | number | Date | null, o: Look = {}): Cell {
  const c = ws.getCell(ref)
  if (typeof v === 'string' && v.startsWith('=')) c.value = { formula: v.slice(1) } as Cell['value']
  else if (v !== null) c.value = v
  const bg = o.input ? YELLOW : o.bg
  if (bg) {
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } }
    c.border = BORDER
  }
  if (o.input) c.protection = { locked: false }
  if (o.fmt) c.numFmt = o.fmt
  c.font = { name: FONT, size: o.size ?? 10, bold: o.bold ?? false, color: { argb: o.color ?? 'FF000000' } }
  return c
}
function head(ws: Worksheet, row: number, from: number, labels: string[], bg = HEAD, color = 'FFFFFFFF') {
  labels.forEach((l, i) => {
    put(ws, `${col(from + i)}${row}`, l, { bg, bold: true, color }).alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }
  })
}
function section(ws: Worksheet, row: number, from: number, to: number, label: string) {
  ws.mergeCells(row, from, row, to)
  put(ws, `${col(from)}${row}`, label, { bg: SECTION, bold: true, color: 'FFFFFFFF', size: 12 })
}
function title(ws: Worksheet, text: string, note: string) {
  put(ws, 'A1', text, { bold: true, size: 16, color: INK })
  put(ws, 'A2', note, { size: 9, color: MUTED })
}
const note = (ws: Worksheet, ref: string, text: string) => put(ws, ref, text, { size: 9, color: MUTED })
const listOf = (formula: string) => ({ type: 'list' as const, allowBlank: true, showErrorMessage: true, errorTitle: 'เลือกจากรายการ', error: 'เลือกค่าจากรายการเท่านั้น', formulae: [formula] })
const MEMBER_LIST = listOf(`${CFG}$A$${M1}:$A$${M2}`)
const DATE_RULE = {
  type: 'date' as const, operator: 'greaterThan' as const, allowBlank: true, showErrorMessage: true,
  errorTitle: 'วันที่ไม่ถูกต้อง', error: 'ใส่เป็นวันที่ ค.ศ. เช่น 1/12/2026', formulae: [new Date(Date.UTC(2020, 0, 1))],
}
const siteName = (j: number) => `${CFG}$A$${S1 + j}`
const siteHead = (j: number) => `=IF(${siteName(j)}="","(ว่าง)",${siteName(j)})`
/** Expenses of a round are dated from the 26th of the month before up to the 25th. `m` = cell holding its 1st day. */
const inRound = (m: string, dates: string, to = m) =>
  `${dates},">="&DATE(YEAR(${m}),MONTH(${m})-1,26),${dates},"<"&DATE(YEAR(${to}),MONTH(${to}),26)`
const outCol = (c: string) => `${OUT}$${c}$4:$${c}$${OUT_LAST}`

export interface LedgerRound { tab: string; date: Date }
/** The workbook's rounds; tabs are named like the team's own sheet: 25-MM-(พ.ศ.). */
export function ledgerRounds(first: string): LedgerRound[] {
  const [y, m] = first.split('-').map(Number) as [number, number]
  return Array.from({ length: ROUNDS }, (_, i) => {
    const date = new Date(Date.UTC(y, m - 1 + i, 1))
    return { date, tab: `25-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${date.getUTCFullYear() + 543}` }
  })
}

/** Stories are matched by name across rounds, so equal names get their code appended. */
export function ledgerStoryNames(stories: LedgerInput['stories']): string[] {
  const clean = stories.map((s) => ({ code: s.code, name: s.name.trim() || s.code })).filter((s) => s.name)
  const count = new Map<string, number>()
  clean.forEach((s) => count.set(s.name, (count.get(s.name) ?? 0) + 1))
  return [...new Set(clean.map((s) => (count.get(s.name)! > 1 && s.code ? `${s.name} [${s.code}]` : s.name)))]
}

function settingsSheet(ws: Worksheet, a: LedgerInput, rounds: LedgerRound[]) {
  title(ws, `="ตั้งค่าบัญชี — "&${TEAM}`, 'แก้เฉพาะช่องสีเหลือง • ช่องสีเทาคำนวณเอง')
  put(ws, 'A3', 'จำนวนคนหาร')
  put(ws, 'B3', `=COUNTA(A${M1}:A${M2})`, { input: true })
  note(ws, 'C3', 'นับจากรายชื่อด้านล่าง • ถ้าหารมากกว่าคนที่มีชื่อ ให้พิมพ์จำนวนทับ')
  put(ws, 'A4', 'ส่วนแบ่งต่อคน')
  put(ws, 'B4', '=IF(N(B3)<=0,0,1/B3)', { bg: GREY, fmt: '0.00%' })
  put(ws, 'A5', 'เดือนเริ่มระบบ')
  put(ws, 'B5', rounds[0]!.date, { bg: GREY, fmt: MONTH })
  put(ws, 'A7', 'ชื่อทีม')
  put(ws, 'B7', a.teamName, { input: true, fmt: '@' })
  put(ws, 'D4', 'ส่งขึ้นเว็บล่าสุด')
  put(ws, 'E4', 'ยังไม่ได้เชื่อม', { bg: GREY })
  note(ws, 'C5', `="รอบแรก "&${MON}$A$${H1}&" ถึง "&${MON}$A$${H2}&" • ตั้งตอนเชื่อมกับเว็บ"`)
  put(ws, 'A6', 'รอบปัจจุบัน')
  put(ws, 'B6', '=DATE(YEAR(TODAY()),MONTH(TODAY())+IF(DAY(TODAY())>25,1,0),1)', { bg: GREY, fmt: MONTH })

  head(ws, M1 - 1, 1, [`สมาชิก (สูงสุด ${MAX_MEMBERS})`, 'ยอดยกมา ณ เริ่มระบบ', 'หมายเหตุ'])
  for (let i = 0; i < MAX_MEMBERS; i++) {
    put(ws, `A${M1 + i}`, a.members[i] ?? null, { input: true, fmt: '@' })
    put(ws, `B${M1 + i}`, null, { input: true, fmt: NUM })
    put(ws, `C${M1 + i}`, null, { input: true, fmt: '@' })
  }
  head(ws, S1 - 1, 1, ['เว็บ', 'สัดส่วนที่เราได้ (หลังหักเว็บ)', 'หมายเหตุ'])
  SITES.forEach(([name, share], i) => {
    const r = S1 + i
    put(ws, `A${r}`, name, { input: true, fmt: '@' })
    put(ws, `B${r}`, share, { input: true, fmt: '0.00%' }).dataValidation = {
      type: 'decimal', operator: 'between', allowBlank: true, showErrorMessage: true,
      errorTitle: 'สัดส่วนไม่ถูกต้อง', error: 'ใส่ 0–100% เช่น 70%', formulae: [0, 1],
    }
    put(ws, `C${r}`, i === PER_STORY ? 'เว็บนี้ให้แค่ยอดรวม กรอกช่องเดียวต่อรอบ' : 'กรอกแยกรายเรื่อง', { bg: GREY, size: 9, color: MUTED })
  })
  head(ws, F1 - 1, 1, ['ค่า Fixed รายเดือน', 'บาท/เดือน', 'เริ่มเดือน (วันที่ 1)', 'ถึงเดือน (ว่าง = ยังจ่ายอยู่)', '(ระบบ) เริ่ม', '(ระบบ) ถึง', '(ระบบ) ลำดับในสรุป'])
  const sel = `INDEX(${MON}$Q$${H1}:$Q$${H2},'${T.sum}'!$K$3)`
  for (let r = F1; r <= F2; r++) {
    put(ws, `A${r}`, null, { input: true, fmt: '@' })
    put(ws, `B${r}`, null, { input: true, fmt: NUM })
    put(ws, `C${r}`, null, { input: true, fmt: DMY }).dataValidation = DATE_RULE
    put(ws, `D${r}`, null, { input: true, fmt: DMY }).dataValidation = DATE_RULE
    put(ws, `E${r}`, `=IF(OR(A${r}="",B${r}="",C${r}=""),"",DATE(YEAR(C${r}),MONTH(C${r}),1))`, { bg: GREY, fmt: MONTH })
    put(ws, `F${r}`, `=IF(E${r}="","",IF(D${r}="",DATE(2100,1,1),DATE(YEAR(D${r}),MONTH(D${r}),1)))`, { bg: GREY, fmt: MONTH })
    put(ws, `G${r}`, `=IFERROR(IF(E${r}="","",IF(AND(E${r}<=${sel},F${r}>=${sel},${sel}<=$B$6),COUNT(G$${F1 - 1}:G${r - 1})+1,"")),"")`, { bg: GREY })
  }
  note(ws, `A${F2 + 1}`, 'เปลี่ยนราคา: ใส่ "ถึงเดือน" ในแถวเดิม แล้วเพิ่มแถวใหม่ราคาใหม่ • หยุดจ่าย: ใส่ "ถึงเดือน" เป็นเดือนสุดท้ายที่จ่าย')
  note(ws, `A${F2 + 2}`, 'ค่าตอนไม่ใช่ Fixed: กรอกในแท็บรอบของเดือนนั้น (ช่อง B4)')
  ws.columns.forEach((c, i) => { c.width = i === 0 ? 34 : i === 2 ? 32 : 24 })
}

/** The opening balance and every round share this grid, so a round reads the one before it the same way. */
function siteHeads(ws: Worksheet, labels: [string, string, string]) {
  put(ws, 'A11', 'เรื่อง', { bg: HEAD, bold: true, color: 'FFFFFFFF' })
  for (let j = 0; j < PER_STORY; j++) {
    ws.mergeCells(10, 2 + 3 * j, 10, 4 + 3 * j)
    head(ws, 10, 2 + 3 * j, [siteHead(j)])
    head(ws, 11, 2 + 3 * j, labels)
  }
}

function baseSheet(ws: Worksheet, names: string[], last: number) {
  title(ws, `="ฐานเริ่มต้น — ยอดสะสม ณ วันเริ่มระบบ ("&${TEAM}&")"`, `="กรอกครั้งเดียวก่อนเริ่มใช้ • ใช้เป็นยอด รอบก่อน ของแท็บ "&${MON}$A$${H1}`)
  put(ws, 'A5', `=${siteName(PER_STORY)}&" (ยอดรวมเว็บ)"`, { bg: BLUE, bold: true })
  put(ws, 'C5', null, { input: true, fmt: NUM })
  note(ws, 'A7', 'ใส่ยอดสะสมที่เว็บแสดง ณ วันเริ่ม ลงช่องเหลือง ถ้าไม่ใส่ ยอดเก่าทั้งก้อนจะนับเป็นรายได้ของรอบแรก • เรื่องที่ยังไม่มียอดเลยใส่ 0')
  note(ws, 'A8', 'แก้ชื่อเรื่องหรือเพิ่มเรื่องที่นี่ได้ ชื่อจะตามไปทุกรอบเอง')
  siteHeads(ws, ['', 'ยอดสะสม ✏', ''])
  head(ws, 11, 2 + 3 * PER_STORY, ['', 'เช็ค'])
  for (let r = R1; r <= last; r++) {
    put(ws, `A${r}`, names[r - R1] ?? null, { input: true, fmt: '@' })
    for (let j = 0; j < PER_STORY; j++) put(ws, `${lastCol(j)}${r}`, null, { input: true, fmt: NUM })
    const n = SITES.slice(0, PER_STORY).map((_, j) => `${lastCol(j)}${r}`).join(',')
    put(ws, `${CHECK_COL}${r}`, `=IF(A${r}="","",IF(COUNT(${n})=0,"ใส่ยอดฐาน (ไม่มียอดใส่ 0)",""))`, { bold: true, color: RED })
  }
  for (let j = 0; j < PER_STORY; j++) {
    ws.getColumn(2 + 3 * j).width = 3
    ws.getColumn(3 + 3 * j).width = 16
    ws.getColumn(4 + 3 * j).width = 3
  }
  ws.getColumn(1).width = 46
  ws.getColumn(2 + 3 * PER_STORY).width = 3
  ws.getColumn(3 + 3 * PER_STORY).width = 30
  ws.views = [{ state: 'frozen', xSplit: 1, ySplit: 11 }]
}

function roundSheet(ws: Worksheet, i: number, prev: { tab: string; isBase: boolean }, last: number) {
  const P = `'${prev.tab}'!`
  put(ws, 'A1', `="รอบตัดยอด "&${MON}$A$${H1 + i}&" — "&${TEAM}`, { bold: true, size: 16, color: INK })
  put(ws, 'A2', 'เดือนของรอบนี้')
  put(ws, 'B2', `=${MON}$Q$${H1 + i}`, { bg: GREY, fmt: MONTH })
  put(ws, 'A3', 'ดึงยอดรอบก่อนจากแท็บ')
  put(ws, 'B3', prev.isBase ? prev.tab : `=${MON}$A$${H1 + i - 1}`, { bg: GREY })
  put(ws, 'A4', 'ค่าตอนเดือนนี้')
  put(ws, 'B4', null, { input: true, fmt: NUM })
  put(ws, 'C4', null, { input: true }).dataValidation = MEMBER_LIST
  note(ws, 'D4', '← ใครออกก่อน (เลือกชื่อ) • หารทุกคน แล้วคืนเต็มจำนวนให้คนที่ออก • ว่าง = เงินกองกลาง')
  const total = `B${S1 + PER_STORY}`
  put(ws, 'A5', `=${siteName(PER_STORY)}&" (ยอดรวมเว็บ)"`, { bg: BLUE, bold: true })
  put(ws, 'B5', `=IF(${P}C5="",N(${P}B5),${P}C5)`, { bg: GREY, fmt: NUM })
  put(ws, 'C5', null, { input: true, fmt: NUM })
  put(ws, 'D5', `=IF(C5="",0,(C5-B5)*${CFG}$${total})`, { bg: GREY, fmt: NUM })
  note(ws, 'E5', 'B = รอบก่อน (อัตโนมัติ) • C = ยอดสะสมล่าสุด (กรอก) • D = ได้รอบนี้')
  const chk = `$${CHECK_COL}$${R1}:$${CHECK_COL}$${last}`
  put(
    ws, 'A6',
    `=IF(B2>${CUR},"ยังไม่ถึงรอบนี้",TRIM(IF(AND(B5<>0,C5=""),"⚠ ยังไม่กรอกยอด "&${siteName(PER_STORY)}&" (ช่อง C5) ","")&IF(AND(C5<>"",C5<B5),"⚠ ยอด "&${siteName(PER_STORY)}&" น้อยกว่ารอบก่อน ","")&IF(COUNTIF(${chk},"⚠*")>0,"⚠ มี "&COUNTIF(${chk},"⚠*")&" เรื่องต้องเช็ค ดูคอลัมน์ ${CHECK_COL}","")))`,
    { bold: true, color: RED },
  )
  head(ws, 7, 1, ['รวมได้รอบนี้ (หลังหักส่วนเว็บ)', ...SITES.map((_, j) => siteHead(j)), 'รวมทั้งหมด'])
  put(ws, 'A8', 'บาท', { bg: BLUE, bold: true })
  SITES.forEach((_, j) => {
    put(ws, `${col(2 + j)}8`, j === PER_STORY ? '=D5' : `=SUM(${gotCol(j)}${R1}:${gotCol(j)}${last})`, { bg: BLUE, fmt: NUM, bold: true })
  })
  put(ws, `${col(2 + SITES.length)}8`, `=SUM(B8:${col(1 + SITES.length)}8)`, { bg: BLUE, fmt: NUM, bold: true })
  note(ws, 'A9', 'วันที่ 25 ใส่ "ยอดล่าสุด" ที่เว็บแสดงลงช่องเหลือง • เว้นว่าง = 0 บาทรอบนี้ รอบหน้าคิดส่วนต่างให้เอง • เรื่องใหม่: พิมพ์ชื่อในแถวว่างด้านล่าง • เรื่องจบ: ลบชื่อออก รอบถัดไปจะหายตาม')
  siteHeads(ws, ['ยอดรอบก่อน', 'ยอดล่าสุด ✏', 'ได้รอบนี้'])
  head(ws, 11, 2 + 3 * PER_STORY, ['รวมเรื่องนี้', 'เช็ค', '(ระบบ)'])

  const js = SITES.slice(0, PER_STORY).map((_, j) => j)
  for (let r = R1; r <= last; r++) {
    put(ws, `A${r}`, `=IF(${P}A${r}="","",${P}A${r})`, { input: true })
    // Looked up by name, not by row: a reused row must not inherit the old story's total.
    const at = `MATCH(SUBSTITUTE($A${r},"~","~~"),${P}$A$${R1}:$A$${last},0)`
    for (const j of js) {
      const p = prevCol(j), l = lastCol(j)
      const src = (c: string) => `INDEX(${P}$${c}$${R1}:$${c}$${last},${at})`
      put(ws, `${p}${r}`, `=IF($A${r}="","",IFERROR(IF(${src(l)}="",N(${src(p)}),${src(l)}),0))`, { bg: GREY, fmt: NUM, color: 'FF444444' })
      put(ws, `${l}${r}`, null, { input: true, fmt: NUM })
      put(ws, `${gotCol(j)}${r}`, `=IF($A${r}="","",IF(${l}${r}="",0,(${l}${r}-${p}${r})*${CFG}$B$${S1 + j}))`, { bg: GREY, fmt: NUM, color: 'FF444444' })
    }
    put(ws, `${TOTAL_COL}${r}`, `=IF($A${r}="","",${js.map((j) => `${gotCol(j)}${r}`).join('+')})`, { bg: GREY, fmt: NUM, bold: true })
    const latest = js.map((j) => `${lastCol(j)}${r}`).join(',')
    const missing = js.map((j) => `AND(N(${prevCol(j)}${r})<>0,${lastCol(j)}${r}="")`).join(',')
    const lower = js.map((j) => `AND(${lastCol(j)}${r}<>"",${lastCol(j)}${r}<${prevCol(j)}${r})`).join(',')
    const noBase = prev.isBase
      ? `IF(AND(COUNT(${latest})>0,$A${r}=${P}$A${r},COUNT(${js.map((j) => `${P}${lastCol(j)}${r}`).join(',')})=0),"⚠ ยังไม่ใส่ยอดฐาน",`
      : ''
    put(
      ws, `${CHECK_COL}${r}`,
      `=IF($A${r}="",IF(COUNT(${latest})>0,"⚠ ใส่ชื่อเรื่อง",""),IF(COUNTIF($A$${R1}:$A$${last},$A${r})>1,"⚠ ชื่อซ้ำ",${noBase}IF(OR(${lower}),"⚠ น้อยกว่ารอบก่อน",IF(AND($B$2<=${CUR},OR(${missing})),"⚠ ยังไม่กรอกยอดล่าสุด",""))${noBase ? ')' : ''}))`,
      { bold: true, color: RED },
    )
    // Unique sort key for the ranking on the summary sheet.
    put(ws, `${RANK_COL}${r}`, `=IF(N(${TOTAL_COL}${r})=0,"",${TOTAL_COL}${r}-ROW()/10000000)`, { color: MUTED })
  }
  ws.getColumn(1).width = 46
  for (let c = 2; c <= 2 + 3 * PER_STORY; c++) ws.getColumn(c).width = 15
  ws.getColumn(3 + 3 * PER_STORY).width = 28
  ws.getColumn(4 + 3 * PER_STORY).hidden = true
  ws.views = [{ state: 'frozen', xSplit: 1, ySplit: 11 }]
}

function outSheet(ws: Worksheet) {
  title(ws, `="บันทึกเงินออก — "&${TEAM}`, 'ซ้าย = ค่าใช้จ่ายที่หารทุกคน นับเข้ารอบตามวันที่ 26 เดือนก่อน → 25 เดือนนี้ • "ออกก่อน" = คนที่จ่ายเงินตัวเองไปก่อน ได้คืนเต็มจำนวน (ว่าง = เงินกองกลาง) • ขวา = เงินที่โอนถึงมือสมาชิกจริง • ค่าตอนลงในแท็บรอบ')
  head(ws, 3, 1, ['วันที่ (ว/ด/ค.ศ.)', 'ประเภท', 'รายละเอียด', 'จำนวนเงิน', 'ออกก่อน', 'เช็ค'])
  head(ws, 3, 8, ['วันที่โอน', 'สมาชิก', 'จำนวนที่โอนจริง', 'หมายเหตุ', 'เช็ค'])
  const types = listOf(`"${TYPES.join(',')}"`)
  const from = `${CFG}$B$5`, members = `${CFG}$A$${M1}:$A$${M2}`
  for (let r = 4; r <= OUT_LAST; r++) {
    put(ws, `A${r}`, null, { input: true, fmt: DMY }).dataValidation = DATE_RULE
    put(ws, `B${r}`, null, { input: true }).dataValidation = types
    put(ws, `C${r}`, null, { input: true, fmt: '@' })
    put(ws, `D${r}`, null, { input: true, fmt: NUM })
    put(ws, `E${r}`, null, { input: true }).dataValidation = MEMBER_LIST
    const m = `DATE(YEAR(A${r}),MONTH(A${r})+IF(DAY(A${r})>25,1,0),1)`
    put(
      ws, `F${r}`,
      `=IF(COUNTA(A${r}:B${r},D${r})=0,"",IF(OR(NOT(ISNUMBER(A${r})),B${r}="",NOT(ISNUMBER(D${r}))),"⚠ กรอกไม่ครบ",IF(${m}<${from},"⚠ ก่อนรอบแรก (ไม่นับ)",IF(${m}>${MON}$Q$${H2},"⚠ เกินรอบสุดท้ายของไฟล์ (ไม่นับ)","✓ รอบ 25-"&TEXT(MONTH(${m}),"00")&"-"&(YEAR(${m})+543)))))`,
      { color: MUTED },
    )
    put(ws, `H${r}`, null, { input: true, fmt: DMY }).dataValidation = DATE_RULE
    put(ws, `I${r}`, null, { input: true }).dataValidation = MEMBER_LIST
    put(ws, `J${r}`, null, { input: true, fmt: NUM })
    put(ws, `K${r}`, null, { input: true, fmt: '@' })
    put(ws, `L${r}`, `=IF(COUNTA(H${r}:J${r})=0,"",IF(AND(ISNUMBER(H${r}),ISNUMBER(J${r}),COUNTIF(${members},I${r})>0),"✓","⚠ กรอกไม่ครบ / ชื่อผิด"))`, { color: MUTED })
  }
  ws.views = [{ state: 'frozen', ySplit: 3 }]
  ;[16, 26, 34, 15, 14, 26, 3, 14, 14, 17, 28, 24].forEach((w, i) => { ws.getColumn(i + 1).width = w })
}

/** One row per round. Columns A–P follow the team's sheet; Q (month) and R (who paid ค่าตอน) feed the summary. */
function monthSheet(ws: Worksheet, rounds: LedgerRound[]) {
  title(ws, `="ยอดรายเดือน — "&${TEAM}`, 'คำนวณเอง ไม่ต้องแก้ • "ก่อนหัก" = รายได้หลังเว็บหักส่วนของเว็บแล้ว • ค่า Fixed เริ่มหักเมื่อถึงรอบนั้น • ยังไม่รวมยอดยกมาของแต่ละคน (ดูแท็บ สรุป)')
  const band = (from: number, to: number, label: string, bg: string) => {
    ws.mergeCells(3, from, 3, to)
    head(ws, 3, from, [label], bg, 'FF000000')
  }
  band(2, 7, 'รายได้จากเว็บ (ก่อนหักค่าใช้จ่าย)', 'FFD9EAD3')
  band(8, 14, 'ค่าใช้จ่าย (หารทุกคน)', 'FFF4CCCC')
  band(15, 16, 'หลังหักทุกอย่าง', 'FFCFE2F3')
  head(ws, 4, 1, ['รอบ', ...SITES.map((_, j) => siteHead(j)), 'รวมก่อนหัก', 'ค่าโฆ Facebook', 'ค่าโฆ TikTok', 'ค่าคลิป/ตัดต่อ', 'ค่าใช้จ่ายอื่น', 'ค่า Fixed', 'ค่าตอน', 'รวมค่าใช้จ่าย', 'หลังหักทุกอย่าง', 'ได้คนละ', '(ระบบ) เดือน', '(ระบบ) คนออกค่าตอน'], 'FFEEEEEE', 'FF000000')
  put(ws, 'A5', 'รวมทั้งหมด', { bg: YELLOW, bold: true })
  for (let c = 2; c <= 16; c++) put(ws, `${col(c)}5`, `=SUM(${col(c)}${H1}:${col(c)}${H2})`, { bg: YELLOW, fmt: NUM, bold: true })
  const fixed = (c: string) => `${CFG}$${c}$${F1}:$${c}$${F2}`
  rounds.forEach((rd, i) => {
    const r = H1 + i, S = `'${rd.tab}'!`
    const n = (c: string, f: string, bold = false) => put(ws, `${c}${r}`, f, { bg: 'FFFFFFFF', fmt: NUM, bold })
    put(ws, `A${r}`, `="25-"&TEXT(MONTH(Q${r}),"00")&"-"&(YEAR(Q${r})+543)`, { bg: 'FFFFFFFF', bold: true })
    SITES.forEach((_, j) => n(col(2 + j), `=${S}${col(2 + j)}8`))
    n('G', `=SUM(B${r}:F${r})`, true)
    const when = inRound(`$Q${r}`, outCol('A'))
    TYPES.slice(0, 3).forEach((t, k) => n(col(8 + k), `=SUMIFS(${outCol('D')},${outCol('B')},"${t}",${when})`))
    // Everything else, rows without a type included, so no expense is lost.
    n('K', `=SUMIFS(${outCol('D')},${when})-SUM(H${r}:J${r})`)
    n('L', `=IF($Q${r}<=${CUR},SUMIFS(${fixed('B')},${fixed('E')},"<="&$Q${r},${fixed('F')},">="&$Q${r}),0)`)
    n('M', `=N(${S}B4)`)
    n('N', `=SUM(H${r}:M${r})`, true)
    n('O', `=G${r}-N${r}`, true)
    n('P', `=O${r}*${SHARE}`, true)
    put(ws, `Q${r}`, i === 0 ? `=${CFG}$B$5` : `=EDATE(Q${r - 1},1)`, { fmt: MONTH, color: MUTED })
    put(ws, `R${r}`, `=IF(${S}C4="","",${S}C4)`, { color: MUTED })
  })
  ws.views = [{ state: 'frozen', xSplit: 1, ySplit: 5 }]
  for (let c = 1; c <= 18; c++) ws.getColumn(c).width = 16
}

function summarySheet(ws: Worksheet, rounds: LedgerRound[], last: number) {
  title(ws, `="สรุปบัญชีรายเดือน — "&${TEAM}`, 'เลือกรอบที่ช่อง B3 • รอบ 25-xx = รายได้ที่ตัดยอดวันที่ 25 และค่าใช้จ่ายวันที่ 26 เดือนก่อน → 25 เดือนนั้น • ตัวเลขหน้านี้คำนวณเอง')
  const labels = `${MON}$A$${H1}:$A$${H2}`
  const at = (c: string) => `IFERROR(INDEX(${MON}$${c}$${H1}:$${c}$${H2},$K$3),0)`
  /** Same range on the selected round's tab. CHOOSE instead of INDIRECT: survives renaming a tab. */
  const onTab = (range: string) => `CHOOSE($K$3,${rounds.map((r) => `'${r.tab}'!${range}`).join(',')})`
  put(ws, 'A3', 'เลือกเดือน ▶', { bold: true })
  put(ws, 'B3', `=INDEX(${labels},MAX(1,MIN(${ROUNDS},COUNTIF(${MON}$Q$${H1}:$Q$${H2},"<="&${CUR}))))`, { input: true, bold: true }).dataValidation = listOf(labels)
  put(ws, 'C3', `=IFERROR(${onTab('$A$6')},"⚠ เลือกรอบจากรายการ")`, { bold: true, color: RED })
  put(ws, 'J3', 'แถว:', { color: 'FFB7B7B7' })
  put(ws, 'K3', `=MATCH(B3,${labels},0)`, { color: 'FFB7B7B7' })
  // Names come from the settings sheet, so edits there show up here.
  put(ws, 'A4', `="สมาชิก: "&_xlfn.TEXTJOIN(", ",TRUE,${CFG}$A$${M1}:$A$${M2})`, { bold: true })

  const pct = `ROUND(${SHARE}*100,2)&"%"`
  const cards: [number, string, string][] = [
    [1, 'รายได้รวม (ก่อนหักค่าใช้จ่าย)', 'G'], [3, 'ค่าใช้จ่ายรอบนี้ (รวมค่าตอน)', 'N'], [5, 'หลังหักทุกอย่าง', 'O'], [7, `="ได้คนละ ("&${pct}&")"`, 'P'],
  ]
  for (const [c, label, src] of cards) {
    ws.mergeCells(5, c, 5, c + 1)
    ws.mergeCells(6, c, 6, c + 1)
    put(ws, `${col(c)}5`, label, { bg: GREEN, bold: true, color: 'FF375623' }).alignment = { horizontal: 'center' }
    put(ws, `${col(c)}6`, `=${at(src)}`, { bg: GREEN, fmt: NUM, bold: true, size: 14 }).alignment = { horizontal: 'center' }
  }
  const line = (r: number, c: number, label: string, value: string, total = false) => {
    const o: Look = { bg: total ? BLUE : 'FFFFFFFF', bold: total }
    put(ws, `${col(c)}${r}`, label, o)
    put(ws, `${col(c + 1)}${r}`, value, { ...o, fmt: NUM })
    put(ws, `${col(c + 2)}${r}`, `=IF(ISNUMBER(${col(c + 1)}${r}),${col(c + 1)}${r}*${SHARE},"")`, { ...o, fmt: NUM })
  }
  const sel = `INDEX(${MON}$Q$${H1}:$Q$${H2},$K$3)`
  const span = `IFERROR(" (26/"&MONTH(EDATE(${sel},-1))&" – 25/"&MONTH(${sel})&")","")`
  section(ws, 8, 1, 3, `="① ค่าโฆษณารอบนี้"&${span}`)
  head(ws, 9, 1, ['ช่องทาง', 'ยอด', 'หักคนละ'])
  line(10, 1, 'Facebook', `=${at('H')}`)
  line(11, 1, 'TikTok', `=${at('I')}`)
  line(12, 1, 'รวมค่าโฆ', '=B10+B11', true)

  section(ws, 8, 5, 7, '② รายได้แต่ละเว็บ (ก่อนหักค่าใช้จ่าย)')
  head(ws, 9, 5, ['เว็บ', 'ได้รอบนี้', 'คนละ'])
  SITES.forEach((_, j) => line(10 + j, 5, siteHead(j), `=${at(col(2 + j))}`))
  line(10 + SITES.length, 5, 'รวมก่อนหัก', `=SUM(F10:F${9 + SITES.length})`, true)

  section(ws, 17, 1, 3, '③ ค่า Fixed รายเดือน')
  head(ws, 18, 1, ['รายการ', 'บาท/เดือน', 'หักคนละ'])
  for (let k = 1; k <= FIXED_SHOWN; k++) {
    const f = (c: string) => `=IFERROR(INDEX(${CFG}$${c}$${F1}:$${c}$${F2},MATCH(${k},${CFG}$G$${F1}:$G$${F2},0)),"")`
    line(18 + k, 1, f('A'), f('B'))
  }
  line(29, 1, 'รวม Fixed ที่หักเดือนนี้', `=${at('L')}`, true)

  section(ws, 17, 5, 7, `="④ ค่าใช้จ่ายอื่นรอบนี้"&${span}`)
  head(ws, 18, 5, ['รายการ', 'บาท', 'คนละ'])
  line(19, 5, `=IFERROR("ค่าตอน"&IF(INDEX(${MON}$R$${H1}:$R$${H2},$K$3)="",""," (คืน "&INDEX(${MON}$R$${H1}:$R$${H2},$K$3)&")"),"ค่าตอน")`, `=${at('M')}`)
  line(20, 5, 'ค่าทำคลิป/ตัดต่อ TikTok', `=${at('J')}`)
  line(21, 5, 'ค่าใช้จ่ายอื่น', `=${at('K')}`)
  line(22, 5, 'รวม', '=SUM(F19:F21)', true)

  section(ws, 31, 1, 9, '⑤ ยอดของแต่ละคน')
  head(ws, 32, 1, ['สมาชิก', 'ยอดยกมา', 'ส่วนแบ่งเดือนที่เลือก', 'คืนเงินที่ออกก่อน (เดือนที่เลือก)', 'ส่วนแบ่งสะสมทั้งหมด', 'คืนเงินสะสม', 'โอนไปแล้ว', 'คงเหลือ', 'โอนได้ตอนนี้'])
  ws.getRow(32).height = 30
  const p1 = 33, p2 = p1 + MAX_MEMBERS - 1
  const mon = (c: string) => `${MON}$${c}$${H1}:$${c}$${H2}`
  for (let i = 0; i < MAX_MEMBERS; i++) {
    const r = p1 + i, m = M1 + i
    const cell = (c: string, x: string, bold = false) => put(ws, `${c}${r}`, `=IF($A${r}="","",${x})`, { bg: bold ? BLUE : 'FFFFFFFF', fmt: NUM, bold })
    put(ws, `A${r}`, `=IF(${CFG}A${m}="","",${CFG}A${m})`, { bg: BLUE, bold: true })
    cell('B', `N(${CFG}B${m})`)
    cell('C', at('P'))
    cell('D', `IFERROR(SUMIFS(${outCol('D')},${outCol('E')},$A${r},${inRound(sel, outCol('A'))})+IF(INDEX(${mon('R')},$K$3)=$A${r},${at('M')},0),0)`)
    cell('E', `${MON}$P$5`)
    cell('F', `SUMIFS(${outCol('D')},${outCol('E')},$A${r},${inRound(`${MON}$Q$${H1}`, outCol('A'), `${MON}$Q$${H2}`)})+SUMIFS(${mon('M')},${mon('R')},$A${r})`)
    cell('G', `SUMIFS(${outCol('J')},${outCol('I')},$A${r})`)
    cell('H', `B${r}+E${r}+F${r}-G${r}`, true)
    cell('I', `MAX(0,ROUNDDOWN(H${r},2))`, true)
  }
  put(ws, `A${p2 + 1}`, 'รวม', { bg: BLUE, bold: true })
  for (const c of 'BCDEFGHI') put(ws, `${c}${p2 + 1}`, `=SUM(${c}${p1}:${c}${p2})`, { bg: BLUE, fmt: NUM, bold: true })
  note(ws, `A${p2 + 2}`, 'ส่วนแบ่ง = (รายได้ − ค่าใช้จ่ายทั้งหมด) ÷ จำนวนคนหาร • คนที่ออกเงินก่อนได้คืนเต็มจำนวน • คงเหลือติดลบ = ยังโอนไม่ได้ • "โอนไปแล้ว" มาจากตารางขวาของแท็บบันทึกเงินออก')

  const h = p2 + 4
  section(ws, h, 1, 2 + PER_STORY, '⑥ รายได้แต่ละเรื่อง เดือนที่เลือก (เรียงมากไปน้อย หลังหักเว็บ)')
  head(ws, h + 1, 1, ['เรื่อง', ...SITES.slice(0, PER_STORY).map((_, j) => siteHead(j)), 'รวม'])
  const full = (c: string) => onTab(`$${c}$${R1}:$${c}$${last}`)
  for (let k = 1; k <= last - R1 + 1; k++) {
    const r = h + 1 + k
    put(ws, `K${r}`, `=IFERROR(MATCH(LARGE(${full(RANK_COL)},${k}),${full(RANK_COL)},0),"")`, { color: 'FFFFFFFF' })
    const pick = (c: string) => `=IF($K${r}="","",INDEX(${full(c)},$K${r}))`
    put(ws, `A${r}`, k === 1 ? `=IF($K${r}="","ยังไม่มีเรื่องที่มีรายได้ในรอบนี้",INDEX(${full('A')},$K${r}))` : pick('A'))
    for (let j = 0; j < PER_STORY; j++) put(ws, `${col(2 + j)}${r}`, pick(gotCol(j)), { fmt: NUM })
    put(ws, `${col(2 + PER_STORY)}${r}`, pick(TOTAL_COL), { fmt: NUM, bold: true })
  }
  ;[42, 17, 17, 19, 30, 17, 17, 17, 17, 7, 7].forEach((w, i) => { ws.getColumn(i + 1).width = w })
}

function helpSheet(ws: Worksheet) {
  title(ws, `="วิธีใช้ — บัญชีทีม "&${TEAM}`, 'กรอกเฉพาะช่องสีเหลือง • แก้ที่ชีตนี้ที่เดียว เว็บแสดงผลอย่างเดียว')
  const lines = [
    'ครั้งแรก',
    '1) เปิดเว็บ หน้า "บัญชีทีม" กด "สร้างรหัสเชื่อม" แล้วคัดลอกรหัส',
    '2) กลับมาที่ชีต เมนู "บัญชีทีม" ด้านบน → "เชื่อมกับเว็บ" → อนุญาตสิทธิ์ → วางรหัส → ใส่รอบแรก ชื่อสมาชิกและชื่อเรื่องจะมาเอง',
    `3) แท็บ "${T.cfg}": ตรวจจำนวนคนหาร, สัดส่วนของแต่ละเว็บ และค่า Fixed`,
    `4) แท็บ "${T.base}": ใส่ยอดสะสมของทุกเรื่อง ณ วันเริ่ม ถ้าไม่ใส่ ยอดเก่าทั้งก้อนจะนับเป็นรายได้รอบแรก`,
    '',
    'ใช้ประจำ',
    '1) วันที่ 25: เปิดแท็บของรอบนั้น ใส่ยอดสะสมล่าสุดลงช่องเหลือง และใส่ค่าตอนที่ช่อง B4 พร้อมเลือกคนที่ออกก่อน',
    '    เรื่องใหม่: เมนู "บัญชีทีม" → "ดึงสมาชิกและเรื่องใหม่จากเว็บ" หรือพิมพ์ชื่อในแถวว่างด้านล่าง • เรื่องจบ: ลบชื่อออก',
    `2) จ่ายค่าโฆ / ค่าคลิป / อื่น ๆ: ลงแท็บ "${T.out}" ฝั่งซ้าย ถ้าใครออกเงินไปก่อน ใส่ชื่อช่อง "ออกก่อน"`,
    `3) โอนเงินให้สมาชิก: ลงแท็บ "${T.out}" ฝั่งขวา`,
    '',
    `ดูผล: แท็บ "${T.sum}" (เลือกรอบที่ B3), "${T.month}" หรือหน้า "บัญชีทีม" บนเว็บ`,
    'ยอดขึ้นเว็บเองภายในประมาณ 5 นาทีหลังแก้ • อยากให้ขึ้นทันที: เมนู "บัญชีทีม" → "ส่งยอดขึ้นเว็บตอนนี้"',
    'รอบที่ลืมกรอก ยอดไม่หาย รอบถัดไปจะคิดส่วนต่างให้',
    'อย่าเปลี่ยนชื่อแท็บ และอย่าแทรกหรือลบแถว/คอลัมน์ เพราะตัวส่งขึ้นเว็บอ่านตามตำแหน่งช่อง',
    `ครบ ${ROUNDS} รอบ: สร้างชีตใหม่จากเว็บ ใส่ยอดสะสมล่าสุดเป็นฐาน และใส่ "คงเหลือ" ของแต่ละคนเป็นยอดยกมา`,
  ]
  lines.forEach((l, i) => {
    const h = l === 'ครั้งแรก' || l === 'ใช้ประจำ'
    put(ws, `A${4 + i}`, l, { bold: h, size: h ? 12 : 10 }).alignment = { wrapText: true, vertical: 'top' }
  })
  ws.getColumn(1).width = 125
}

/** Fills an empty workbook. Kept apart from the download so tests can inspect it. */
export async function buildLedger(wb: Workbook, a: LedgerInput): Promise<void> {
  const rounds = ledgerRounds(a.firstRound)
  const names = ledgerStoryNames(a.stories)
  // Room to add stories during the year.
  const last = R1 - 1 + Math.max(STORY_ROWS, names.length + 80)
  const add = (name: string, argb: string) => wb.addWorksheet(name, { properties: { tabColor: { argb } } })
  const sum = add(T.sum, HEAD), mon = add(T.month, HEAD)
  const out = add(T.out, 'FFFFC000'), cfg = add(T.cfg, 'FFFFC000'), base = add(T.base, 'FFFFC000'), help = add(T.help, 'FF999999')
  summarySheet(sum, rounds, last)
  monthSheet(mon, rounds)
  outSheet(out)
  settingsSheet(cfg, a, rounds)
  baseSheet(base, names, last)
  helpSheet(help)
  const tabs = rounds.map((r, i) => {
    const ws = add(r.tab, 'FF70AD47')
    roundSheet(ws, i, i === 0 ? { tab: T.base, isBase: true } : { tab: rounds[i - 1]!.tab, isBase: false }, last)
    return ws
  })
  // No password: only stops typing over formulas and deleting rows that later rounds point to.
  const opts = { formatColumns: true, formatRows: true, selectLockedCells: true, selectUnlockedCells: true }
  for (const ws of [sum, mon, out, cfg, base, ...tabs]) await ws.protect('', opts)
  wb.calcProperties.fullCalcOnLoad = true
}
