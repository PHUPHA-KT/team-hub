import { beforeEach, describe, expect, test, vi } from 'vitest'
import { render, screen, waitFor, within, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import type { Team } from '@/features/admin/teams/api'
import type { Me } from '@/features/auth/useMe'
import { meOf } from '@/features/newstory/fixtures'
import type { CoinPlatform, CoinUse, Expense, Income } from '@/features/money/types'
import type { Story } from '@/features/work/types'
import { ConfirmProvider } from '@/features/work/components/ConfirmDialog'
import { bangkokMonthKey } from '@/lib/work/time'
import { IncomePage } from './IncomePage'

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))

const meState: { data: Me | undefined } = { data: undefined }
vi.mock('@/features/auth/useMe', () => ({ useMe: () => meState }))

const team = (id: string, name: string): Team => ({ id, name, sort: 1, splitRotate: [], splitLast: null, splitNext: 0, members: [], helpers: [] })
vi.mock('@/features/admin/teams/api', () => ({ useTeams: () => ({ data: [team('t1', 'ทีม1'), team('t2', 'ทีม2')] }) }))

const state: { deleted: Story[]; stories: Story[]; income: Income[]; usage: CoinUse[]; expenses: Expense[]; platforms: CoinPlatform[] } = {
  deleted: [], stories: [], income: [], usage: [], expenses: [], platforms: [],
}
vi.mock('@/features/work/api', () => ({
  useStories: () => ({ data: state.stories }),
  useDeletedStories: () => ({ data: state.deleted }),
}))
const api = vi.hoisted(() => ({
  setIncome: vi.fn((..._a: unknown[]) => Promise.resolve(true)),
  importIncome: vi.fn((..._a: unknown[]) => Promise.resolve(1)),
  fetchIncomeMonths: vi.fn((..._a: unknown[]) => Promise.resolve([] as Income[])),
}))
vi.mock('@/features/money/api', () => ({
  ...api,
  useIncome: () => ({ data: state.income }),
  useCoinUsage: () => ({ data: state.usage }),
  useCoinTotals: () => ({ data: {} }),
  useExpenses: () => ({ data: state.expenses }),
  useCoinPlatforms: () => ({ data: state.platforms }),
}))
const excel = vi.hoisted(() => ({
  readSheet: vi.fn((..._a: unknown[]) => Promise.resolve([] as unknown[][])),
  downloadXlsx: vi.fn((..._a: unknown[]) => Promise.resolve()),
}))
vi.mock('./excel', () => excel)

const story = (o: Partial<Story> & Pick<Story, 'id' | 'code'>): Story => ({
  teamId: 't1', personId: null, name: `ชื่อ ${o.code}`, origName: '', days: ['จันทร์'], monthDates: [], monthDatesSince: null,
  link: '', gdrive: '', lastEp: null, coinsPerEp: null, dropped: null, pauseUntil: null, note: '', lcCheckedAt: null, lcCheckedBy: null,
  lcFound: false, seasonCheckedAt: null, seasonCheckedBy: null, backlog: [], ...o,
})
const use = (o: Partial<CoinUse>): CoinUse => ({
  id: 'u1', teamId: 't1', platform: 'ridi', coins: 900, eps: [], storyId: 's2', backlogEpId: null, date: '2026-03-05',
  note: '', createdBy: null, byName: null, createdAt: '', deletedAt: null, ...o,
})

beforeEach(() => {
  vi.clearAllMocks()
  api.fetchIncomeMonths.mockImplementation(() => Promise.resolve(state.income))
  state.deleted = []
  meState.data = meOf({ userId: 'u', isAdmin: true })
  state.stories = [
    story({ id: 's2', code: '18-10' }),
    story({ id: 's1', code: '18-9' }),
    story({ id: 's3', code: '18-11', dropped: 'ended' }),
  ]
  state.income = [{ id: 'i1', teamId: 't1', storyId: 's1', month: '2026-03', amount: 1000 }]
  state.usage = [use({})]
  state.expenses = [{ id: 'e1', platform: 'Ridi', amount: 175, date: '2026-01-01', note: '', coins: 5000, reimbursed: false, createdBy: 'u', deletedAt: null }]
  state.platforms = [{ key: 'ridi', label: 'Ridi', host: 'ridibooks.com', perEp: 300, unit: '캐시', sort: 1, packs: [] }]
})

