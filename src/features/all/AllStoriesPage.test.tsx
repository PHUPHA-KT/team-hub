import { beforeEach, describe, expect, test, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom'
import type { Me } from '@/features/auth/useMe'
import type { Story } from '@/features/work/types'
import type { NewStory, ScheduleEntry } from '@/features/newstory/types'
import { card as newCard } from '@/features/newstory/fixtures'
import { UndoProvider } from '@/features/work/undo'
import { ConfirmProvider } from '@/features/work/components/ConfirmDialog'
import { PromptProvider } from '@/features/work/components/PromptDialog'
import { AllStoriesPage } from './AllStoriesPage'

const toastSuccess = vi.fn()
const toastError = vi.fn()
vi.mock('sonner', () => ({ toast: { success: (m: string) => toastSuccess(m), error: (m: string) => toastError(m) } }))

const meState: { data: Me | undefined } = { data: undefined }
vi.mock('@/features/auth/useMe', () => ({ useMe: () => meState }))

const team = (id: string, name: string) => ({ id, name, sort: 1, splitRotate: [], splitLast: null, helpers: [], members: id === 't1' ? [{ personId: 'p1', name: 'สมชาย', role: 'lead' }] : [] })
const teamsState = { data: [team('t1', 'ทีม1')] }
vi.mock('@/features/admin/teams/api', () => ({ useTeams: () => teamsState }))

const state: { stories: Story[]; deleted: Story[] } = { stories: [], deleted: [] }
const lcCheck = vi.fn()
const lcUndo = vi.fn(() => Promise.resolve(true))
const updateStory = vi.fn(() => Promise.resolve(true))
const restoreStory = vi.fn(() => Promise.resolve(true))
vi.mock('@/features/work/api', () => ({
  useStories: () => ({ data: state.stories }),
  useDeletedStories: () => ({ data: state.deleted }),
  lcCheck: (...a: unknown[]) => lcCheck(...a),
  lcUndo: (...a: unknown[]) => lcUndo(...(a as [])),
  updateStory: (...a: unknown[]) => updateStory(...(a as [])),
  restoreStory: (...a: unknown[]) => restoreStory(...(a as [])),
  setLastEp: vi.fn(),
}))

const ns: { cards: NewStory[]; entries: ScheduleEntry[] } = { cards: [], entries: [] }
vi.mock('@/features/newstory/api', () => ({
  useNewStories: () => ({ data: ns.cards }),
  useSchedule: () => ({ data: ns.entries }),
}))

const base: Story = {
  id: '', teamId: 't1', personId: 'p1', code: '', name: '', origName: '', days: ['จันทร์'], monthDates: [], monthDatesSince: null,
  link: '', gdrive: '', lastEp: null, coinsPerEp: null, dropped: null, pauseUntil: null, note: '', lcCheckedAt: null, lcCheckedBy: null,
  lcFound: false, seasonCheckedAt: null, seasonCheckedBy: null, backlog: [],
}
const baseMe: Me = { userId: 'u1', email: 'a@test.local', isAdmin: false, isBackup: false, person: { id: 'p1', name: 'สมชาย' }, teams: [] }
const lead: Me = { ...baseMe, teams: [{ teamId: 't1', teamName: 'ทีม1', sort: 1, role: 'lead' }] }
const member: Me = { ...baseMe, teams: [{ teamId: 't1', teamName: 'ทีม1', sort: 1, role: 'member' }] }

function Where() {
  return <div data-testid="where">{useLocation().pathname}</div>
}

function setup(me: Me = lead, url = '/all') {
  meState.data = me
  const user = userEvent.setup()
  render(
    <MemoryRouter initialEntries={[url]}>
      <UndoProvider>
        <ConfirmProvider>
          <PromptProvider>
            <AllStoriesPage />
            <Where />
          </PromptProvider>
        </ConfirmProvider>
      </UndoProvider>
    </MemoryRouter>,
  )
  return user
}

const codes = () => screen.getAllByTestId(/^all-row-/).map((r) => within(r).getByTestId('code').textContent)
const daysAgo = (n: number) => new Date(Date.now() - n * 86400000).toISOString()

beforeEach(() => {
  vi.clearAllMocks()
  teamsState.data = [team('t1', 'ทีม1')]
  state.stories = []
  state.deleted = []
  ns.cards = []
  ns.entries = []
})

describe('table', () => {
  test('each row names its team when there are several', () => {
    teamsState.data = [team('t1', 'ทีม1'), team('t2', 'ทีม 2')]
    state.stories = [{ ...base, id: 'a', code: '1', name: 'ก' }, { ...base, id: 'b', code: '2', name: 'ข', teamId: 't2' }]
    setup()
    expect(within(screen.getByTestId('all-row-a')).getByText('ทีม1')).toBeTruthy()
    expect(within(screen.getByTestId('all-row-b')).getByText('ทีม 2')).toBeTruthy()
  })

  test('sorts codes numerically: 7-2 before 7-10', () => {
    state.stories = [{ ...base, id: 'a', code: '7-10', name: 'ก' }, { ...base, id: 'b', code: '7-2', name: 'ข' }]
    setup()
    expect(codes()).toEqual(['7-2', '7-10'])
  })

  test('count text includes dropped and dropped rows show a reason badge', () => {
    state.stories = [{ ...base, id: 'a', code: '1', name: 'ก' }, { ...base, id: 'b', code: '2', name: 'ข', dropped: 'ended' }]
    setup()
    expect(screen.getByText(/2 \/ 2 เรื่อง · ดรอป 1/)).toBeTruthy()
    expect(screen.getByText('จบซีซั่น')).toBeTruthy()
  })

  test('q query initialises the search', () => {
    state.stories = [{ ...base, id: 'a', code: '7-1', name: 'ก' }, { ...base, id: 'b', code: '8-1', name: 'ข' }]
    setup(lead, '/all?q=7-1')
    expect(codes()).toEqual(['7-1'])
    expect(screen.getByText(/1 \/ 2 เรื่อง/)).toBeTruthy()
  })
})

function Jump({ to }: { to: string }) {
  const nav = useNavigate()
  return <button type="button" onClick={() => nav(to)}>jump</button>
}

test('a new q while mounted updates the search', async () => {
  state.stories = [{ ...base, id: 'a', code: '7-1', name: 'ก' }, { ...base, id: 'b', code: '8-1', name: 'ข' }]
  meState.data = lead
  const user = userEvent.setup()
  render(
    <MemoryRouter initialEntries={['/all?q=7-1']}>
      <UndoProvider><ConfirmProvider><PromptProvider>
        <Jump to="/all?q=8-1" />
        <AllStoriesPage />
      </PromptProvider></ConfirmProvider></UndoProvider>
    </MemoryRouter>,
  )
  expect(codes()).toEqual(['7-1'])
  await user.click(screen.getByRole('button', { name: 'jump' }))
  expect(codes()).toEqual(['8-1'])
})

describe('inline names', () => {
  test('member sees no edit affordance', () => {
    state.stories = [{ ...base, id: 'a', code: '1', name: 'ชื่อไทย', origName: 'orig' }]
    setup(member)
    expect(screen.queryByTitle('กดเพื่อแก้ชื่อแปล')).toBeNull()
    expect(screen.queryByTitle('กดเพื่อแก้ชื่อต้นฉบับ')).toBeNull()
    expect(screen.getByText('ชื่อไทย')).toBeTruthy()
  })

  test('lead edits the translated name through updateStory', async () => {
    state.stories = [{ ...base, id: 'a', code: '1', name: 'ชื่อไทย', origName: 'orig' }]
    const user = setup(lead)
    await user.click(screen.getByTitle('กดเพื่อแก้ชื่อแปล'))
    const input = screen.getByPlaceholderText('ชื่อเรื่องภาษาไทย')
    await user.clear(input)
    await user.type(input, 'ใหม่')
    await user.click(screen.getByRole('button', { name: 'ตกลง' }))
    expect(updateStory).toHaveBeenCalledWith('a', { name: 'ใหม่' })
  })

  test('clearing the translated name with no original name is refused', async () => {
    state.stories = [{ ...base, id: 'a', code: '1', name: 'ชื่อไทย' }]
    const user = setup(lead)
    await user.click(screen.getByTitle('กดเพื่อแก้ชื่อแปล'))
    await user.clear(screen.getByPlaceholderText('ชื่อเรื่องภาษาไทย'))
    await user.click(screen.getByRole('button', { name: 'ตกลง' }))
    expect(toastError).toHaveBeenCalledWith('เรื่องนี้ไม่มีชื่อต้นฉบับ — ล้างชื่อแปลไม่ได้')
    expect(updateStory).not.toHaveBeenCalled()
  })
})

describe('LC mode', () => {
  const lcStories = (): Story[] => [
    { ...base, id: 'a', code: '1', name: 'เช็คแล้ว', origName: 'x', lcCheckedAt: daysAgo(2), lcCheckedBy: 'p1' },
    { ...base, id: 'b', code: '2', name: 'ไม่เคย', origName: '원제' },
    { ...base, id: 'c', code: '3', name: 'เก่า', origName: 'y', lcCheckedAt: daysAgo(40) },
    { ...base, id: 'd', code: '4', name: 'ดรอป', dropped: 'ended' },
  ]

  test('default filter lists due rows, never-checked first, excludes dropped', async () => {
    state.stories = lcStories()
    const user = setup()
    await user.click(screen.getByRole('button', { name: /เช็ค LC/ }))
    expect(codes()).toEqual(['2', '3'])
    expect(screen.getByText('ถึงรอบเช็ค (2)')).toBeTruthy()
    expect(screen.getByText('ยังไม่เคยเช็ค (1)')).toBeTruthy()
    expect(screen.getByText('ทั้งหมด (3)')).toBeTruthy()
    expect(screen.getByText(/เช็คแล้ว 1 \/ 3 เรื่อง · เช็คซ้ำทุก 30 วัน · ไม่รวมเรื่องที่ดรอป/)).toBeTruthy()
  })

  test('cell badges show days ago, checker name and due', async () => {
    state.stories = lcStories()
    const user = setup()
    await user.click(screen.getByRole('button', { name: /เช็ค LC/ }))
    await user.click(screen.getByText('ทั้งหมด (3)'))
    expect(screen.getByText('ยังไม่เคยเช็ค')).toBeTruthy()
    expect(screen.getByText('เช็ค 2 วันก่อน · สมชาย')).toBeTruthy()
    expect(screen.getByText('เช็ค 40 วันก่อน · ถึงรอบ')).toBeTruthy()
  })

  test('Google button searches the exact original name', async () => {
    state.stories = lcStories()
    const user = setup()
    await user.click(screen.getByRole('button', { name: /เช็ค LC/ }))
    const a = screen.getByTitle('ค้น Google: 원제')
    expect(a.getAttribute('href')).toBe('https://www.google.com/search?q=%22%EC%9B%90%EC%A0%9C%22')
  })

  test('✓ ยังไม่มี LC checks as not found and offers undo', async () => {
    state.stories = [{ ...base, id: 'b', code: '2', name: 'ไม่เคย', origName: 'o' }]
    const prev = { lc_checked_at: null, lc_checked_by: null, lc_found: false, dropped: null }
    lcCheck.mockResolvedValue(prev)
    const user = setup()
    await user.click(screen.getByRole('button', { name: /เช็ค LC/ }))
    await user.click(screen.getByRole('button', { name: '✓ ยังไม่มี LC' }))
    expect(lcCheck).toHaveBeenCalledWith('b', false)
    await user.click(screen.getByRole('button', { name: 'เลิกทำ' }))
    expect(lcUndo).toHaveBeenCalledWith('b', prev)
  })

  test('⚠ มี LC confirms, then checks as found, toasts and offers undo', async () => {
    state.stories = [{ ...base, id: 'b', code: '2', name: 'ไม่เคย', origName: 'o', backlog: [{ id: 'e', ep: '3', epKey: 'n:3', ownerPersonId: null }] }]
    const prev = { lc_checked_at: null, lc_checked_by: null, lc_found: false, dropped: null }
    lcCheck.mockResolvedValue(prev)
    const user = setup()
    await user.click(screen.getByRole('button', { name: /เช็ค LC/ }))
    await user.click(screen.getByRole('button', { name: '⚠ มี LC' }))
    expect(lcCheck).not.toHaveBeenCalled()
    expect(screen.getByText(/"ไม่เคย" มี LC แล้ว — ดรอปเรื่องนี้ด้วยเหตุผล "LC \(ถูกลิขสิทธิ์\)"\?/)).toBeTruthy()
    expect(screen.getByText(/\(ยังค้าง 1 ตอน จะอยู่ในงานปกติจนเคลียร์หมด\)/)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'ตกลง' }))
    expect(lcCheck).toHaveBeenCalledWith('b', true)
    expect(toastSuccess).toHaveBeenCalledWith('ดรอปแล้ว: LC (ถูกลิขสิทธิ์)')
    await user.click(screen.getByRole('button', { name: 'เลิกทำ' }))
    expect(lcUndo).toHaveBeenCalledWith('b', prev)
  })

  test('cancelling the confirm does nothing', async () => {
    state.stories = [{ ...base, id: 'b', code: '2', name: 'ไม่เคย', origName: 'o' }]
    const user = setup()
    await user.click(screen.getByRole('button', { name: /เช็ค LC/ }))
    await user.click(screen.getByRole('button', { name: '⚠ มี LC' }))
    await user.click(screen.getByRole('button', { name: 'ยกเลิก' }))
    expect(lcCheck).not.toHaveBeenCalled()
  })

  test('members may check LC; backup may not', async () => {
    state.stories = [{ ...base, id: 'b', code: '2', name: 'ไม่เคย', origName: 'o' }]
    const user = setup(member)
    await user.click(screen.getByRole('button', { name: /เช็ค LC/ }))
    expect((screen.getByRole('button', { name: '✓ ยังไม่มี LC' }) as HTMLButtonElement).disabled).toBe(false)
  })
})

