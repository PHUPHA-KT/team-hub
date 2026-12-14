import { describe, expect, test } from 'vitest'
import type { Income } from '@/features/money/types'
import type { Story } from '@/features/work/types'
import type { IncomeRow } from '@/lib/money/income'
import {
  cellMonth, findHeader, importConfirmText, incomeExportRows, parseCsv, planIncomeImport, type ImportPlan,
} from '@/lib/money/sheet'

describe('parseCsv', () => {
  test('bom, quotes, crlf', () => {
    expect(parseCsv('\uFEFFรหัส,รายได้\n"18-1","1,234"\r\n')).toEqual([['รหัส', 'รายได้'], ['18-1', '1,234']])
  })
  test('escaped quote and last row without newline', () => {
    expect(parseCsv('a,"b ""q"" c"\nx,y')).toEqual([['a', 'b "q" c'], ['x', 'y']])
  })
})

describe('cellMonth', () => {
  test('cases', () => {
    expect(cellMonth(45717, 'F')).toBe('2025-03')
    expect(cellMonth('2569-03', 'F')).toBe('2026-03')
    expect(cellMonth('2026/3', 'F')).toBe('2026-03')
    expect(cellMonth('2026.11-05', 'F')).toBe('2026-11')
    expect(cellMonth('2026-13', 'F')).toBe('F')
    expect(cellMonth('', 'F')).toBe('F')
    expect(cellMonth(undefined, 'F')).toBe('F')
    expect(cellMonth(5, 'F')).toBe('F')
  })
})

describe('findHeader', () => {
  test('a month word inside the amount header is not a month column', () => {
    expect(findHeader([['รหัส', 'รายได้เดือนนี้']])).toEqual({ row: 0, code: 0, amount: 1, month: null })
  })

  test('skips title rows, prefers exact match', () => {
    const rows = [['รายงาน'], [], ['เดือน', 'รายได้สุทธิ', 'รหัส', ' รายได้ ']]
    expect(findHeader(rows)).toEqual({ row: 2, code: 2, amount: 3, month: 0 })
  })
  test('no month column, none', () => {
    expect(findHeader([['รหัส', 'รายได้']])).toEqual({ row: 0, code: 0, amount: 1, month: null })
    expect(findHeader([['a', 'b']])).toBeNull()
  })
})

describe('planIncomeImport', () => {
  const stories = [
    { id: 's1', code: '18-1', teamId: 't1' }, { id: 's2', code: '18-5', teamId: 't1' }, { id: 's3', code: '18-5', teamId: 't1' },
    { id: 's4', code: '9-1', teamId: 't2' }, { id: 's5', code: 'A-1', teamId: 't1' },
  ] as Pick<Story, 'id' | 'code' | 'teamId'>[]
  const existing: Income[] = [{ id: 'i', teamId: 't1', storyId: 's5', month: '2026-03', amount: 700 }]
  const args = { stories, canLead: (t: string) => t === 't1', existing, fallbackMonth: '2026-03' }
  const rows = [
    ['title'],
    ['รหัส', 'รายได้', 'เดือน'],
    ['18-1', '1,234 ฿', ''],
    ['18-2', 100],
    ['18-5', 50],
    ['9-1', 10],
    ['a-1 ', 700],
    ['18-1', 0],
    ['', 5],
    ['18-1', 'abc'],
  ]
  test('plan', () => {
    const p = planIncomeImport(rows, args) as ImportPlan
    expect(p.items).toEqual([
      { storyId: 's1', code: '18-1', month: '2026-03', amount: 1234, changed: true },
      { storyId: 's5', code: 'A-1', month: '2026-03', amount: 700, changed: false },
    ])
    expect(p.notFound).toEqual(['18-2'])
    expect(p.dup).toEqual(['18-5'])
    expect(p.noAccess).toEqual(['9-1'])
    expect(p.months).toEqual(['2026-03'])
    expect(p.total).toBe(1934)
  })
  test('later row for same story+month wins', () => {
    const p = planIncomeImport([['รหัส', 'รายได้'], ['18-1', 5], ['18-1', 8]], args) as ImportPlan
    expect(p.items).toHaveLength(1)
    expect(p.items[0]!.amount).toBe(8)
  })
  test('no header', () => {
    expect(planIncomeImport([['x']], args)).toEqual({ error: 'noHeader' })
  })
})

describe('importConfirmText', () => {
  const plan: ImportPlan = {
    items: [
      { storyId: 'a', code: '1', month: '2026-03', amount: 1000, changed: true },
      { storyId: 'b', code: '2', month: '2026-04', amount: 500, changed: false },
    ],
    notFound: ['n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'n7', 'n8', 'n9'],
    dup: ['d1', 'd2'],
    noAccess: ['x1'],
    months: ['2026-03', '2026-04'],
    total: 1500,
  }
  test('full text', () => {
    expect(importConfirmText(plan, 'f.xlsx')).toBe(
      [
        'ไฟล์ f.xlsx',
        'เดือน: มี.ค. 69, เม.ย. 69',
        'ใส่ได้ 2 เรื่อง (เปลี่ยนจากเดิม 1) · รวม ฿1,500',
        'ไม่พบรหัส 9: n1, n2, n3, n4, n5, n6, n7, n8 …',
        'รหัสซ้ำหลายเรื่อง (ข้าม) 2: d1, d2',
        'ไม่มีสิทธิ์ (ข้าม) 1: x1',
        '',
        'ยอดของเรื่องที่มีอยู่แล้วจะถูกแทนด้วยยอดในไฟล์',
      ].join('\n'),
    )
  })
  test('optional lines omitted', () => {
    const t = importConfirmText({ ...plan, notFound: [], dup: [], noAccess: [] }, 'f.csv')
    expect(t).not.toContain('ไม่พบรหัส')
    expect(t).not.toContain('ไม่มีสิทธิ์')
    expect(t).not.toContain('รหัสซ้ำ')
  })
})

describe('incomeExportRows', () => {
  const row = (amount: number, cost: number): IncomeRow => ({
    story: { id: 's', code: '18-1', name: 'ชื่อ', origName: '' } as Story, teamId: 't1', amount, cost, coins: 1, profit: amount - cost,
  })
  test('header and cells', () => {
    const r = incomeExportRows([row(1000, 300.4), row(0, 0), row(0, 20.2)], '2026-03', () => 'ทีม 1')
    expect(r[0]).toEqual(['เดือน', 'รหัส', 'เรื่อง', 'ทีม', 'รายได้', 'ค่าเหรียญ', 'กำไร'])
    expect(r[1]).toEqual(['2026-03', '18-1', 'ชื่อ', 'ทีม 1', 1000, 300, 700])
    expect(r[2]).toEqual(['2026-03', '18-1', 'ชื่อ', 'ทีม 1', null, null, null])
    expect(r[3]).toEqual(['2026-03', '18-1', 'ชื่อ', 'ทีม 1', null, 20, -20])
  })
})
