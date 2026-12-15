import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Me } from '@/features/auth/useMe'
import { meOf } from '@/features/newstory/fixtures'
import { ReportsPage } from './ReportsPage'

const meState: { data: Me | undefined } = { data: undefined }
vi.mock('@/features/auth/useMe', () => ({ useMe: () => meState }))
const prefsState = { prefs: { theme: 'dark', viewTeamId: null as string | null, autoToday: false } }
vi.mock('@/features/shell/usePrefs', () => ({ usePrefs: () => prefsState }))

const money = vi.hoisted(() => ({
  fetchIncomeMonths: vi.fn(),
  expenses: [] as unknown[],
}))
vi.mock('@/features/money/api', () => ({
  fetchIncomeMonths: (...a: unknown[]) => money.fetchIncomeMonths(...a),
  useExpenses: () => ({ data: money.expenses }),
  useCoinPlatforms: () => ({ data: [{ key: 'ridi', label: 'Ridi', host: 'ridibooks.com', perEp: 300, unit: 'x', packs: [], sort: 1 }] }),
  useCoinTotals: () => ({ data: { ridi: 100 } }),
}))

const h = vi.hoisted(() => ({ calls: [] as { table: string; method: string; args: unknown[] }[], data: {} as Record<string, unknown[]> }))

function chain(table: string) {
  const c: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'in', 'is', 'not', 'gte', 'lte', 'lt', 'or', 'order', 'range']) {
    c[m] = (...args: unknown[]) => {
      h.calls.push({ table, method: m, args })
      return c
    }
  }
  c.then = (a: (v: unknown) => unknown, b?: (e: unknown) => unknown) => Promise.resolve({ data: h.data[table] ?? [], error: null }).then(a, b)
  return c
}
vi.mock('@/lib/supabase', () => ({ supabase: { from: (t: string) => chain(t) } }))

const used = (table: string, method: string) => h.calls.filter((c) => c.table === table && c.method === method).map((c) => c.args)

function seed() {
  h.data = {
    stories: [
      { id: 's1', code: 'A01', name: 'เรื่องหนึ่ง', orig_name: '', team_id: 't1', person_id: 'p1', deleted_at: null },
      { id: 's2', code: 'B02', name: 'เรื่องสอง', orig_name: '', team_id: 't1', person_id: 'p2', deleted_at: null },
    ],
    story_status: [
      { story_id: 's1', week_start: '2026-12-07', day: 'จันทร์', status: 'done' },
      { story_id: 's1', week_start: '2026-12-07', day: 'อังคาร', status: 'skipped' },
      { story_id: 's1', week_start: '2026-12-07', day: 'พุธ', status: 'delayed' },
      { story_id: 's2', week_start: '2026-12-07', day: 'จันทร์', status: 'done' },
      { story_id: 's2', week_start: '2026-12-07', day: 'อังคาร', status: 'done' },
      { story_id: 'other-team', week_start: '2026-12-07', day: 'จันทร์', status: 'done' },
    ],
    backlog_episodes: [
      { id: 'e1', story_id: 's1', ep: '12', owner_person_id: null, added_at: '2026-12-01T00:00:00Z', done_at: null, deleted_at: null },
      { id: 'e2', story_id: 's2', ep: '5', owner_person_id: 'p1', added_at: '2026-12-05T00:00:00Z', done_at: '2026-12-10T05:00:00Z', deleted_at: null },
    ],
    people: [{ id: 'p1', name: 'สมชาย' }, { id: 'p2', name: 'สมศรี' }],
    coin_usage: [{ team_id: 't1', platform: 'ridi', coins: 100, date: '2026-12-03' }],
  }
  money.expenses = [{ id: 'x1', platform: 'Ridi', amount: 100, date: '2026-12-02', note: '', coins: 200, reimbursed: false, createdBy: null, deletedAt: null }]
  money.fetchIncomeMonths.mockResolvedValue([{ id: 'i1', teamId: 't1', storyId: 's1', month: '2026-12', amount: 500 }])
}

function renderPage() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ReportsPage />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-15T05:00:00Z'))
  h.calls = []
  prefsState.prefs.viewTeamId = null
  meState.data = meOf({ userId: 'u', role: 'lead' })
  seed()
})
afterEach(() => vi.useRealTimers())

const rowsOf = (name: string) => within(screen.getByRole('table', { name })).getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell').map((c) => c.textContent))

