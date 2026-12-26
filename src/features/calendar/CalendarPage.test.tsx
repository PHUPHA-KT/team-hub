import { beforeEach, describe, expect, test, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Me } from '@/features/auth/useMe'
import type { Story, StatusMap } from '@/features/work/types'
import { UndoProvider } from '@/features/work/undo'
import { ConfirmProvider } from '@/features/work/components/ConfirmDialog'
import { CalendarPage } from './CalendarPage'

const toastError = vi.fn()
const toastSuccess = vi.fn()
const toastLoading = vi.fn()
vi.mock('sonner', () => ({ toast: { success: (m: string) => toastSuccess(m), error: (m: string) => toastError(m), loading: (m: string) => toastLoading(m) } }))

const saveNodeAsPng = vi.fn((..._a: unknown[]) => Promise.resolve())
vi.mock('./exportImage', () => ({ saveNodeAsPng: (...a: unknown[]) => saveNodeAsPng(...a) }))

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
  link: '', gdrive: '', lastEp: null, coinsPerEp: null, dropped: null, pauseUntil: null, note: '', lcCheckedAt: null, lcCheckedBy: null,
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
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-14T14:00:00Z')) // Monday 21:00 in Bangkok: the Monday work day has begun
  localStorage.clear()
  vi.clearAllMocks()
  storyState.stories = [s1, s2]
  storyState.statuses = {}
  trayState.tray = []
  trayState.cards = []
})

