import { beforeEach, describe, expect, test, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Team } from '@/features/admin/teams/api'
import { card } from './fixtures'
import { SplitDialog } from './SplitDialog'

const toastError = vi.fn()
const toastSuccess = vi.fn()
vi.mock('sonner', () => ({ toast: { success: (m: string) => toastSuccess(m), error: (m: string) => toastError(m) } }))

const mem = (id: string) => ({ personId: id, name: `คน${id}`, role: 'member' as const })
const teamState = vi.hoisted(() => ({ teams: [] as Team[] }))
vi.mock('@/features/admin/teams/api', () => ({
  teamsQueryOptions: { queryKey: ['teams'], queryFn: () => Promise.resolve(teamState.teams) },
}))
const api = vi.hoisted(() => ({ saveSplit: vi.fn(() => Promise.resolve(true)) }))
vi.mock('./api', () => api)

const team = (o: Partial<Team> = {}): Team => ({
  id: 't1', name: 'ทีม1', sort: 1, splitRotate: ['A', 'B', 'C'], splitLast: 'Z', splitNext: 1,
  members: ['A', 'B', 'C', 'Z'].map(mem), ...o,
})
const nameOf = (id: string) => (id === 'X' ? '' : `คน${id}`)

beforeEach(() => {
  vi.clearAllMocks()
  teamState.teams = [team()]
})

function open(c = card({ id: 'c1', code: '18-30' }), onClose = vi.fn(), qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })) {
  render(
    <QueryClientProvider client={qc}>
      <SplitDialog card={c} nameOf={nameOf} onClose={onClose} />
    </QueryClientProvider>,
  )
  return onClose
}

const names = () => screen.getAllByRole('row').slice(1).map((r) => within(r).getByTestId('split-name').textContent)

