import { beforeEach, describe, expect, test, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Me } from '@/features/auth/useMe'
import { meOf } from '@/features/newstory/fixtures'
import { HistoryPage } from './HistoryPage'

const meState: { data: Me | undefined } = { data: undefined }
vi.mock('@/features/auth/useMe', () => ({ useMe: () => meState }))

const h = vi.hoisted(() => ({ calls: [] as { method: string; args: unknown[] }[], audit: [] as unknown[][] }))

function chain(table: string) {
  const c: Record<string, unknown> = {}
  const log = (m: string) => (...args: unknown[]) => {
    if (table === 'audit_log') h.calls.push({ method: m, args })
    return c
  }
  for (const m of ['select', 'eq', 'in', 'not', 'is', 'gte', 'lt', 'or', 'order', 'limit']) c[m] = log(m)
  c.then = (a: (v: unknown) => unknown, b?: (e: unknown) => unknown) => {
    const data =
      table === 'audit_log' ? (h.audit.shift() ?? [])
      : table === 'teams' ? [{ id: 't1', name: 'ทีม1' }]
      : [{ id: 'p1', user_id: 'u1', name: 'สมชาย' }]
    return Promise.resolve({ data, error: null }).then(a, b)
  }
  return c
}
vi.mock('@/lib/supabase', () => ({ supabase: { from: (t: string) => chain(t) } }))

const row = (id: number, o: Record<string, unknown> = {}) => ({
  id, at: '2026-12-14T13:05:00Z', user_id: 'u1', table_name: 'expenses', row_id: 'e', action: 'insert',
  diff: { platform: 'Ridi', amount: 250 }, story_id: null, team_id: null, ...o,
})
const used = (m: string) => h.calls.filter((c) => c.method === m).map((c) => c.args)

function renderPage() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <HistoryPage />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  h.calls = []
  h.audit = []
  meState.data = meOf({ userId: 'u', role: 'lead' })
})

describe('HistoryPage', () => {
  test('renders rows with the actor name and hides system rows by default', async () => {
    h.audit = [[row(2), row(1, { user_id: null, table_name: 'people', diff: { name: 'สมศรี' } })]]
    renderPage()
    expect(await screen.findByText('14/12/2026 20:05 · สมชาย · ค่าใช้จ่าย เพิ่มค่าใช้จ่าย Ridi ฿250')).toBeInTheDocument()
    expect(screen.getByText(/· ระบบ · /)).toBeInTheDocument()
    expect(used('not')).toContainEqual(['user_id', 'is', null])
  })

  test('checking the system box drops the user_id filter', async () => {
    h.audit = [[row(1)], [row(1)]]
    renderPage()
    await screen.findByText(/ · สมชาย · /)
    h.calls = []
    await userEvent.click(screen.getByRole('checkbox', { name: 'แสดงรายการจากระบบ (import)' }))
    await waitFor(() => expect(used('limit').length).toBeGreaterThan(0))
    expect(used('not')).toEqual([])
  })

  test('type filter maps to its tables', async () => {
    h.audit = [[row(1)], [row(1)]]
    renderPage()
    await screen.findByText(/ · สมชาย · /)
    h.calls = []
    await userEvent.selectOptions(screen.getByLabelText('ประเภท'), 'เรื่องใหม่')
    await waitFor(() => expect(used('in').length).toBeGreaterThan(0))
    expect(used('in')[0]).toEqual(['table_name', ['new_stories', 'new_story_ticks', 'schedule_entries', 'team_notes']])
  })

  test('a backup who is not a lead cannot pick เงิน and never queries money tables', async () => {
    meState.data = meOf({ role: null, isBackup: true })
    h.audit = [[]]
    renderPage()
    expect(await screen.findByText('ยังไม่มีประวัติในช่วงนี้')).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'เงิน' })).not.toBeInTheDocument()
    const tables = used('in').find((a) => a[0] === 'table_name')?.[1] as string[]
    expect(tables).not.toContain('expenses')
    expect(tables).toContain('stories')
  })

  test('date range becomes Bangkok-day UTC bounds', async () => {
    h.audit = [[row(1)], [row(1)], [row(1)]]
    renderPage()
    await screen.findByText(/ · สมชาย · /)
    h.calls = []
    await userEvent.type(screen.getByLabelText('จาก'), '2026-12-10')
    await userEvent.type(screen.getByLabelText('ถึง'), '2026-12-12')
    await waitFor(() => expect(used('lt')).toContainEqual(['at', '2026-12-12T17:00:00.000Z']))
    expect(used('gte')).toContainEqual(['at', '2026-12-09T17:00:00.000Z'])
  })

  test('โหลดเพิ่ม appends the next page via keyset and expanding shows raw changes', async () => {
    const first = Array.from({ length: 100 }, (_, i) => row(200 - i, { at: '2026-12-14T13:05:00Z' }))
    h.audit = [first, [row(50, { diff: { amount: [100, 250] }, action: 'update' })]]
    renderPage()
    await screen.findAllByText(/ · สมชาย · /)
    await userEvent.click(screen.getByRole('button', { name: 'โหลดเพิ่ม' }))
    await waitFor(() => expect(screen.getAllByRole('button', { expanded: false })).toHaveLength(101))
    expect(used('or').at(-1)).toEqual(['at.lt.2026-12-14T13:05:00Z,and(at.eq.2026-12-14T13:05:00Z,id.lt.101)'])
    expect(screen.queryByRole('button', { name: 'โหลดเพิ่ม' })).not.toBeInTheDocument()
    await userEvent.click(screen.getAllByRole('button', { expanded: false })[100]!)
    expect(screen.getByText('จำนวนเงิน: 100 → 250')).toBeInTheDocument()
  })
})