describe('ReportsPage', () => {
  test('shows the note, the period picker defaulting to เดือนนี้ and the work sections', async () => {
    renderPage()
    expect(await screen.findByRole('heading', { name: 'งานต่อคน' })).toBeInTheDocument()
    expect(screen.getByText('ข้อมูลนับจากที่ย้ายมาเว็บใหม่ (14/12/2026) ก่อนหน้านั้นเป็นข้อมูลจากเว็บเก่า')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'เดือนนี้' })).toHaveAttribute('aria-pressed', 'true')
    for (const n of ['เดือนที่แล้ว', '3 เดือน', '6 เดือน']) expect(screen.getByRole('button', { name: n })).toHaveAttribute('aria-pressed', 'false')

    // สมศรี: 2 done; สมชาย: 1 done + backlog ep e2 attributed to owner p1 = 2... sorted by done desc then skip/delay
    expect(rowsOf('งานต่อคน')).toEqual([
      ['สมชาย', '2', '1', '1', ''],
      ['สมศรี', '2', '0', '0', ''],
    ])
    expect(rowsOf('เรื่องที่ดีเลย์/ข้ามบ่อย')).toEqual([['A01 เรื่องหนึ่ง', 'สมชาย', '1', '1', '3']])
    expect(screen.getByRole('heading', { name: 'เรื่องที่ดีเลย์/ข้ามบ่อย' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'ตอนค้าง' })).toBeInTheDocument()
    expect(rowsOf('ตอนค้างต่อคน')).toEqual([['สมชาย', '1'], ['รวม', '1']])
    expect(rowsOf('ตอนค้างนานสุด')).toEqual([['A01 เรื่องหนึ่ง', '12', 'สมชาย', '14']])
    // rows of a story outside the fetched team scope are dropped
    expect(screen.queryByText('2026-12-07')).not.toBeInTheDocument()
  })

  test('the money section follows the existing coin valuation and shows totals', async () => {
    renderPage()
    expect(await screen.findByRole('heading', { name: 'เงิน' })).toBeInTheDocument()
    // rate = ฿100 / 200 coins = 0.5 -> 100 coins cost ฿50; income ฿500; profit ฿450; expenses ฿100
    expect(rowsOf('เงินรายเดือน')).toEqual([
      ['ธ.ค. 69', '฿50', '฿500', '฿450', '฿100'],
      ['รวม', '฿50', '฿500', '฿450', '฿100'],
    ])
    expect(screen.getByText('ค่าใช้จ่ายซื้อเหรียญ (ทุกทีม)')).toBeInTheDocument()
  })

  test('a lead is scoped to the teams they lead; the picker can narrow further', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'งานต่อคน' })
    expect(used('stories', 'in')).toContainEqual(['team_id', ['t1']])
    expect(used('coin_usage', 'in')).toContainEqual(['team_id', ['t1']])
  })

  test('choosing เดือนที่แล้ว refetches with last month bounds', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'งานต่อคน' })
    expect(used('story_status', 'gte')).toContainEqual(['week_start', '2026-11-30'])
    h.calls = []
    await userEvent.click(screen.getByRole('button', { name: 'เดือนที่แล้ว' }))
    await waitFor(() => expect(used('story_status', 'gte')).toContainEqual(['week_start', '2026-10-26']))
    expect(used('story_status', 'lte')).toContainEqual(['week_start', '2026-11-30'])
    expect(used('coin_usage', 'gte')).toContainEqual(['date', '2026-11-01'])
    expect(used('coin_usage', 'lte')).toContainEqual(['date', '2026-11-30'])
    expect(money.fetchIncomeMonths).toHaveBeenLastCalledWith(['2026-11'])
  })

  test('3 months adds a per-month breakdown with one column per month', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'งานต่อคน' })
    expect(screen.queryByRole('columnheader', { name: 'พ.ย. 69' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '3 เดือน' }))
    const t = await screen.findByRole('columnheader', { name: 'พ.ย. 69' })
    expect(t).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'ต.ค. 69' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'ธ.ค. 69' })).toBeInTheDocument()
  })

  test('a backup who is not a lead sees work reports but no money section and no money queries', async () => {
    meState.data = meOf({ role: null, isBackup: true })
    renderPage()
    await screen.findByRole('heading', { name: 'งานต่อคน' })
    expect(screen.queryByRole('heading', { name: 'เงิน' })).not.toBeInTheDocument()
    expect(used('coin_usage', 'select')).toEqual([])
    expect(money.fetchIncomeMonths).not.toHaveBeenCalled()
    expect(used('stories', 'in')).toEqual([]) // backup sees every team
  })

  test('shows the empty state in every section when nothing happened', async () => {
    h.data = { stories: [], story_status: [], backlog_episodes: [], people: [], coin_usage: [] }
    money.fetchIncomeMonths.mockResolvedValue([])
    money.expenses = []
    renderPage()
    await screen.findByRole('heading', { name: 'งานต่อคน' })
    await waitFor(() => expect(screen.getByRole('heading', { name: 'เงิน' })).toBeInTheDocument())
    expect(screen.getAllByText('ยังไม่มีข้อมูลในช่วงนี้').length).toBe(4)
  })
})
