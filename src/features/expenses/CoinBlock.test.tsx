import { beforeEach, describe, expect, test, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Team } from '@/features/admin/teams/api'
import type { Me } from '@/features/auth/useMe'
import { meOf } from '@/features/newstory/fixtures'
import type { CoinPlatform, CoinUse, Expense } from '@/features/money/types'
import { ConfirmProvider } from '@/features/work/components/ConfirmDialog'
import type { Story } from '@/features/work/types'
import { CoinBlock } from './CoinBlock'

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))

const api = vi.hoisted(() => ({
  addCoinUse: vi.fn((..._a: unknown[]) => Promise.resolve(true)),
  deleteCoinUse: vi.fn((..._a: unknown[]) => Promise.resolve(true)),
  restoreCoinUse: vi.fn((..._a: unknown[]) => Promise.resolve(true)),
}))
const state: { me: Me; usage: CoinUse[]; expenses: Expense[]; totals: Record<string, number> } = {
  me: undefined as never, usage: [], expenses: [], totals: {},
}
vi.mock('@/features/auth/useMe', () => ({ useMe: () => ({ data: state.me }) }))
vi.mock('@/features/money/api', () => ({
  ...api,
  useCoinUsage: () => ({ data: state.usage }),
  useCoinTotals: () => ({ data: state.totals }),
  useExpenses: () => ({ data: state.expenses }),
  useCoinPlatforms: () => ({ data: PLATFORMS }),
}))
const team = (id: string, name: string): Team => ({ id, name, sort: 1, splitRotate: [], splitLast: null, splitNext: 0, members: [], helpers: [] })
vi.mock('@/features/admin/teams/api', () => ({ useTeams: () => ({ data: [team('t1', 'ทีม1'), team('t2', 'ทีม2')] }) }))
vi.mock('@/features/work/api', () => ({
  useStories: () => ({ data: [{ id: 's1', code: 'A-12' } as Story] }),
}))

const P = (key: string, label: string, unit: string): CoinPlatform => ({ key, label, host: '', perEp: 0, unit, packs: [], sort: 0 })
const PLATFORMS = [P('ridi', 'Ridi', '캐시'), P('lezhin', 'Lezhin', '코인'), P('toptoon', 'Toptoon', '코인')]

const ex = (platform: string, amount: number, coins: number): Expense => ({
  id: 'x', platform, amount, date: null, note: '', coins, reimbursed: false, createdBy: null, deletedAt: null,
})
const use = (o: Partial<CoinUse>): CoinUse => ({
  id: 'u', teamId: 't1', platform: 'ridi', coins: 0, eps: [], storyId: null, backlogEpId: null, date: '2026-12-05',
  note: '', createdBy: null, byName: null, createdAt: '2026-12-05T01:00:00Z', deletedAt: null, ...o,
})

beforeEach(() => {
  vi.clearAllMocks()
  state.me = meOf({ isAdmin: true, role: null })
  state.expenses = [ex('Ridi', 3500, 100000), ex('ridi', 175, 5000), ex('Toptoon', 10, 100)]
  state.totals = { ridi: 900, lezhin: 6, toptoon: 150 }
  state.usage = [
    use({ id: 'a', coins: 900, storyId: 's1', eps: ['12', '13'], note: 'ลืม', byName: 'สมชาย', createdAt: '2026-12-05T01:00:00Z' }),
    use({ id: 'b', teamId: 't2', coins: 6, platform: 'lezhin', createdAt: '2026-12-06T01:00:00Z' }),
    use({ id: 'c', teamId: 't2', coins: 10, createdAt: '2026-12-04T01:00:00Z', note: 'มือ' }),
  ]
})

const setup = () => render(<ConfirmProvider><CoinBlock month="2026-12" /></ConfirmProvider>)
const row = (name: string) => screen.getByText(name, { selector: 'td' }).closest('tr') as HTMLElement