describe('SplitDialog', () => {
  test('a card without a split starts at the pointer: B, C, A, then the fixed last', async () => {
    open()
    expect(await screen.findByText('✂ แบ่งตอน — 18-30')).toBeInTheDocument()
    expect(names()).toEqual(['คนB', 'คนC', 'คนA', 'คนZ'])
    expect(screen.getAllByText('ใส่ช่วงตอน').length).toBeGreaterThan(0)
  })

  test('the range is divided round-robin', async () => {
    open()
    await screen.findByText('✂ แบ่งตอน — 18-30')
    await userEvent.clear(screen.getByLabelText('ตอนแรก'))
    await userEvent.type(screen.getByLabelText('ตอนแรก'), '0')
    await userEvent.type(screen.getByLabelText('ถึงตอน'), '9')
    const first = screen.getAllByRole('row')[1]!
    expect(within(first).getByText('ตอนที่ 0, 4, 8')).toBeInTheDocument()
    expect(within(first).getByText('3 ตอน')).toBeInTheDocument()
  })

  test('↻ สลับ gives the next person the biggest share and บันทึก saves that order', async () => {
    const onClose = open()
    await screen.findByText('✂ แบ่งตอน — 18-30')
    await userEvent.clear(screen.getByLabelText('ตอนแรก'))
    await userEvent.type(screen.getByLabelText('ตอนแรก'), '0')
    await userEvent.type(screen.getByLabelText('ถึงตอน'), '9')
    await userEvent.click(screen.getByRole('button', { name: '↻ สลับ' }))
    expect(names()).toEqual(['คนC', 'คนA', 'คนB', 'คนZ'])
    await userEvent.click(screen.getByRole('button', { name: 'บันทึก' }))
    expect(api.saveSplit).toHaveBeenCalledWith('c1', 0, 9, ['C', 'A', 'B', 'Z'])
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('บันทึกการแบ่งตอนแล้ว'))
    expect(onClose).toHaveBeenCalled()
  })

  test('▲▼ move a row, the first up and the last down are disabled', async () => {
    open()
    await screen.findByText('✂ แบ่งตอน — 18-30')
    const rows = () => screen.getAllByRole('row').slice(1)
    expect(within(rows()[0]!).getByRole('button', { name: 'ขึ้น' })).toBeDisabled()
    expect(within(rows()[3]!).getByRole('button', { name: 'ลง' })).toBeDisabled()
    await userEvent.click(within(rows()[1]!).getByRole('button', { name: 'ขึ้น' }))
    expect(names()).toEqual(['คนC', 'คนB', 'คนA', 'คนZ'])
  })

  test('dragging ⠿ onto another row reorders', async () => {
    open()
    await screen.findByText('✂ แบ่งตอน — 18-30')
    const rows = screen.getAllByRole('row').slice(1)
    const dt = { setData: vi.fn(), getData: vi.fn(), effectAllowed: '' }
    const { fireEvent } = await import('@testing-library/react')
    fireEvent.dragStart(rows[0]!, { dataTransfer: dt })
    fireEvent.dragOver(rows[2]!, { dataTransfer: dt })
    fireEvent.drop(rows[2]!, { dataTransfer: dt })
    expect(dt.setData).toHaveBeenCalledWith('text/plain', '0')
    expect(names()).toEqual(['คนC', 'คนA', 'คนB', 'คนZ'])
  })

  test('📋 คัดลอก writes the exact split text', async () => {
    const user = userEvent.setup()
    const write = vi.spyOn(navigator.clipboard, 'writeText')
    open()
    await screen.findByText('✂ แบ่งตอน — 18-30')
    await user.clear(screen.getByLabelText('ตอนแรก'))
    await user.type(screen.getByLabelText('ตอนแรก'), '0')
    await user.type(screen.getByLabelText('ถึงตอน'), '9')
    await user.click(screen.getByRole('button', { name: '📋 คัดลอก' }))
    expect(write).toHaveBeenCalledWith(
      ['18-30 (ตอน 0–9)', 'คนB: ตอนที่ 0, 4, 8 (3 ตอน)', 'คนC: ตอนที่ 1, 5, 9 (3 ตอน)', 'คนA: ตอนที่ 2, 6 (2 ตอน)', 'คนZ: ตอนที่ 3, 7 (2 ตอน)'].join('\n'),
    )
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('คัดลอกแล้ว — วางในแชทได้เลย'))
  })

  test('📋 with an incomplete range toasts and copies nothing', async () => {
    const user = userEvent.setup()
    const write = vi.spyOn(navigator.clipboard, 'writeText')
    open()
    await screen.findByText('✂ แบ่งตอน — 18-30')
    await user.click(screen.getByRole('button', { name: '📋 คัดลอก' }))
    expect(toastError).toHaveBeenCalledWith('ใส่ช่วงตอนให้ครบก่อน')
    expect(write).not.toHaveBeenCalled()
  })

  test('an invalid range toasts and does not save', async () => {
    open()
    await screen.findByText('✂ แบ่งตอน — 18-30')
    await userEvent.type(screen.getByLabelText('ถึงตอน'), '0')
    await userEvent.click(screen.getByRole('button', { name: 'บันทึก' }))
    expect(toastError).toHaveBeenCalledWith('ใส่ตอนแรกและถึงตอนให้ถูก (ถึงตอน ≥ ตอนแรก)')
    expect(api.saveSplit).not.toHaveBeenCalled()
  })

  test('a failed save keeps the dialog open without a success toast', async () => {
    api.saveSplit.mockResolvedValueOnce(false)
    const onClose = open()
    await screen.findByText('✂ แบ่งตอน — 18-30')
    await userEvent.type(screen.getByLabelText('ถึงตอน'), '5')
    await userEvent.click(screen.getByRole('button', { name: 'บันทึก' }))
    await waitFor(() => expect(api.saveSplit).toHaveBeenCalled())
    expect(toastSuccess).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByText('✂ แบ่งตอน — 18-30')).toBeInTheDocument()
  })

  test('a rejected clipboard toasts the browser message', async () => {
    const user = userEvent.setup()
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValueOnce(new Error('no'))
    open()
    await screen.findByText('✂ แบ่งตอน — 18-30')
    await user.type(screen.getByLabelText('ถึงตอน'), '5')
    await user.click(screen.getByRole('button', { name: '📋 คัดลอก' }))
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('คัดลอกไม่ได้ (เบราว์เซอร์ไม่อนุญาต)'))
    expect(toastSuccess).not.toHaveBeenCalled()
  })

  test('a missing team toasts and closes', async () => {
    teamState.teams = []
    const onClose = open()
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(toastError).toHaveBeenCalledWith('โหลดข้อมูลทีมไม่สำเร็จ')
  })

  test('a team with nobody toasts and does not open', async () => {
    teamState.teams = [team({ splitRotate: [], splitLast: null, members: [] })]
    const onClose = open()
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(toastError).toHaveBeenCalledWith('ทีม1 ยังไม่มีสมาชิก — เพิ่มที่ ⚙️ จัดการทีม')
    expect(screen.queryByText(/แบ่งตอน —/)).not.toBeInTheDocument()
  })

  test('the pointer is read fresh when the dialog opens', async () => {
    // Primed data counts as fresh forever, so only an explicit staleTime: 0 in the dialog refetches it.
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
    qc.setQueryData(['teams'], [team({ splitNext: 1 })])
    teamState.teams = [team({ splitNext: 2 })]
    open(card({ id: 'c1', code: '18-30' }), vi.fn(), qc)
    await screen.findByText('✂ แบ่งตอน — 18-30')
    expect(names()).toEqual(['คนC', 'คนA', 'คนB', 'คนZ'])
  })

  test('an existing split loads its saved order as is, keeps a departed person, and saves it again', async () => {
    const c = card({ id: 'c2', code: '18-31', split: { from: 1, to: 6, order: ['B', 'X', 'A'], at: '', by: '' } })
    open(c)
    await screen.findByText('✂ แบ่งตอน — 18-31')
    expect(names()).toEqual(['คนB', 'อดีตสมาชิก (ออกจากทีม)', 'คนA'])
    expect(screen.getByLabelText('ตอนแรก')).toHaveValue(1)
    expect(screen.getByLabelText('ถึงตอน')).toHaveValue(6)
    await userEvent.click(screen.getByRole('button', { name: 'บันทึก' }))
    expect(api.saveSplit).toHaveBeenCalledWith('c2', 1, 6, ['B', 'X', 'A'])
  })

  test('a member who joined after the split gets no row', async () => {
    const c = card({ id: 'c3', code: '18-32', split: { from: 1, to: 2, order: ['A', 'B'], at: '', by: '' } })
    open(c)
    await screen.findByText('✂ แบ่งตอน — 18-32')
    expect(names()).toEqual(['คนA', 'คนB'])
  })
})
