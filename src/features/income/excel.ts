import { parseCsv } from '@/lib/money/sheet'

/** Plain value of one cell: rich text, formulas, hyperlinks and dates flattened to text, number or serial. */
function flatten(v: unknown): unknown {
  if (v === null || v === undefined) return ''
  if (v instanceof Date) return v.getTime() / 86400000 + 25569
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>
    if (Array.isArray(o.richText)) return (o.richText as { text?: string }[]).map((r) => r.text ?? '').join('')
    if ('result' in o) return flatten(o.result)
    if (typeof o.text === 'string') return o.text
    if (typeof o.error === 'string') return o.error
    return ''
  }
  return v
}

/** `.csv` (any case) goes through the CSV parser; anything else is read as .xlsx (first sheet only). */
export async function readSheet(file: File): Promise<unknown[][]> {
  try {
    if (/\.csv$/i.test(file.name)) return parseCsv(await file.text())
    const ExcelJS = (await import('exceljs')).default
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(await file.arrayBuffer())
    const ws = wb.worksheets[0]
    if (!ws) throw new Error('ไม่พบชีตในไฟล์')
    const out: unknown[][] = []
    for (let r = 1; r <= ws.rowCount; r++) {
      const cells: unknown[] = []
      ws.getRow(r).eachCell({ includeEmpty: true }, (c, col) => {
        cells[col - 1] = flatten(c.value)
      })
      out.push(Array.from(cells, (c) => c ?? ''))
    }
    return out
  } catch (e) {
    throw new Error(`อ่านไฟล์ไม่ได้ — ${e instanceof Error ? e.message : String(e)}`)
  }
}

export async function downloadXlsx(
  fileName: string,
  sheetName: string,
  rows: (string | number | null)[][],
  widths: number[],
): Promise<void> {
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet(sheetName.slice(0, 31))
  ws.columns = widths.map((width) => ({ width }))
  rows.forEach((r) => ws.addRow(r))
  ws.getRow(1).font = { bold: true }
  const buf = await wb.xlsx.writeBuffer()
  const url = URL.createObjectURL(
    new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
  )
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