describe('CalendarPage', () => {
  test('renders a row per member with the counts and a chip per day', () => {
    setup(lead)
    expect(screen.getByText('สมชาย')).toBeTruthy()
    expect(screen.getByText('2 เรื่อง · 3 ตอน/สัปดาห์')).toBeTruthy()
    expect(screen.getByTestId('chip-s1-จันทร์').textContent).toContain('7-1-เรื่องแรก')
    expect(screen.getByTestId('chip-s2-อังคาร').textContent).toContain('×2/สัปดาห์')
    expect(screen.getByTestId('chip-s2-ศุกร์')).toBeTruthy()
  })

  describe('notes', () => {
    const noted: Story = { ...s1, note: 'รอไฟล์จากต้นทาง' }

    test('resting on a noted chip shows its note, leaving hides it', async () => {
      storyState.stories = [noted, s2]
      const { user } = setup(member)
      const chip = screen.getByTestId('chip-s1-จันทร์')
      expect(chip.className).toContain('border-amber-500')
      expect(screen.getByTestId('chip-s2-อังคาร').className).not.toContain('border-amber-500')
      expect(screen.queryByText('รอไฟล์จากต้นทาง')).not.toBeInTheDocument()
      await user.hover(chip)
      expect(await screen.findByText('รอไฟล์จากต้นทาง')).toBeInTheDocument()
      await user.unhover(chip)
      await waitFor(() => expect(screen.queryByText('รอไฟล์จากต้นทาง')).not.toBeInTheDocument())
    })

    test('pressing the chip (a drag starts) hides the note', async () => {
      storyState.stories = [noted]
      const { user } = setup(lead)
      const chip = screen.getByTestId('chip-s1-จันทร์')
      await user.hover(chip)
      await screen.findByText('รอไฟล์จากต้นทาง')
      fireEvent.pointerDown(chip)
      await waitFor(() => expect(screen.queryByText('รอไฟล์จากต้นทาง')).not.toBeInTheDocument())
    })

    test('a tap shows the note on touch screens, also in ของฉัน', async () => {
      localStorage.setItem('teamhub.calendar.mode', 'mine')
      storyState.stories = [noted]
      setup(member)
      const click = new MouseEvent('click', { bubbles: true })
      Object.defineProperty(click, 'pointerType', { value: 'touch' })
      act(() => void screen.getByTestId('mine-row-s1-จันทร์').dispatchEvent(click))
      expect(await screen.findByText('รอไฟล์จากต้นทาง')).toBeInTheDocument()
    })
  })

  describe('modes', () => {
    test('the toggle renders and defaults to the team grid', () => {
      setup(lead)
      expect(screen.getByRole('button', { name: 'ทั้งทีม' })).toHaveAttribute('aria-pressed', 'true')
      expect(screen.getByRole('button', { name: 'ของฉัน' })).toBeTruthy()
    })

    test('the toggle is hidden when me has no person', () => {
      setup({ ...lead, person: null })
      expect(screen.queryByRole('button', { name: 'ของฉัน' })).not.toBeInTheDocument()
      expect(screen.getByTestId('team-grid')).toBeTruthy()
    })

    test('switching to ของฉัน hides other people and persists the choice', async () => {
      storyState.stories = [s1, { ...s2, id: 's3', code: '7-3', name: 'ของสมศรี', personId: 'p2', days: ['พุธ'] }]
      const { user } = setup(lead)
      expect(screen.getByTestId('chip-s3-พุธ')).toBeTruthy()
      await user.click(screen.getByRole('button', { name: 'ของฉัน' }))
      expect(localStorage.getItem('teamhub.calendar.mode')).toBe('mine')
      expect(screen.queryByTestId('team-grid')).not.toBeInTheDocument()
      expect(screen.getByText('7-1 เรื่องแรก')).toBeTruthy()
      expect(screen.queryByText(/ของสมศรี/)).not.toBeInTheDocument()
    })

    test('a stored mine choice is restored', () => {
      localStorage.setItem('teamhub.calendar.mode', 'mine')
      setup(lead)
      expect(screen.queryByTestId('team-grid')).not.toBeInTheDocument()
    })

    test('a stored mine choice is ignored when me has no person', () => {
      localStorage.setItem('teamhub.calendar.mode', 'mine')
      setup({ ...lead, person: null })
      expect(screen.getByTestId('team-grid')).toBeTruthy()
    })
  })

  describe('team grid', () => {
    test("today's header is marked and cells keep their test ids", () => {
      setup(lead)
      expect(screen.getByTestId('head-จันทร์').textContent).toBe('จ (วันนี้)')
      expect(screen.getByTestId('head-อังคาร').textContent).toBe('อ')
      expect(screen.getByTestId('cell-p2-พุธ')).toHaveAttribute('data-cell-person', 'p2')
    })

    test('the รวม row counts chips per day and ตามวันที่ is hidden when unused', () => {
      setup(lead)
      expect(screen.getByText('รวม')).toBeTruthy()
      expect(screen.getByTestId('total-จันทร์').textContent).toBe('1')
      expect(screen.getByTestId('total-อังคาร').textContent).toBe('1')
      expect(screen.getByTestId('total-พุธ').textContent).toBe('0')
      expect(screen.queryByTestId('head-ตามวันที่')).not.toBeInTheDocument()
      expect(screen.queryByTestId('head-ไม่ระบุวัน')).not.toBeInTheDocument()
    })

    test('ตามวันที่ shows when a story uses it', () => {
      storyState.stories = [{ ...s1, days: ['ตามวันที่'], monthDates: [8] }]
      setup(lead)
      expect(screen.getByTestId('head-ตามวันที่')).toBeTruthy()
    })
  })

  describe('my planner', () => {
    beforeEach(() => localStorage.setItem('teamhub.calendar.mode', 'mine'))

    test('starts with today then tomorrow and shows done/total and ว่าง', () => {
      storyState.statuses = { s1: { จันทร์: 'done' } }
      const { container } = setup(lead)
      const cards = container.querySelectorAll('section[data-testid^="mine-"]')
      expect(cards).toHaveLength(7)
      expect(cards[0]!.textContent).toContain('วันนี้ · วันจันทร์')
      expect(cards[0]!.textContent).toContain('1/1 ทำแล้ว')
      expect(cards[1]!.textContent).toContain('พรุ่งนี้ · วันอังคาร')
      expect(cards[1]!.textContent).toContain('1 เรื่อง')
      expect(within(screen.getByTestId('mine-พุธ')).getByText('ว่าง')).toBeTruthy()
      expect(within(screen.getByTestId('mine-พุธ')).getByText('ไม่มีงาน')).toBeTruthy()
    })

    test('shows backlog and hides the tray', () => {
      storyState.stories = [{ ...s1, backlog: [{ id: 'b1', ep: '3', epKey: '3', ownerPersonId: null }] }]
      trayState.tray = [{ id: 'n1', code: '18-30', teamId: 't1', teamName: 'ทีม1', days: ['พุธ'], monthDates: [] }]
      setup(lead)
      expect(screen.getByText('ค้าง 1')).toBeTruthy()
      expect(screen.queryByTestId('newchip-n1')).not.toBeInTheDocument()
    })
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

    test('the grid has no จบแล้ว column to drop on', () => {
      setup(lead)
      expect(screen.queryByTestId('cell-p1-จบแล้ว')).not.toBeInTheDocument()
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

describe('export as image', () => {
  test('the menu offers both choices when a person is linked', async () => {
    const { user } = setup(lead)
    await user.click(screen.getByRole('button', { name: /บันทึกเป็นรูป/ }))
    expect(await screen.findByRole('menuitem', { name: 'ทั้งทีม' })).toBeTruthy()
    expect(screen.getByRole('menuitem', { name: 'เฉพาะของฉัน' })).toBeTruthy()
  })

  test('เฉพาะของฉัน is hidden without a linked person', async () => {
    const { user } = setup({ ...lead, person: null })
    await user.click(screen.getByRole('button', { name: /บันทึกเป็นรูป/ }))
    expect(await screen.findByRole('menuitem', { name: 'ทั้งทีม' })).toBeTruthy()
    expect(screen.queryByRole('menuitem', { name: 'เฉพาะของฉัน' })).not.toBeInTheDocument()
  })

  test('ทั้งทีม exports the team grid with the header text and filename', async () => {
    const { user } = setup(lead)
    await user.click(screen.getByRole('button', { name: /บันทึกเป็นรูป/ }))
    await user.click(await screen.findByRole('menuitem', { name: 'ทั้งทีม' }))
    await waitFor(() => expect(saveNodeAsPng).toHaveBeenCalledTimes(1))
    const [node, filename] = saveNodeAsPng.mock.calls[0] as [HTMLElement, string]
    expect(filename).toBe('ตารางงาน-ทีม-2026-12-14.png')
    expect(node.textContent).toContain('ตารางงาน · ทุกทีม · สัปดาห์ 14/12–20/12')
    expect(node.textContent).toContain('7-1-เรื่องแรก')
    expect(node.textContent).toContain('รวม')
    expect(node.querySelector('[data-chip-id]')).toBeNull()
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('บันทึกรูปแล้ว'))
    expect(toastLoading).toHaveBeenCalledWith('กำลังสร้างรูป…')
    await waitFor(() => expect(screen.queryByTestId('export-surface')).not.toBeInTheDocument())
  })

  test('เฉพาะของฉัน exports the planner even while the team grid is on screen', async () => {
    const { user } = setup(lead)
    await user.click(screen.getByRole('button', { name: /บันทึกเป็นรูป/ }))
    await user.click(await screen.findByRole('menuitem', { name: 'เฉพาะของฉัน' }))
    await waitFor(() => expect(saveNodeAsPng).toHaveBeenCalledTimes(1))
    const [node, filename] = saveNodeAsPng.mock.calls[0] as [HTMLElement, string]
    expect(filename).toBe('ตารางงาน-สมชาย-2026-12-14.png')
    expect(node.textContent).toContain('ตารางงาน · ทุกทีม · สัปดาห์ 14/12–20/12 · สมชาย')
    expect(node.textContent).toContain('วันนี้')
  })

  test('a failed export shows the error toast', async () => {
    saveNodeAsPng.mockRejectedValueOnce(new Error('boom'))
    const { user } = setup(lead)
    await user.click(screen.getByRole('button', { name: /บันทึกเป็นรูป/ }))
    await user.click(await screen.findByRole('menuitem', { name: 'ทั้งทีม' }))
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('สร้างรูปไม่สำเร็จ ลองใหม่อีกครั้ง'))
  })
})
