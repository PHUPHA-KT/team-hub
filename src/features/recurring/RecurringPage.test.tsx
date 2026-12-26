import { beforeEach, describe, expect, test, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Me } from '@/features/auth/useMe'
import type { Story, StatusMap } from '@/features/work/types'
import { UndoProvider } from '@/features/work/undo'
import { ConfirmProvider } from '@/features/work/components/ConfirmDialog'
import { PromptProvider } from '@/features/work/components/PromptDialog'
import { RecurringPage } from './RecurringPage'

const toastSuccess = vi.fn()
const toastError = vi.fn()
vi.mock('sonner', () => ({ toast: { success: (m: string) => toastSuccess(m), error: (m: string) => toastError(m) } }))

const meState: { data: Me | undefined } = { data: undefined }
vi.mock('@/features/auth/useMe', () => ({ useMe: () => meState }))

const prefsState = { prefs: { theme: 'dark', viewTeamId: null as string | null, autoToday: false }, isLoaded: true, setPrefs: vi.fn(() => Promise.resolve()) }
vi.mock('@/features/shell/usePrefs', () => ({ usePrefs: () => prefsState }))

vi.mock('@/features/admin/teams/api', () => ({
  useTeams: () => ({
    data: [
      {
        id: 't1', name: 'ทีม1', sort: 1, splitRotate: [], splitLast: null, helpers: [],
        members: [
          { personId: 'p1', name: 'สมชาย', role: 'lead' },
          { personId: 'p2', name: 'สมศรี', role: 'member' },
        ],
      },
    ],
  }),
}))

const mockWorkDay = vi.hoisted(() => vi.fn())
vi.mock('@/lib/work/time', async (orig) => ({ ...(await orig<typeof import('@/lib/work/time')>()), workDay: mockWorkDay }))

const storyState: { stories: Story[]; statuses: StatusMap } = { stories: [], statuses: {} }
const setStatus = vi.fn(() => Promise.resolve(true))
const setStoryLinks = vi.fn(() => Promise.resolve(true))
const dropStory = vi.fn(() => Promise.resolve(true))
const deleteStory = vi.fn(() => Promise.resolve(true))
const pauseStory = vi.fn(() => Promise.resolve(true))
vi.mock('@/features/work/api', () => ({
  useStories: () => ({ data: storyState.stories }),
  useStatuses: () => ({ data: storyState.statuses }),
  useDayLinks: () => ({ data: [] }),
  useArchive: () => ({ data: [] }),
  setStatus: (...a: unknown[]) => setStatus(...(a as [])),
  setStoryLinks: (...a: unknown[]) => setStoryLinks(...(a as [])),
  dropStory: (...a: unknown[]) => dropStory(...(a as [])),
  deleteStory: (...a: unknown[]) => deleteStory(...(a as [])),
  pauseStory: (...a: unknown[]) => pauseStory(...(a as [])),
  createStory: vi.fn(),
  updateStory: vi.fn(),
  reassignStory: vi.fn(),
  addBacklog: vi.fn(),
  finishBacklog: vi.fn(),
  unfinishBacklog: vi.fn(),
  removeBacklog: vi.fn(),
  clearBacklog: vi.fn(),
  setLastEp: vi.fn(),
  missedToBacklog: vi.fn(),
  seasonCheck: vi.fn(),
}))

const base: Story = {
  id: '', teamId: 't1', personId: 'p1', code: '', name: '', origName: '', days: ['จันทร์'], monthDates: [], monthDatesSince: null,
  link: '', gdrive: '', lastEp: null, coinsPerEp: null, dropped: null, pauseUntil: null, note: '', lcCheckedAt: null, lcCheckedBy: null,
  lcFound: false, seasonCheckedAt: null, seasonCheckedBy: null, backlog: [],
}
const s1: Story = { ...base, id: 's1', code: '7-1', name: 'ชื่อ', link: 'https://lezhin.com/x' }
const s2: Story = { ...base, id: 's2', code: '7-2', name: 'สองวัน', days: ['จันทร์', 'พฤหัสบดี'] }
const s3: Story = { ...base, id: 's3', code: '7-3', name: 'ดรอปเงียบ', days: ['อังคาร'], dropped: 'ended' }
const s4: Story = {
  ...base, id: 's4', code: '7-4', name: 'รอดรอปเรื่อง', days: ['พุธ'], dropped: 'lc',
  backlog: [{ id: 'b1', ep: '5', epKey: 'n:5', ownerPersonId: null }],
}
const s5: Story = { ...base, id: 's5', code: '7-5', name: 'ของสมศรี', days: ['ศุกร์'], personId: 'p2' }