describe('CoinBlock', () => {
  test('platform table row for Ridi', () => {
    setup()
    const r = within(row('Ridi'))
    expect(r.getByText('฿0.0350')).toBeInTheDocument()
    expect(r.getByText('105,000')).toBeInTheDocument()
    expect(r.getByText('900')).toBeInTheDocument()
    expect(r.getByText('104,100 캐시')).toBeInTheDocument()
  })

  test('negative remaining is red', () => {
    setup()
    const cell = within(row('Toptoon')).getByText('-50 코인')
    expect(cell).toHaveClass('text-destructive')
    expect(within(row('Ridi')).getByText('104,100 캐시')).not.toHaveClass('text-destructive')
  })

  test('platform without a top-up', () => {
    setup()
    expect(within(row('Lezhin')).getByText(/ยังไม่มีราคา/)).toBeInTheDocument()
  })

  test('team card cost and per-platform sub-line', () => {
    setup()
    const card = screen.getByText(/ทีม1 ใช้ไป/).closest('div') as HTMLElement
    expect(within(card).getByText('≈ ฿32')).toBeInTheDocument()
    expect(within(card).getByText('Ridi 900')).toBeInTheDocument()
  })

  test('log toggles and sorts by createdAt desc', async () => {
    setup()
    expect(screen.queryByText('ยังไม่มีรายการ')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '▼ รายการใช้ (3)' }))
    expect(screen.getByText('A-12 · 12, 13 · ลืม')).toBeInTheDocument()
    expect(screen.getByText('สมชาย')).toBeInTheDocument()
    const body = screen.getAllByRole('table')[1]!.querySelectorAll('tbody tr')
    expect(body).toHaveLength(3)
    expect(body[0]!.textContent).toContain('Lezhin')
    await userEvent.click(screen.getByRole('button', { name: '▲ ซ่อนรายการ' }))
    expect(screen.queryByText('A-12 · 12, 13 · ลืม')).not.toBeInTheDocument()
  })

  test('manual dialog: refund calls addCoinUse; empty coins toasts', async () => {
    setup()
    await userEvent.click(screen.getByRole('button', { name: '+ ใช้เหรียญ (ใส่เอง)' }))
    await userEvent.click(screen.getByRole('button', { name: 'บันทึก' }))
    expect(toast.error).toHaveBeenCalledWith('ใส่จำนวนเหรียญ')
    expect(api.addCoinUse).not.toHaveBeenCalled()
    await userEvent.type(screen.getByLabelText('จำนวนเหรียญ (ติดลบ = คืน)'), '-300')
    await userEvent.type(screen.getByLabelText('หมายเหตุ'), 'คืน')
    await userEvent.click(screen.getByRole('button', { name: 'บันทึก' }))
    expect(api.addCoinUse).toHaveBeenCalledWith({ teamId: 't1', platform: 'ridi', coins: -300, note: 'คืน' })
  })

  test('lead sees delete only on own team rows; confirm then soft-delete', async () => {
    state.me = meOf({ role: 'lead' }) // leads t1
    setup()
    await userEvent.click(screen.getByRole('button', { name: '▼ รายการใช้ (3)' }))
    expect(screen.getAllByTitle('ลบรายการนี้ (บันทึกผิด)')).toHaveLength(1)
    await userEvent.click(screen.getByTitle('ลบรายการนี้ (บันทึกผิด)'))
    await userEvent.click(await screen.findByRole('button', { name: 'ตกลง' }))
    expect(api.deleteCoinUse).toHaveBeenCalledWith('a')
    expect(toast.success).toHaveBeenCalledWith('ลบแล้ว — กู้คืนได้ในถังขยะ')
  })

  test('a backup who leads a team gets no delete and no manual-usage button', async () => {
    state.me = meOf({ role: 'lead', isBackup: true })
    setup()
    expect(screen.queryByRole('button', { name: '+ ใช้เหรียญ (ใส่เอง)' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /รายการใช้/ }))
    expect(screen.queryAllByTitle('ลบรายการนี้ (บันทึกผิด)')).toHaveLength(0)
  })

  test('auto rows from finished backlog episodes cannot be deleted here', async () => {
    state.usage = [...state.usage, use({ id: 'd', coins: 50, storyId: 's1', eps: ['14'], backlogEpId: 'ep14' })]
    setup()
    await userEvent.click(screen.getByRole('button', { name: '▼ รายการใช้ (4)' }))
    expect(screen.getAllByTitle('ลบรายการนี้ (บันทึกผิด)')).toHaveLength(3)
  })

  test('ไม่คิดเหรียญ waives an auto row after confirming, and can be undone', async () => {
    state.usage = [use({ id: 'd', coins: 300, storyId: 's1', eps: ['พิเศษ'], backlogEpId: 'ep14' }), use({ id: 'm', coins: 10 })]
    setup()
    await userEvent.click(screen.getByRole('button', { name: '▼ รายการใช้ (2)' }))
    await userEvent.click(screen.getByRole('button', { name: 'ไม่คิดเหรียญ' })) // the manual row has none
    expect(api.deleteCoinUse).not.toHaveBeenCalled()
    expect(screen.getByText('คืน 300 เหรียญของ A-12 · พิเศษ? ตอนนี้ยังอยู่ในคิวงานเหมือนเดิม')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'ตกลง' }))
    expect(api.deleteCoinUse).toHaveBeenCalledWith('d')
    const opts = toast.success.mock.calls[0]![1] as { action: { onClick: () => void } }
    opts.action.onClick()
    expect(api.restoreCoinUse).toHaveBeenCalledWith('d')
  })

  test('ไม่คิดเหรียญ is hidden on teams the lead does not run', async () => {
    state.me = meOf({ role: 'lead' }) // leads t1
    state.usage = [use({ id: 'd', teamId: 't2', coins: 300, eps: ['1'], backlogEpId: 'ep1' })]
    setup()
    await userEvent.click(screen.getByRole('button', { name: '▼ รายการใช้ (1)' }))
    expect(screen.queryByRole('button', { name: 'ไม่คิดเหรียญ' })).not.toBeInTheDocument()
  })

  test('admin sees delete on every row', async () => {
    setup()
    await userEvent.click(screen.getByRole('button', { name: '▼ รายการใช้ (3)' }))
    expect(screen.getAllByTitle('ลบรายการนี้ (บันทึกผิด)')).toHaveLength(3)
  })
})
