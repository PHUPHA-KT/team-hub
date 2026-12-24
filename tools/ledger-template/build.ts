/** Writes the blank ledger workbook: npm run ledger:template -- <out.xlsx> [first round YYYY-MM]. */
import ExcelJS from 'exceljs'
import { buildLedger } from './template'

const out = process.argv[2]
if (!out) throw new Error('usage: npm run ledger:template -- <out.xlsx> [YYYY-MM]')
const firstRound = process.argv[3] ?? new Date().toISOString().slice(0, 7)

const wb = new ExcelJS.Workbook()
await buildLedger(wb, { teamName: '(ยังไม่เชื่อม)', members: [], stories: [], firstRound })
await wb.xlsx.writeFile(out)
console.log(`wrote ${out}`)