const baseMe: Me = { userId: 'u1', email: 'a@test.local', isAdmin: false, isBackup: false, person: { id: 'p1', name: 'สมชาย' }, teams: [] }
const lead: Me = { ...baseMe, teams: [{ teamId: 't1', teamName: 'ทีม1', sort: 1, role: 'lead' }] }
const member: Me = { ...baseMe, teams: [{ teamId: 't1', teamName: 'ทีม1', sort: 1, role: 'member' }] }

const writeText = vi.fn(() => Promise.resolve())

function setup(me: Me = lead) {
  meState.data = me
  const user = userEvent.setup()
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  render(
    <UndoProvider>
      <ConfirmProvider>
        <PromptProvider>
          <RecurringPage />
        </PromptProvider>
      </ConfirmProvider>
    </UndoProvider>,
  )
  return user
}

const row = (id: string, day: string) => screen.getByTestId(`row-${id}-${day}`)
const noRow = (id: string, day: string) => expect(screen.queryByTestId(`row-${id}-${day}`)).toBeNull()

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  mockWorkDay.mockReturnValue({ ymd: '2026-12-14', weekdayIndex: 6, weekday: 'อาทิตย์' })
  prefsState.prefs = { theme: 'dark', viewTeamId: null, autoToday: false }
  prefsState.isLoaded = true
  storyState.stories = [s1, s2, s3, s4, s5]
  storyState.statuses = { s2: { จันทร์: 'done' } }
})

