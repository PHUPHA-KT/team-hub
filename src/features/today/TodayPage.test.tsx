import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import type { Me } from '@/features/auth/useMe'
import type { Story, StatusMap } from '@/features/work/types'
import { UndoProvider } from '@/features/work/undo'
import { ConfirmProvider } from '@/features/work/components/ConfirmDialog'
import { PromptProvider } from '@/features/work/components/PromptDialog'
import { TodayPage } from './TodayPage'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const meState: { data: Me | undefined } = { data: undefined }
vi.mock('@/features/auth/useMe', () => ({ useMe: () => meState }))

vi.mock('@/features/admin/teams/api', () => ({
  useTeams: () => ({
    data: [
      {
        id: 't1', name: 'ทีม1', sort: 1, splitRotate: [], splitLast: null,
        members: [
          { personId: 'p1', name: 'สมชาย', role: 'lead' },
          { personId: 'p2', name: 'สมศรี', role: 'member' },
        ],
      },
    ],
  }),
}))

const storyState: { stories: Story[]; statuses: StatusMap } = { stories: [], statuses: {} }
const finishBacklog = vi.fn(() => Promise.resolve(true))
vi.mock('@/features/work/api', () => ({
  useStories: () => ({ data: storyState.stories }),
  useStatuses: () => ({ data: storyState.statuses }),
  setStatus: vi.fn(() => Promise.resolve(true)),
  setStoryLinks: vi.fn(),
  dropStory: vi.fn(),
  deleteStory: vi.fn(),
  pauseStory: vi.fn(),
  createStory: vi.fn(),
  updateStory: vi.fn(),
  reassignStory: vi.fn(),
  addBacklog: vi.fn(),
  finishBacklog: (...a: unknown[]) => finishBacklog(...(a as [])),
  unfinishBacklog: vi.fn(),
  removeBacklog: vi.fn(),
  clearBacklog: vi.fn(),
  setLastEp: vi.fn(),
  missedToBacklog: vi.fn(),
  seasonCheck: vi.fn(),
}))

const nsState: { cards: { id: string; teamId: string; code: string; days: string[]; monthDates: number[]; ticks: Record<string, string>; deletedAt: string | null; promotedStoryId: string | null; doneAt: string | null }[] } = { cards: [] }
const setTick = vi.fn((..._a: unknown[]) => Promise.resolve(true))
vi.mock('@/features/newstory/api', () => ({
  useNewStories: () => ({ data: nsState.cards }),
  setTick: (...a: unknown[]) => setTick(...a),
}))
const nc = (id: string, code: string, o: Partial<(typeof nsState.cards)[number]> = {}) =>
  ({ id, teamId: 't1', code, days: [], monthDates: [], ticks: {}, deletedAt: null, promotedStoryId: null, doneAt: null, ...o })

const base: Story = {
  id: '', teamId: 't1', personId: 'p1', code: '', name: '', origName: '', days: ['จันทร์'], monthDates: [], monthDatesSince: null,
  link: '', gdrive: '', lastEp: null, coinsPerEp: null, dropped: null, pauseUntil: null, note: '', lcCheckedAt: null, lcCheckedBy: null,
  lcFound: false, seasonCheckedAt: null, seasonCheckedBy: null, backlog: [],
}
const mine: Story = { ...base, id: 'm1', code: '7-1', name: 'เรื่องของฉัน' }
const mineTue: Story = { ...base, id: 'm2', code: '7-2', name: 'เรื่องวันอังคาร', days: ['อังคาร'] }
const others: Story = { ...base, id: 'o1', code: '7-3', name: 'เรื่องของสมศรี', personId: 'p2' }
const byDate: Story = { ...base, id: 'd1', code: '7-4', name: 'เรื่องตามวันที่', days: ['ตามวันที่'], monthDates: [14] }
const foreign: Story = {
  ...base, id: 'f1', code: '7-5', name: 'เรื่องที่สมศรีทำ', personId: 'p2', days: ['ศุกร์'],
  backlog: [{ id: 'b1', ep: '8', epKey: 'n:8', ownerPersonId: 'p1' }],
}

const baseMe: Me = { userId: 'u1', email: 'a@test.local', isAdmin: false, isBackup: false, person: { id: 'p1', name: 'สมชาย' }, teams: [{ teamId: 't1', teamName: 'ทีม1', sort: 1, role: 'lead' }] }

