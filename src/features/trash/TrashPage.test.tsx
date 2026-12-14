import { beforeEach, describe, expect, test, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Me } from '@/features/auth/useMe'
import { card, meOf } from '@/features/newstory/fixtures'
import type { NewStory } from '@/features/newstory/types'
import type { CoinUse, Expense } from '@/features/money/types'
import type { DeletedSchedule } from '@/features/newstory/api'
import { TrashPage } from './TrashPage'

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))

const meState: { data: Me | undefined } = { data: undefined }
vi.mock('@/features/auth/useMe', () => ({ useMe: () => meState }))

const state: { stories: unknown[]; news: NewStory[]; sched: DeletedSchedule[]; exps: Expense[]; coins: CoinUse[] } = {
  stories: [], news: [], sched: [], exps: [], coins: [],
}
const api = vi.hoisted(() => ({
  restoreNewStory: vi.fn((..._a: unknown[]) => Promise.resolve(true)),
  restoreSchedule: vi.fn((..._a: unknown[]) => Promise.resolve(true)),
  restoreExpense: vi.fn((..._a: unknown[]) => Promise.resolve(true)),
  restoreCoinUse: vi.fn((..._a: unknown[]) => Promise.resolve(true)),
}))
vi.mock('@/features/work/api', () => ({ useDeletedStories: () => ({ data: state.stories }), restoreStory: vi.fn() }))
vi.mock('@/features/newstory/api', () => ({
  restoreNewStory: api.restoreNewStory,
  restoreSchedule: api.restoreSchedule,
  useDeletedNewStories: () => ({ data: state.news }),
  useDeletedSchedule: () => ({ data: state.sched }),
}))
vi.mock('@/features/money/api', () => ({
  restoreExpense: api.restoreExpense,
  restoreCoinUse: api.restoreCoinUse,
  useDeletedExpenses: () => ({ data: state.exps }),
  useDeletedCoinUse: () => ({ data: state.coins }),
}))

const DEL = '2026-12-10T05:00:00.000Z'
const expense = (o: Partial<Expense> & { id: string }): Expense => ({
  platform: 'Ridi', amount: 250, date: null, note: '', coins: null, reimbursed: false, createdBy: 'someone', deletedAt: DEL, ...o,
})
const use = (o: Partial<CoinUse> & { id: string }): CoinUse => ({
  teamId: 't1', platform: 'Ridi', coins: 500, eps: [], storyId: null, backlogEpId: null, date: '2026-12-01', note: '',
  createdBy: null, byName: null, createdAt: DEL, deletedAt: DEL, ...o,
})

beforeEach(() => {
  vi.clearAllMocks()
  state.stories = []
  state.news = []
  state.sched = []
  state.exps = []
  state.coins = []
  meState.data = meOf({ userId: 'u', role: 'lead' })
})

