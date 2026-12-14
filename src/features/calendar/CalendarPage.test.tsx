import { beforeEach, describe, expect, test, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Me } from '@/features/auth/useMe'
import type { Story, StatusMap } from '@/features/work/types'
import { UndoProvider } from '@/features/work/undo'
import { ConfirmProvider } from '@/features/work/components/ConfirmDialog'
import { CalendarPage } from './CalendarPage'

const toastError = vi.fn()
const toastSuccess = vi.fn()
vi.mock('sonner', () => ({ toast: { success: (m: string) => toastSuccess(m), error: (m: string) => toastError(m) } }))

const meState: { data: Me | undefined } = { data: undefined }
vi.mock('@/features/auth/useMe', () => ({ useMe: () => meState }))

const prefsState = { prefs: { theme: 'dark', viewTeamId: null as string | null, autoToday: false }, isLoaded: true, setPrefs: vi.fn(() => Promise.resolve()) }
vi.mock('@/features/shell/usePrefs', () => ({ usePrefs: () => prefsState }))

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
const reassignStory = vi.fn((..._a: unknown[]) => Promise.resolve(true))
const setStatus = vi.fn((..._a: unknown[]) => Promise.resolve(true))
vi.mock('@/features/work/api', () => ({
  useStories: () => ({ data: storyState.stories }),
  useStatuses: () => ({ data: storyState.statuses }),
  reassignStory: (...a: unknown[]) => reassignStory(...a),
  setStatus: (...a: unknown[]) => setStatus(...a),
  createStory: vi.fn(),
  updateStory: vi.fn(),
}))

const base: Story = {
  id: '', teamId: 't1', personId: 'p1', code: '', name: '', origName: '', days: ['จันทร์'], monthDates: [], monthDatesSince: null,
  link: '', gdrive: '', lastEp: null, coinsPerEp: null, dropped: null, pauseUntil: null, lcCheckedAt: null, lcCheckedBy: null,
  lcFound: false, seasonCheckedAt: null, seasonCheckedBy: null, backlog: [],
}
const s1: Story = { ...base, id: 's1', code: '7-1', name: 'เรื่องแรก' }
const s2: Story = { ...base, id: 's2', code: '7-2', name: 'สองวัน', days: ['อังคาร', 'ศุกร์'] }

const trayState: { tray: { id: string; code: string; teamId: string; teamName: string | null; days: string[]; monthDates: number[] }[]; cards: unknown[] } = { tray: [], cards: [] }
const nsApi = vi.hoisted(() => ({
  promoteNewStory: vi.fn((..._a: unknown[]) => Promise.resolve('s9' as string | null)),
  codeConflicts: vi.fn((..._a: unknown[]) => Promise.resolve([] as unknown[])),
}))
vi.mock('@/features/newstory/api', () => ({
  ...nsApi,
  useNewStoryTray: () => ({ data: trayState.tray }),
  useNewStories: () => ({ data: trayState.cards }),
  useSchedule: () => ({ data: [] }),
}))

const baseMe: Me = { userId: 'u1', email: 'a@test.local', isAdmin: false, isBackup: false, person: { id: 'p1', name: 'สมชาย' }, teams: [] }
const lead: Me = { ...baseMe, teams: [{ teamId: 't1', teamName: 'ทีม1', sort: 1, role: 'lead' }] }
const member: Me = { ...baseMe, teams: [{ teamId: 't1', teamName: 'ทีม1', sort: 1, role: 'member' }] }

function setup(me: Me) {
  meState.data = me
  const user = userEvent.setup()
  const utils = render(
    <UndoProvider>
      <ConfirmProvider>
        <CalendarPage />
      </ConfirmProvider>
    </UndoProvider>,
  )
  return { user, ...utils }
}

beforeEach(() => {
  vi.clearAllMocks()
  storyState.stories = [s1, s2]
  storyState.statuses = {}
  trayState.tray = []
  trayState.cards = []
})