function setup(me: Me) {
  meState.data = me
  const user = userEvent.setup()
  render(
    <MemoryRouter initialEntries={['/']}>
      <UndoProvider>
        <ConfirmProvider>
          <PromptProvider>
            <Routes>
              <Route path="/" element={<TodayPage />} />
              <Route path="/recurring" element={<p>หน้าประจำ</p>} />
            </Routes>
          </PromptProvider>
        </ConfirmProvider>
      </UndoProvider>
    </MemoryRouter>,
  )
  return user
}

beforeEach(() => {
  vi.clearAllMocks()
  // Mon 2026-12-14 21:00 Bangkok (UTC+7) = 14:00Z: work day Monday.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-14T14:00:00Z') })
  storyState.stories = [mine, mineTue, others, byDate, foreign]
  storyState.statuses = {}
  nsState.cards = []
})
afterEach(() => vi.useRealTimers())

describe('TodayPage', () => {
  test('lists my Monday story, not another person’s or my other days', () => {
    setup(baseMe)
    expect(screen.getByText(/^วันนี้ /)).toBeInTheDocument()
    expect(screen.getByTestId('row-m1-จันทร์')).toBeInTheDocument()
    expect(screen.queryByTestId('row-o1-จันทร์')).toBeNull()
    expect(screen.queryByTestId('row-m2-อังคาร')).toBeNull()
  })

  test('lists my by-date story whose occurrence is today', () => {
    setup(baseMe)
    expect(screen.getByTestId('row-d1-ตามวันที่')).toBeInTheDocument()
  })

  test('my episode on someone else’s story is under ตอนค้างของฉัน and can be finished', async () => {
    const user = setup(baseMe)
    const section = screen.getByTestId('my-backlog')
    expect(within(section).getByText(/เรื่องที่สมศรีทำ/)).toBeInTheDocument()
    await user.click(within(section).getByRole('button', { name: 'ทำตอน 8 เสร็จแล้ว' }))
    expect(finishBacklog).toHaveBeenCalledWith('b1')
  })

  test('backup does not get the finish ✕', () => {
    setup({ ...baseMe, isBackup: true })
    const section = screen.getByTestId('my-backlog')
    expect(within(section).queryByRole('button', { name: 'ทำตอน 8 เสร็จแล้ว' })).not.toBeInTheDocument()
  })

  test('shows the empty states', () => {
    storyState.stories = [others]
    setup(baseMe)
    expect(screen.getByText('วันนี้ไม่มีงานของคุณ 🎉')).toBeInTheDocument()
    const section = screen.getByTestId('new-stories')
    expect(within(section).getByText('เรื่องใหม่ที่ยังไม่ติ๊ก')).toBeInTheDocument()
    expect(within(section).getByText('ติ๊กครบแล้ว 🎉')).toBeInTheDocument()
  })

  test('lists the new cards I have not ticked and ticking calls setTick', async () => {
    nsState.cards = [nc('n1', '18-30'), nc('n2', '18-31', { ticks: { p1: 'x' } }), nc('n3', '18-32', { deletedAt: 'x' }), nc('n4', '18-33', { teamId: 'tX' })]
    const user = setup(baseMe)
    const section = screen.getByTestId('new-stories')
    expect(within(section).getByText('18-30')).toBeInTheDocument()
    expect(within(section).queryByText('18-31')).toBeNull()
    expect(within(section).queryByText('18-32')).toBeNull()
    expect(within(section).queryByText('18-33')).toBeNull()
    await user.click(within(section).getByRole('checkbox', { name: /18-30/ }))
    expect(setTick).toHaveBeenCalledWith('n1', 'p1', true)
  })

  test('a double click ticks once while the first call is in flight', async () => {
    nsState.cards = [nc('n1', '18-30')]
    let release: (v: boolean) => void = () => {}
    setTick.mockImplementationOnce(() => new Promise<boolean>((r) => { release = r }))
    const user = setup(baseMe)
    const box = within(screen.getByTestId('new-stories')).getByRole('checkbox', { name: /18-30/ })
    await user.click(box)
    await user.click(box)
    expect(setTick).toHaveBeenCalledTimes(1)
    expect(box).toBeDisabled()
    release(true)
  })

  test('backup sees the cards but cannot tick', () => {
    nsState.cards = [nc('n1', '18-30')]
    setup({ ...baseMe, isBackup: true })
    expect(within(screen.getByTestId('new-stories')).getByRole('checkbox', { name: /18-30/ })).toBeDisabled()
  })

  test('an admin without a person is redirected to /recurring', () => {
    setup({ ...baseMe, isAdmin: true, person: null, teams: [] })
    expect(screen.getByText('หน้าประจำ')).toBeInTheDocument()
  })
})
