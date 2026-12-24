import { readFileSync } from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import ExcelJS from 'exceljs'
import { describe, expect, it } from 'vitest'
import { defaultRound, parseSummary } from '@/features/ledger/summary'
import { buildLedger } from './template'

// The script runs inside Google Sheets; only its plain functions are exercised here.
interface Script {
  buildSummary_: (d: unknown) => unknown
  mergeNames_: (rows: string[], names: string[], known?: string[]) => { put: { at: number; name: string }[]; left: number }
  newStories_: (known: string[], s: { code: string; name: string }[]) => string[]
  relabel_: (values: string[], formulas: string[], s: { code: string; name: string }[]) => { at: number; name: string }[]
  parseMonth_: (t: string) => { y: number; m: number } | null
  addMonths_: (r: { y: number; m: number }, n: number) => { y: number; m: number }
  roundName_: (r: { y: number; m: number }) => string
}
const code = readFileSync(path.join(import.meta.dirname, 'Code.gs'), 'utf8')
const gs = vm.runInNewContext(`${code}\n;({ buildSummary_, mergeNames_, newStories_, relabel_, parseMonth_, addMonths_, roundName_ })`) as Script
/** Objects from another vm context have other prototypes; what is sent is JSON anyway. */
const json = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T

const month = (name: string, income: number, expense: number) =>
  [name, income, 0, 0, 0, 0, income, expense, 0, 0, 0, 0, 0, expense, income - expense, (income - expense) / 4]
const story = (name: string, total: number | string) => [name, ...Array<string>(12).fill(''), total]
const input = {
  team: 'ทีม1', sharers: 4, sites: ['A', 'B', 'C', 'D', 'E'], current: '25-01-2570',
  months: [month('25-12-2569', 100.004, 20), month('25-01-2570', 0, 0), month('25-02-2570', 0, 0), month('25-03-2570', 0, 40)],
  rounds: [
    { warning: '⚠ ตรวจ', rows: [story('น้อย', 10), story('มาก', 90), story('ศูนย์', 0), story('', '')] },
    { warning: '', rows: [] }, { warning: 'ยังไม่ถึงรอบนี้', rows: [] }, { warning: 'ยังไม่ถึงรอบนี้', rows: [] },
  ],
  people: [['เอ', 5, 0, 0, 20, 1, 6, 20], ['', '', '', '', '', '', '', '']],
}