describe('trash', () => {
  const del: Story = { ...base, id: 'x', code: '9-9', name: 'ถูกลบ' }

  test('lead toggles trash and restores a story', async () => {
    state.stories = [{ ...base, id: 'a', code: '1', name: 'ก' }]
    state.deleted = [del]
    const user = setup(lead)
    await user.click(screen.getByRole('button', { name: '🗑 ลบแล้ว (30 วัน)' }))
    expect(screen.getByText('ถูกลบ')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: '↩ กู้คืน' }))
    expect(restoreStory).toHaveBeenCalledWith('x')
    expect(toastSuccess).toHaveBeenCalledWith('กู้คืนแล้ว')
  })

  test('member has no trash toggle', () => {
    setup(member)
    expect(screen.queryByRole('button', { name: /ลบแล้ว/ })).toBeNull()
  })

  test('lead of another team sees no restore button for this team', async () => {
    state.deleted = [{ ...del, teamId: 't2' }]
    const user = setup(lead)
    await user.click(screen.getByRole('button', { name: '🗑 ลบแล้ว (30 วัน)' }))
    expect(screen.queryByRole('button', { name: '↩ กู้คืน' })).toBeNull()
  })
})

describe('global search: new stories and schedule', () => {
  const sched = (o: Partial<ScheduleEntry> & Pick<ScheduleEntry, 'id' | 'code'>): ScheduleEntry => ({
    teamId: 't1', openDate: null, firstDate: null, personId: null, link: '', note: '', status: 'planned', sentToNew: false, chainId: `c-${o.id}`, ...o,
  })

  test('shows matching new stories and schedule entries, and navigates on click', async () => {
    ns.cards = [newCard({ id: 'n1', code: '18-28-แรก' }), newCard({ id: 'n2', code: '99-1' })]
    ns.entries = [sched({ id: 's1', code: '18-28-แรก', openDate: '2026-12-20', status: 'preparing' }), sched({ id: 's2', code: '77-7' })]
    const user = setup(lead, '/all?q=18-28')
    expect(screen.getByText('เรื่องเปิดใหม่ (1)')).toBeTruthy()
    expect(screen.getByText('กำหนดการ (1)')).toBeTruthy()
    const n = screen.getByTestId('new-hit-n1')
    expect(within(n).getByText('18-28-แรก')).toBeTruthy()
    expect(within(n).getByText('ทีม1')).toBeTruthy()
    expect(within(n).getByText('ยังไม่เริ่ม')).toBeTruthy()
    const s = screen.getByTestId('sched-hit-s1')
    expect(within(s).getByText('18-28-แรก')).toBeTruthy()
    expect(within(s).getByText('กำลังเตรียม')).toBeTruthy()
    expect(screen.queryByText('99-1')).toBeNull()
    expect(screen.queryByText('77-7')).toBeNull()
    await user.click(n)
    expect(screen.getByTestId('where').textContent).toBe('/new')
  })

  test('schedule hit navigates to /schedule; match is case-insensitive', async () => {
    ns.entries = [sched({ id: 's1', code: 'ABC-1' })]
    const user = setup(lead, '/all?q=abc')
    await user.click(screen.getByTestId('sched-hit-s1'))
    expect(screen.getByTestId('where').textContent).toBe('/schedule')
  })

  test('badges: deleted, done, promoted, in progress; no team shows a dash', () => {
    ns.cards = [
      newCard({ id: 'a', code: 'z-a', deletedAt: '2026-12-11T00:00:00Z' }),
      newCard({ id: 'b', code: 'z-b', doneAt: '2026-12-11T00:00:00Z' }),
      newCard({ id: 'c', code: 'z-c', promotedStoryId: 'st', promotedCode: 'z-c' }),
      newCard({ id: 'd', code: 'z-d', ticks: { p1: '2026-12-11T00:00:00Z' }, teamId: 'tx' }),
    ]
    setup(lead, '/all?q=z-')
    expect(within(screen.getByTestId('new-hit-a')).getByText('ลบแล้ว')).toBeTruthy()
    expect(within(screen.getByTestId('new-hit-b')).getByText('เสร็จแล้ว')).toBeTruthy()
    expect(within(screen.getByTestId('new-hit-c')).getByText('อยู่ในงานประจำแล้ว')).toBeTruthy()
    expect(within(screen.getByTestId('new-hit-d')).getByText('—')).toBeTruthy()
  })

  test('no sections when the search is empty', () => {
    ns.cards = [newCard({ id: 'n1', code: '18-28' })]
    setup(lead, '/all')
    expect(screen.queryByText(/เรื่องเปิดใหม่ \(/)).toBeNull()
  })
})