describe('RecurringPage', () => {
  test('alert bar ดูงานค้าง switches to pending-only mode', async () => {
    const user = setup()
    expect(screen.getByText('มีงานค้างอยู่ 1 ตอน จาก 1 เรื่อง — อย่าลืมเคลียร์นะ')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'ดูงานค้าง' }))
    expect(screen.getByRole('button', { name: /เฉพาะงานค้าง/ })).toBeInTheDocument()
    row('s4', 'พุธ')
    noRow('s1', 'จันทร์')
  })

  test('＋ ตอน opens the backlog dialog; rows show last-ep badge and backlog chips', async () => {
    const user = setup()
    await user.click(screen.getByRole('button', { name: 'พุธ' }))
    expect(within(row('s4', 'พุธ')).getByText('ค้าง 1 ตอน')).toBeInTheDocument()
    expect(within(row('s4', 'พุธ')).getByText('ล่าสุด ?')).toBeInTheDocument()
    await user.click(within(row('s4', 'พุธ')).getByRole('button', { name: '＋ ตอน' }))
    expect(screen.getByText('ตอนที่ค้าง — รอดรอปเรื่อง')).toBeInTheDocument()
  })

  test('filtering by day จันทร์ shows only Monday rows', async () => {
    const user = setup()
    await user.click(screen.getByRole('button', { name: 'จันทร์' }))
    row('s1', 'จันทร์')
    row('s2', 'จันทร์')
    noRow('s2', 'พฤหัสบดี')
    noRow('s5', 'ศุกร์')
  })

  test('a multi-day story renders 2 rows with independent status buttons and the header counts stories', () => {
    setup()
    expect(within(row('s2', 'จันทร์')).getByRole('button', { name: /ทำแล้ว/ })).toBeInTheDocument()
    expect(within(row('s2', 'พฤหัสบดี')).getByRole('button', { name: /ยังไม่ทำ/ })).toBeInTheDocument()
    // สมชาย has s1 + s2 + s4 (pending-drop stays in the normal list): 3 stories, 1 + 2 + 1 days per week
    expect(screen.getByText('3 เรื่อง · 4 ตอน/สัปดาห์')).toBeInTheDocument()
  })

  test('clicking the status of the พฤหัสบดี row sets done and offers undo', async () => {
    const user = setup()
    await user.click(within(row('s2', 'พฤหัสบดี')).getByRole('button', { name: /ยังไม่ทำ/ }))
    expect(setStatus).toHaveBeenCalledWith('s2', 'พฤหัสบดี', 'done')
    expect(await screen.findByText('"สองวัน" → ทำแล้ว')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'เลิกทำ' }))
    await waitFor(() => expect(setStatus).toHaveBeenLastCalledWith('s2', 'พฤหัสบดี', 'pending'))
  })

  test('📋 copies "code · name" and the button turns copied; 🔗 is disabled without a link', async () => {
    const user = setup()
    const btn = within(row('s1', 'จันทร์')).getByRole('button', { name: 'คัดลอกรหัส · ชื่อเรื่อง' })
    await user.click(btn)
    expect(writeText).toHaveBeenCalledWith('7-1 · ชื่อ')
    await waitFor(() => expect(btn).toHaveClass('copied'))
    expect(toastSuccess).toHaveBeenCalledWith('คัดลอกชื่อแล้ว: 7-1 · ชื่อ')
    // green state is per row day: the other row of a multi-day story is untouched
    expect(within(row('s2', 'จันทร์')).getByRole('button', { name: 'คัดลอกรหัส · ชื่อเรื่อง' })).not.toHaveClass('copied')
    expect(within(row('s2', 'จันทร์')).getByRole('button', { name: 'คัดลอกลิงก์ต้นทาง' })).toBeDisabled()
  })

  test('a member sees no ⋯ and no + เพิ่มเรื่อง; a lead sees both', () => {
    setup(member)
    expect(screen.queryByRole('button', { name: 'แก้ไข / ดรอป / ลบ' })).toBeNull()
    expect(screen.queryByRole('button', { name: '+ เพิ่มเรื่อง' })).toBeNull()
  })

  test('a lead sees ⋯ and + เพิ่มเรื่อง', () => {
    setup(lead)
    expect(within(row('s1', 'จันทร์')).getByRole('button', { name: 'แก้ไข / ดรอป / ลบ' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '+ เพิ่มเรื่อง' })).toBeInTheDocument()
  })

  test('a dropped story with backlog stays in the normal list; without backlog only in dropped mode, even with a day filter', async () => {
    const user = setup()
    expect(within(row('s4', 'พุธ')).getByText(/⏳ รอดรอป/)).toBeInTheDocument()
    noRow('s3', 'อังคาร')
    await user.click(screen.getByRole('button', { name: 'จันทร์' }))
    await user.click(screen.getByRole('button', { name: '📥 ดูเรื่องดรอป/จบ' }))
    row('s3', 'อังคาร')
    noRow('s4', 'พุธ')
    noRow('s1', 'จันทร์')
    await user.click(screen.getByRole('button', { name: '⬅ กลับงานปกติ' }))
    noRow('s3', 'อังคาร')
  })

  test('auto-today on sets the day chip to workDay().weekday', () => {
    prefsState.prefs = { ...prefsState.prefs, autoToday: true }
    mockWorkDay.mockReturnValue({ ymd: '2026-12-11', weekdayIndex: 3, weekday: 'พฤหัสบดี' })
    setup()
    expect(screen.getByRole('button', { name: '📍 พฤหัสบดี' })).toHaveAttribute('aria-pressed', 'true')
    row('s2', 'พฤหัสบดี')
    noRow('s2', 'จันทร์')
    expect(screen.getByRole('button', { name: '📍 วันนี้อัตโนมัติ: เปิด' })).toBeInTheDocument()
  })

  test('prefs saved as autoToday=false arriving late leave the day filter on ทั้งหมด', () => {
    mockWorkDay.mockReturnValue({ ymd: '2026-12-11', weekdayIndex: 3, weekday: 'พฤหัสบดี' })
    meState.data = lead
    // while loading, usePrefs reports its defaults (autoToday true)
    prefsState.prefs = { ...prefsState.prefs, autoToday: true }
    prefsState.isLoaded = false
    const ui = () => (
      <UndoProvider>
        <ConfirmProvider>
          <PromptProvider>
            <RecurringPage />
          </PromptProvider>
        </ConfirmProvider>
      </UndoProvider>
    )
    const { rerender } = render(ui())
    prefsState.prefs = { ...prefsState.prefs, autoToday: false }
    prefsState.isLoaded = true
    rerender(ui())
    // day chip and person chip both read ทั้งหมด
    expect(screen.getAllByRole('button', { name: 'ทั้งหมด', pressed: true })).toHaveLength(2)
    row('s1', 'จันทร์')
    row('s5', 'ศุกร์')
    expect(screen.getByRole('button', { name: '📍 วันนี้อัตโนมัติ: ปิด' })).toBeInTheDocument()
  })

  test('dashed ＋ ลิงก์ prompts and saves the link for a member too', async () => {
    const user = setup(member)
    await user.click(within(row('s2', 'จันทร์')).getByRole('button', { name: '＋ ลิงก์' }))
    await user.type(await screen.findByRole('textbox'), 'https://example.com/a')
    await user.click(screen.getByRole('button', { name: 'ตกลง' }))
    await waitFor(() => expect(setStoryLinks).toHaveBeenCalledWith('s2', { link: 'https://example.com/a' }))
  })

  test('search filters by name after the debounce', async () => {
    const user = setup()
    await user.type(screen.getByPlaceholderText('ค้นหารหัสหรือชื่อเรื่อง...'), 'สองวัน')
    await waitFor(() => noRow('s1', 'จันทร์'))
    row('s2', 'จันทร์')
  })

  test('person chip filters to that person', async () => {
    const user = setup()
    await user.click(screen.getByRole('button', { name: 'สมศรี' }))
    row('s5', 'ศุกร์')
    noRow('s1', 'จันทร์')
  })

  test('+ เพิ่มเรื่อง opens the add dialog for a lead', async () => {
    const user = setup()
    await user.click(screen.getByRole('button', { name: '+ เพิ่มเรื่อง' }))
    expect(screen.getByText('เพิ่มเรื่องประจำ')).toBeInTheDocument()
  })

  test('⋯ opens the menu; ✎ แก้ไข opens the edit dialog; ลบเรื่อง confirms then deletes', async () => {
    const user = setup()
    await user.click(within(row('s1', 'จันทร์')).getByRole('button', { name: 'แก้ไข / ดรอป / ลบ' }))
    await user.click(screen.getByRole('button', { name: '✎ แก้ไข' }))
    expect(screen.getByText('แก้ไขเรื่องประจำ')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'ยกเลิก' }))
    await user.click(within(row('s1', 'จันทร์')).getByRole('button', { name: 'แก้ไข / ดรอป / ลบ' }))
    await user.click(screen.getByRole('button', { name: '🗑 ลบเรื่อง' }))
    expect(screen.getByText('ลบเรื่องนี้? (กู้คืนได้ใน 30 วัน)')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'ตกลง' }))
    expect(deleteStory).toHaveBeenCalledWith('s1')
  })

  test('drop picker: LC drops with the reason', async () => {
    const user = setup()
    await user.click(within(row('s1', 'จันทร์')).getByRole('button', { name: 'แก้ไข / ดรอป / ลบ' }))
    await user.click(screen.getByRole('button', { name: '⏏ ดรอปเรื่อง…' }))
    await user.click(screen.getByRole('button', { name: /LC \(ถูกลิขสิทธิ์\)/ }))
    expect(dropStory).toHaveBeenCalledWith('s1', 'lc')
  })

  test('dropped mode: row shows ↩ เอากลับ / ✎ / ✕; undrop leaves dropped mode and resets filters', async () => {
    const user = setup()
    await user.click(screen.getByRole('button', { name: /ดูเรื่องดรอป/ }))
    const r = row('s3', 'อังคาร')
    expect(within(r).getByRole('button', { name: 'แก้ไข' })).toBeInTheDocument()
    expect(within(r).getByRole('button', { name: 'ลบเรื่อง' })).toBeInTheDocument()
    expect(within(r).queryByRole('button', { name: 'แก้ไข / ดรอป / ลบ' })).toBeNull()
    await user.click(within(r).getByRole('button', { name: '↩ เอากลับ' }))
    expect(dropStory).toHaveBeenCalledWith('s3', null)
    expect(await screen.findByRole('button', { name: /ดูเรื่องดรอป/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'อังคาร', pressed: true })).toBeInTheDocument()
    expect(toastSuccess).toHaveBeenCalledWith('"ดรอปเงียบ" กลับมางานปกติแล้ว — อยู่ที่ สมชาย · อังคาร')
  })

  test('a member sees no add button and no ⋯', () => {
    setup(member)
    expect(screen.queryByRole('button', { name: '+ เพิ่มเรื่อง' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'แก้ไข / ดรอป / ลบ' })).toBeNull()
  })

  test('pause from the menu saves and offers undo', async () => {
    const user = setup()
    await user.click(within(row('s1', 'จันทร์')).getByRole('button', { name: 'แก้ไข / ดรอป / ลบ' }))
    await user.click(screen.getByRole('button', { name: '⏸ พักชั่วคราว…' }))
    await user.click(screen.getByRole('button', { name: '+2 สัปดาห์' }))
    await user.click(screen.getByRole('button', { name: 'พัก' }))
    expect(pauseStory).toHaveBeenCalledWith('s1', '2026-12-28')
    expect(await screen.findByText('พัก "ชื่อ"')).toBeInTheDocument()
  })
})