describe('CalendarPage', () => {
  test('renders a card per member with the header counts and a chip per day', () => {
    setup(lead)
    expect(screen.getByText('สมชาย (2 เรื่อง · 3 ตอน/สัปดาห์)')).toBeTruthy()
    expect(screen.getByTestId('chip-s1-จันทร์').textContent).toContain('7-1-เรื่องแรก')
    expect(screen.getByTestId('chip-s2-อังคาร').textContent).toContain('×2/สัปดาห์')
    expect(screen.getByTestId('chip-s2-ศุกร์')).toBeTruthy()
  })

  test('a member sees no draggable chips', () => {
    const { container } = setup(member)
    expect(screen.getByTestId('chip-s1-จันทร์')).toBeTruthy()
    expect(container.querySelectorAll('[data-draggable="true"]')).toHaveLength(0)
  })

  test('a member clicking a chip then a cell moves nothing', async () => {
    const { user } = setup(member)
    await user.click(screen.getByTestId('chip-s1-จันทร์'))
    await user.click(screen.getByTestId('cell-p2-พุธ'))
    expect(reassignStory).not.toHaveBeenCalled()
  })

  test('click-select then click a cell calls reassignStory', async () => {
    const { user } = setup(lead)
    await user.click(screen.getByTestId('chip-s1-จันทร์'))
    await user.click(screen.getByTestId('cell-p2-พุธ'))
    await waitFor(() =>
      expect(reassignStory).toHaveBeenCalledWith('s1', { personId: 'p2', teamId: 't1', days: ['พุธ'], keepOldOwnerEps: false }),
    )
  })

  test('a weekly status follows the moved day', async () => {
    storyState.statuses = { s2: { อังคาร: 'done' } }
    const { user } = setup(lead)
    await user.click(screen.getByTestId('chip-s2-อังคาร'))
    await user.click(screen.getByTestId('cell-p1-พุธ'))
    await waitFor(() => expect(setStatus).toHaveBeenCalledTimes(2))
    expect(setStatus).toHaveBeenNthCalledWith(1, 's2', 'พุธ', 'done')
    expect(setStatus).toHaveBeenNthCalledWith(2, 's2', 'อังคาร', 'pending')
  })

  test('a failed status carry does not clear the original status', async () => {
    storyState.statuses = { s2: { อังคาร: 'done' } }
    setStatus.mockResolvedValueOnce(false)
    const { user } = setup(lead)
    await user.click(screen.getByTestId('chip-s2-อังคาร'))
    await user.click(screen.getByTestId('cell-p1-พุธ'))
    await waitFor(() => expect(setStatus).toHaveBeenCalledTimes(1))
    expect(setStatus).not.toHaveBeenCalledWith('s2', 'อังคาร', 'pending')
  })

  test('with a selection, clicking another chip moves into its cell', async () => {
    storyState.stories = [s1, { ...s2, id: 's3', code: '7-3', name: 'ของสมศรี', personId: 'p2', days: ['พุธ'] }]
    const { user } = setup(lead)
    await user.click(screen.getByTestId('chip-s1-จันทร์'))
    await user.click(screen.getByTestId('chip-s3-พุธ'))
    await waitFor(() =>
      expect(reassignStory).toHaveBeenCalledWith('s1', { personId: 'p2', teamId: 't1', days: ['พุธ'], keepOldOwnerEps: false }),
    )
  })

  test('tray chips carry the ❔ prefix', () => {
    storyState.stories = [{ ...s1, personId: null }]
    setup(lead)
    expect(screen.getAllByText(/^❔ 7-1-เรื่องแรก/).length).toBeGreaterThan(0)
  })

  describe('new-story tray', () => {
    const chip = { id: 'n1', code: '18-30', teamId: 't1', teamName: 'ทีม1', days: ['พุธ'], monthDates: [] as number[] }
    const full = { id: 'n1', teamId: 't1', code: '18-30', link: '', gdrive: '', days: ['พุธ'], monthDates: [], chainId: 'ch-n1', ticks: {}, fromScheduleId: null, promotedStoryId: null }
    beforeEach(() => {
      trayState.tray = [chip]
      trayState.cards = [full]
    })

    test('a lead selects a tray chip and clicks a cell: the promote dialog opens for that person and day', async () => {
      const { user } = setup(lead)
      await user.click(screen.getByTestId('newchip-n1'))
      await user.click(screen.getByTestId('cell-p1-พุธ'))
      expect(screen.getByText('ย้ายเข้างานประจำ — สมชาย · วันพุธ')).toBeInTheDocument()
      expect(screen.getByLabelText('คนทำ')).toHaveValue('p1')
      expect(screen.getByLabelText('พุธ')).toBeChecked()
      expect(screen.getByLabelText('จันทร์')).not.toBeChecked()
      await user.type(screen.getByLabelText('ชื่อแปล (ไทย)'), 'ชื่อไทย')
      await user.click(screen.getByRole('button', { name: 'บันทึก' }))
      await waitFor(() =>
        expect(nsApi.promoteNewStory).toHaveBeenCalledWith('n1', expect.objectContaining({ personId: 'p1', teamId: 't1', days: ['พุธ'], code: '18-30' })),
      )
      expect(reassignStory).not.toHaveBeenCalled()
    })

    test('dropping on จบแล้ว explains and opens nothing', async () => {
      const { user } = setup(lead)
      await user.click(screen.getByTestId('newchip-n1'))
      await user.click(screen.getByTestId('cell-p1-จบแล้ว'))
      expect(toastError).toHaveBeenCalledWith('วางในช่อง "จบแล้ว" ไม่ได้ — เลือกวันที่ลง')
      expect(screen.queryByText(/^ย้ายเข้างานประจำ —/)).not.toBeInTheDocument()
    })

    test('a member does not see the tray chips', () => {
      setup(member)
      expect(screen.queryByTestId('newchip-n1')).not.toBeInTheDocument()
    })

    test('backup does not see the tray chips', () => {
      setup({ ...lead, isBackup: true })
      expect(screen.queryByTestId('newchip-n1')).not.toBeInTheDocument()
    })
  })
})