describe('TrashPage', () => {
  test('a lead of team 1 restores a deleted team-1 new story', async () => {
    state.news = [card({ id: 'n1', code: '7-18-300', deletedAt: DEL })]
    render(<TrashPage />)
    expect(screen.getByRole('heading', { name: '🗑 ถังขยะ (30 วัน)' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'เรื่องเปิดใหม่' })).toBeInTheDocument()
    expect(screen.getByText(/7-18-300/)).toBeInTheDocument()
    expect(screen.getByText(/ลบเมื่อ 10 ธ\.ค\./)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '↩ กู้คืน' }))
    expect(api.restoreNewStory).toHaveBeenCalledWith('n1')
    expect(toast.success).toHaveBeenCalledWith('กู้คืนแล้ว')
  })

  test('a deleted team-2 new story has no restore button for the team-1 lead', () => {
    state.news = [card({ id: 'n2', code: '7-18-301', teamId: 't2', deletedAt: DEL })]
    render(<TrashPage />)
    expect(screen.getByText(/7-18-301/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '↩ กู้คืน' })).not.toBeInTheDocument()
  })

  test('a schedule entry follows canWriteSchedule', async () => {
    state.sched = [
      { id: 's1', teamId: 't1', code: '18-60', openDate: null, firstDate: null, personId: null, link: '', note: '', status: 'planned', sentToNew: false, chainId: 'c', deletedAt: DEL },
      { id: 's2', teamId: 't2', code: '18-61', openDate: null, firstDate: null, personId: null, link: '', note: '', status: 'planned', sentToNew: false, chainId: 'c', deletedAt: DEL },
    ]
    render(<TrashPage />)
    expect(screen.getByRole('heading', { name: 'กำหนดการ' })).toBeInTheDocument()
    const buttons = screen.getAllByRole('button', { name: '↩ กู้คืน' })
    expect(buttons).toHaveLength(1)
    await userEvent.click(buttons[0]!)
    expect(api.restoreSchedule).toHaveBeenCalledWith('s1')
  })

  test('an expense made by someone else: no button for the lead, button for an admin', async () => {
    state.exps = [expense({ id: 'x1' })]
    const { unmount } = render(<TrashPage />)
    expect(screen.getByRole('heading', { name: 'ค่าใช้จ่าย' })).toBeInTheDocument()
    expect(screen.getByText(/Ridi · ฿250/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '↩ กู้คืน' })).not.toBeInTheDocument()
    unmount()
    meState.data = meOf({ userId: 'admin', isAdmin: true, teams: [] })
    render(<TrashPage />)
    await userEvent.click(screen.getByRole('button', { name: '↩ กู้คืน' }))
    expect(api.restoreExpense).toHaveBeenCalledWith('x1')
  })

  test('my own deleted expense is restorable by me', () => {
    state.exps = [expense({ id: 'x2', createdBy: 'u' })]
    render(<TrashPage />)
    expect(screen.getByRole('button', { name: '↩ กู้คืน' })).toBeInTheDocument()
  })

  test('a coin-usage row of team 1 is restorable by the lead, one of team 2 is not', async () => {
    state.coins = [use({ id: 'u1' }), use({ id: 'u2', teamId: 't2', platform: 'Lezhin' })]
    render(<TrashPage />)
    const section = screen.getByRole('region', { name: 'ใช้เหรียญ' })
    expect(within(section).getAllByRole('button', { name: '↩ กู้คืน' })).toHaveLength(1)
    await userEvent.click(within(section).getByRole('button', { name: '↩ กู้คืน' }))
    expect(api.restoreCoinUse).toHaveBeenCalledWith('u1')
  })

  test('a backup who is also a lead sees no restore button in any section', () => {
    meState.data = meOf({ userId: 'u', role: 'lead', isBackup: true })
    state.stories = [{ id: 'st1', teamId: 't1', code: '9-1', name: 'ชื่อ' }]
    state.news = [card({ id: 'n1', code: '7-18-300', deletedAt: DEL })]
    state.sched = [{ id: 's1', teamId: 't1', code: '18-60', openDate: null, firstDate: null, personId: null, link: '', note: '', status: 'planned', sentToNew: false, chainId: 'c', deletedAt: DEL }]
    state.exps = [expense({ id: 'x1', createdBy: 'u' })]
    state.coins = [use({ id: 'u1' })]
    render(<TrashPage />)
    expect(screen.getByRole('heading', { name: 'ใช้เหรียญ' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '↩ กู้คืน' })).not.toBeInTheDocument()
  })

  test('empty sections are hidden and all-empty shows the empty text', () => {
    render(<TrashPage />)
    expect(screen.getByText('ไม่มีของที่ลบใน 30 วันนี้')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'ค่าใช้จ่าย' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'เรื่องประจำ' })).not.toBeInTheDocument()
  })

  test('deleted stories appear through the existing trash list', () => {
    state.stories = [{ id: 'st1', teamId: 't1', code: '9-1', name: 'ชื่อ' }]
    render(<TrashPage />)
    expect(screen.getByRole('heading', { name: 'เรื่องประจำ' })).toBeInTheDocument()
    expect(screen.queryByText('ไม่มีของที่ลบใน 30 วันนี้')).not.toBeInTheDocument()
  })
})