function setup(path = '/income?m=2026-03') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ConfirmProvider>
        <IncomePage />
      </ConfirmProvider>
    </MemoryRouter>,
  )
}
const bodyRows = () => within(screen.getByRole('table')).getAllByRole('row').slice(1, -1)

describe('IncomePage', () => {
  test('rows sorted by code, footer sums, negative profit red', () => {
    setup()
    const rows = bodyRows()
    expect(rows).toHaveLength(2)
    expect(rows[0]!.textContent).toContain('18-9')
    expect(rows[1]!.textContent).toContain('18-10')
    const foot = within(screen.getByRole('table')).getAllByRole('row').at(-1)!
    expect(foot.textContent).toContain('รวม 2 เรื่อง')
    expect(foot.textContent).toContain('฿1,000')
    expect(foot.textContent).toContain('฿969')
    const negative = within(rows[1]!).getByText('\u2212฿32', { selector: 'td' })
    expect(negative.style.color).not.toBe('')
  })

  test('team card text', () => {
    setup()
    expect(screen.getByText('รายได้ ฿1,000 − ค่าเหรียญ ฿32')).toBeTruthy()
  })

  test('typing saves on blur, clearing sends null', async () => {
    setup()
    const first = screen.getByLabelText('รายได้ 18-10')
    await userEvent.type(first, '1500')
    await userEvent.tab()
    expect(api.setIncome).toHaveBeenCalledWith('s2', '2026-03', 1500)
    await userEvent.clear(screen.getByLabelText('รายได้ 18-9'))
    await userEvent.tab()
    expect(api.setIncome).toHaveBeenCalledWith('s1', '2026-03', null)
  })

  test('Enter moves focus to the next input', async () => {
    setup()
    const a = screen.getByLabelText('รายได้ 18-9')
    await userEvent.click(a)
    await userEvent.keyboard('{Enter}')
    expect(document.activeElement).toBe(screen.getByLabelText('รายได้ 18-10'))
  })

  test('previous month button changes the month', async () => {
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'เดือนก่อน' }))
    expect((screen.getByLabelText('เดือน') as HTMLInputElement).value).toBe('2026-02')
  })

  test('dropped chip reveals the dropped story', async () => {
    setup()
    expect(screen.queryByText('18-11')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'รวมเรื่องดรอป/จบ' }))
    expect(screen.getByText('18-11')).toBeTruthy()
    expect(screen.getByRole('button', { name: '✓ รวมเรื่องดรอป/จบ' })).toBeTruthy()
  })

  test('orphan row', () => {
    state.income = [...state.income, { id: 'i2', teamId: 't1', storyId: 'gone', month: '2026-03', amount: 500 }]
    setup()
    expect(screen.getByText('(ลบจากงานประจำแล้ว)')).toBeTruthy()
    expect(screen.getByText('รวม 3 เรื่อง')).toBeTruthy()
    expect(screen.queryByText('gone')).toBeNull()
    expect(screen.getByText('—')).toBeTruthy()
  })

  test('a deleted story orphan shows its code', () => {
    state.income = [...state.income, { id: 'i2', teamId: 't1', storyId: 'gone', month: '2026-03', amount: 500 }]
    state.deleted = [story({ id: 'gone', code: '77-7' })]
    setup()
    expect(screen.getByText('77-7')).toBeTruthy()
  })

  test('a story moved to another team with old-team income is a normal row for the old team lead', async () => {
    meState.data = meOf({ userId: 'u', isAdmin: false, teams: [{ teamId: 't1', role: 'lead' }] } as never)
    state.stories = [story({ id: 's9', code: '55-5', teamId: 't2' })]
    state.income = [{ id: 'i9', teamId: 't1', storyId: 's9', month: '2026-03', amount: 800 }]
    state.usage = []
    setup()
    expect(screen.queryByText('(ลบจากงานประจำแล้ว)')).toBeNull()
    const row = bodyRows()[0]!
    expect(row.textContent).toContain('55-5')
    const input = within(row).getByLabelText('รายได้ 55-5') as HTMLInputElement
    expect(input.value).toBe('800')
    await userEvent.clear(input)
    await userEvent.type(input, '900')
    await userEvent.tab()
    expect(api.setIncome).toHaveBeenCalledWith('s9', '2026-03', 900)
  })

  test('a story of a team the user does not lead is read-only even when shown', () => {
    meState.data = meOf({ userId: 'u', isAdmin: false, teams: [{ teamId: 't1', role: 'lead' }] } as never)
    state.stories = [story({ id: 's8', code: '44-4', teamId: 't2' })]
    state.income = [{ id: 'i8', teamId: 't2', storyId: 's8', month: '2026-03', amount: 800 }]
    state.usage = [use({ teamId: 't1', storyId: 's8', platform: 'ridi' })]
    setup()
    expect(bodyRows()[0]!.querySelector('input')).toBeNull()
  })

  test('an invalid ?m= falls back to the current month', () => {
    setup('/income?m=2026-13')
    expect((screen.getByLabelText('เดือน') as HTMLInputElement).value).toBe(bangkokMonthKey())
  })

  test('import confirms then calls importIncome with changed items', async () => {
    excel.readSheet.mockResolvedValueOnce([
      ['รหัส', 'รายได้'], ['18-9', 1000], ['18-10', 2000], ['99-9', 5],
    ])
    setup()
    const file = new File(['x'], 'in.xlsx')
    fireEvent.change(screen.getByTestId('income-file'), { target: { files: [file] } })
    expect(await screen.findByText(/ใส่ได้ 2 เรื่อง/)).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'ตกลง' }))
    await waitFor(() => expect(api.importIncome).toHaveBeenCalledWith([{ storyId: 's2', code: '18-10', month: '2026-03', amount: 2000, changed: true }]))
    expect(toast.success).toHaveBeenCalledWith('นำเข้าแล้ว 1 เรื่อง')
    expect(api.fetchIncomeMonths).toHaveBeenCalledWith(['2026-03'])
  })

  test('import uses the RPC count in the toast and existing rows of the imported month for changed', async () => {
    api.importIncome.mockResolvedValueOnce(3)
    api.fetchIncomeMonths.mockResolvedValueOnce([{ id: 'x', teamId: 't1', storyId: 's2', month: '2026-02', amount: 2000 }])
    excel.readSheet.mockResolvedValueOnce([['เดือน', 'รหัส', 'รายได้'], ['2026-02', '18-10', 2000], ['2026-02', '18-9', 10]])
    setup()
    fireEvent.change(screen.getByTestId('income-file'), { target: { files: [new File(['x'], 'in.xlsx')] } })
    await userEvent.click(await screen.findByRole('button', { name: 'ตกลง' }))
    await waitFor(() => expect(api.importIncome).toHaveBeenCalled())
    expect(api.importIncome).toHaveBeenCalledWith([{ storyId: 's1', code: '18-9', month: '2026-02', amount: 10, changed: true }])
    expect(toast.success).toHaveBeenCalledWith('นำเข้าแล้ว 3 เรื่อง')
  })

  test('import with no header errors', async () => {
    excel.readSheet.mockResolvedValueOnce([['a', 'b']])
    setup()
    fireEvent.change(screen.getByTestId('income-file'), { target: { files: [new File(['x'], 'in.csv')] } })
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('ไม่พบหัวตาราง — ต้องมีคอลัมน์ "รหัส" และ "รายได้"'))
  })

  test('export passes name, sheet and header row', async () => {
    setup()
    await userEvent.click(screen.getByRole('button', { name: /Export Excel/ }))
    expect(excel.downloadXlsx).toHaveBeenCalledTimes(1)
    const [name, sheet, rows, widths] = excel.downloadXlsx.mock.calls[0]!
    expect(name).toBe('รายได้-ทุกทีม-2026-03.xlsx')
    expect(sheet).toBe('รายได้ 2026-03')
    expect((rows as unknown[][])[0]).toEqual(['เดือน', 'รหัส', 'เรื่อง', 'ทีม', 'รายได้', 'ค่าเหรียญ', 'กำไร'])
    expect(widths).toEqual([10, 14, 36, 10, 12, 12, 12])
  })
})