describe('Code.gs', () => {
  it('builds a summary the website can read', () => {
    const s = parseSummary(json(gs.buildSummary_(input)))!
    // A future round without money is left out; one with money is kept.
    expect(s.rounds.map((r) => r.name)).toEqual(['25-12-2569', '25-01-2570', '25-03-2570'])
    expect(s.rounds[0]).toMatchObject({ income: 100, facebook: 20, expense: 20, net: 80, each: 20, warning: '⚠ ตรวจ', stories: [{ name: 'มาก', total: 90 }, { name: 'น้อย', total: 10 }] })
    expect(s.rounds[2]!.warning).toBe('')
    expect(s.people).toEqual([{ name: 'เอ', carried: 5, share: 20, refund: 1, paid: 6, left: 20 }])
    expect(defaultRound(s)).toBe('25-01-2570')
  })
  it('refuses to send a formula error as a number', () => {
    expect(() => gs.buildSummary_({ ...input, people: [['เอ', '#REF!', 0, 0, 0, 0, 0, 0]] })).toThrow('#REF!')
  })
  it('adds only names the sheet has never had, into free rows', () => {
    expect(json(gs.mergeNames_(['ก', '', 'ข', ''], ['ก', 'ค', 'จบแล้ว', 'ง', 'จ'], ['จบแล้ว']))).toEqual({ put: [{ at: 1, name: 'ค' }, { at: 3, name: 'ง' }], left: 1 })
  })
  it('adds only stories the sheet has under no form of their name', () => {
    const site = [{ code: '1-1', name: 'ก' }, { code: '0-2', name: 'ข' }, { code: '3', name: 'ค ' }, { code: '4', name: 'ซ้ำ' }, { code: '5', name: 'ซ้ำ' }, { code: '6', name: 'ใหม่' }, { code: '', name: 'ไม่มีรหัส' }]
    // Plain, under an older code, with the code appended, and one of two equal names.
    expect(json(gs.newStories_(['ก', '1-2 · ข', 'ค [3]', '4 · ซ้ำ', ''], site))).toEqual(['5 · ซ้ำ', '6 · ใหม่', 'ไม่มีรหัส'])
  })
  it('puts codes on typed names only, and refreshes a changed code', () => {
    const site = [{ code: '1-1', name: 'ก' }, { code: '0-2', name: 'ข' }, { code: '4', name: 'ซ้ำ' }, { code: '5', name: 'ซ้ำ' }]
    const cells = ['ก', '1-2 · ข', 'ก', 'พิมพ์เอง', '', 'ซ้ำ', 'ซ้ำ [5]', '1-1 · ก']
    expect(json(gs.relabel_(cells, ['', '', '=X', '', '', '', '', ''], site))).toEqual([{ at: 0, name: '1-1 · ก' }, { at: 1, name: '0-2 · ข' }, { at: 6, name: '5 · ซ้ำ' }])
  })
  it('knows a code someone typed by hand', () => {
    const site = [{ code: '3-18-92', name: 'ก ข' }, { code: '1-1', name: 'ซ้ำ' }, { code: '1-2', name: 'ซ้ำ' }]
    const cells = ['3-18-92 ก ข', '1-2 - ซ้ำ', '7 วัน']
    expect(json(gs.newStories_(cells, site))).toEqual(['1-1 · ซ้ำ'])
    expect(json(gs.relabel_(cells, ['', '', ''], site))).toEqual([{ at: 0, name: '3-18-92 · ก ข' }, { at: 1, name: '1-2 · ซ้ำ' }])
  })
  it('reads and names rounds', () => {
    expect(json(gs.parseMonth_('12/2569'))).toEqual({ y: 2026, m: 12 })
    expect(json(gs.parseMonth_('25-12-2569'))).toEqual({ y: 2026, m: 12 })
    expect(gs.parseMonth_('13/2569')).toBeNull()
    expect(gs.roundName_(gs.addMonths_({ y: 2026, m: 12 }, 1))).toBe('25-01-2570')
  })
})

describe('template', () => {
  it('has the cells the script reads and writes', async () => {
    const wb = new ExcelJS.Workbook()
    await buildLedger(wb, { teamName: 'ท', members: [], stories: [], firstRound: '2026-12' })
    const at = (tab: string, ref: string) => wb.getWorksheet(tab)!.getCell(ref)
    expect(wb.worksheets.filter((w) => /^25-\d{2}-\d{4}$/.test(w.name)).map((w) => w.name)).toHaveLength(12)
    expect(at('ตั้งค่า', 'A8').value).toContain('สมาชิก')
    expect(at('ตั้งค่า', 'B7').value).toBe('ท')
    expect(at('ตั้งค่า', 'D4').value).toBe('ส่งขึ้นเว็บล่าสุด')
    expect(at('ยอดรายเดือน', 'P4').value).toBe('ได้คนละ')
    expect(at('ยอดรายเดือน', 'N4').value).toBe('รวมค่าใช้จ่าย')
    expect(['A', 'B', 'E', 'F', 'G', 'H'].map((c) => at('สรุป', `${c}32`).value)).toEqual(['สมาชิก', 'ยอดยกมา', 'ส่วนแบ่งสะสมทั้งหมด', 'คืนเงินสะสม', 'โอนไปแล้ว', 'คงเหลือ'])
    expect(at('25-12-2569', 'N11').value).toBe('รวมเรื่องนี้')
    expect(['C', 'F', 'I', 'L'].map((c) => at('25-12-2569', `${c}11`).value)).toEqual(Array(4).fill('ยอดล่าสุด ✏'))
  })
})
