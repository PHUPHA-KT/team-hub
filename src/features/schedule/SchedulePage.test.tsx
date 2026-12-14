import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Me } from '@/features/auth/useMe'
import { ConfirmProvider } from '@/features/work/components/ConfirmDialog'
import { meOf, team1 } from '@/features/newstory/fixtures'
import type { ScheduleEntry, SerialInfo } from '@/features/newstory/types'
import { SchedulePage } from './SchedulePage'

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))
vi.mock('@/features/work/api', () => ({ NO_RIGHTS: 'ไม่มีสิทธิ์' }))

const meState: { data: Me | undefined } = { data: undefined }
vi.mock('@/features/auth/useMe', () => ({ useMe: () => meState }))
const prefsState = { prefs: { theme: 'dark', viewTeamId: 't1' as string | null, autoToday: false }, isLoaded: true, setPrefs: vi.fn() }
vi.mock('@/features/shell/usePrefs', () => ({ usePrefs: () => prefsState }))
vi.mock('@/features/admin/teams/api', () => ({ useTeams: () => ({ data: [team1] }) }))
vi.mock('@/features/admin/people/api', () => ({
  usePeople: () => ({
    data: [
      { id: 'p1', name: 'สมชาย', userLinked: true, teams: [{ teamId: 't1', teamName: 'ทีม1', role: 'lead' }] },
      { id: 'p2', name: 'สมศรี', userLinked: false, teams: [{ teamId: 't1', teamName: 'ทีม1', role: 'member' }] },
    ],
  }),
}))

const state: { entries: ScheduleEntry[]; serials: SerialInfo[] } = { entries: [], serials: [] }
const api = vi.hoisted(() => ({
  markSchedule: vi.fn((..._a: unknown[]) => Promise.resolve(true)),
  createSchedule: vi.fn((..._a: unknown[]) => Promise.resolve('new1' as string | null)),
  updateSchedule: vi.fn((..._a: unknown[]) => Promise.resolve(true)),
  deleteSchedule: vi.fn((..._a: unknown[]) => Promise.resolve(true)),
  newStoryFromSchedule: vi.fn((..._a: unknown[]) => Promise.resolve('n1' as string | null)),
  createNewStory: vi.fn(),
  updateNewStory: vi.fn(),
  saveTeamNote: vi.fn((..._a: unknown[]) => Promise.resolve(true)),
  codeConflicts: vi.fn((..._a: unknown[]) => Promise.resolve([] as unknown[])),
}))
vi.mock('@/features/newstory/api', () => ({
  ...api,
  useSchedule: () => ({ data: state.entries }),
  useSerials: () => ({ data: state.serials }),
  useTeamNote: () => ({ data: 'โน้ตเดิม' }),
}))

const entry = (o: Partial<ScheduleEntry> & Pick<ScheduleEntry, 'id' | 'code'>): ScheduleEntry => ({
  teamId: 't1', openDate: null, firstDate: null, personId: null, link: '', note: '', status: 'planned', sentToNew: false, chainId: `ch-${o.id}`, ...o,
})

// Bangkok today = 2026-12-14
const E1 = entry({ id: 'e1', code: '18-28-แรก', firstDate: '2026-12-16', openDate: '2026-12-20', personId: 'p2' })
const E2 = entry({ id: 'e2', code: '18-30', openDate: '2026-12-15', status: 'preparing', link: 'https://x.example.test/a' })
const E3 = entry({ id: 'e3', code: 'ไม่มีวัน' })
const E4 = entry({ id: 'e4', code: 'เปิดใหม่ล่าสุด', status: 'opened', openDate: '2026-12-01' })
const E5 = entry({ id: 'e5', code: 'เปิดนานแล้ว', status: 'opened', openDate: '2026-11-20' })
const E6 = entry({ id: 'e6', code: 'ส่งแล้ว', status: 'firstout', firstDate: '2026-12-10', openDate: '2026-12-18', sentToNew: true })

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-14T05:00:00Z'))
  state.entries = [E3, E1, E4, E5, E2, E6]
  state.serials = []
  meState.data = meOf({ role: 'lead' })
  prefsState.prefs.viewTeamId = 't1'
})
afterEach(() => vi.useRealTimers())

function setup() {
  render(
    <ConfirmProvider>
      <SchedulePage />
    </ConfirmProvider>,
  )
}
const rowOf = (code: string) => screen.getByText(code).closest('tr') as HTMLElement

describe('SchedulePage', () => {
  test('upcoming sorts by next date, undated last; opened is separate', () => {
    setup()
    const rows = within(screen.getByRole('table', { name: 'กำลังจะเปิด' })).getAllByRole('row').slice(1)
    const codes = rows.map((r) => within(r).getByTestId('code').textContent)
    expect(codes).toEqual(['18-30', '18-28-แรก', 'ส่งแล้ว', 'ไม่มีวัน'])
  })

  test('first_date + planned shows both dates and only the first-out button', () => {
    setup()
    const row = rowOf('18-28-แรก')
    expect(within(row).getByText('ตอนแรก พ. 16 ธ.ค.')).toBeInTheDocument()
    expect(within(row).getByText('ที่เหลือ อา. 20 ธ.ค.')).toBeInTheDocument()
    expect(within(row).getByText('ตอนแรก อีก 2 วัน')).toBeInTheDocument()
    expect(within(row).getByRole('button', { name: '✓ ตอนแรกออก' })).toBeInTheDocument()
    expect(within(row).queryByRole('button', { name: '✓ เปิดแล้ว' })).not.toBeInTheDocument()
  })

  test('✓ เปิดแล้ว calls markSchedule', async () => {
    setup()
    await userEvent.click(within(rowOf('18-30')).getByRole('button', { name: '✓ เปิดแล้ว' }))
    expect(api.markSchedule).toHaveBeenCalledWith('e2', 'opened')
  })

  test('✓ ตอนแรกออก calls markSchedule firstout', async () => {
    setup()
    await userEvent.click(within(rowOf('18-28-แรก')).getByRole('button', { name: '✓ ตอนแรกออก' }))
    expect(api.markSchedule).toHaveBeenCalledWith('e1', 'firstout')
  })

  test('opened section keeps a 14-day window with a toggle', async () => {
    setup()
    expect(screen.getByText('เปิดใหม่ล่าสุด')).toBeInTheDocument()
    expect(screen.queryByText('เปิดนานแล้ว')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'ดูทั้งหมด (+1)' }))
    expect(screen.getByText('เปิดนานแล้ว')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'ซ่อนที่เก่ากว่า 14 วัน' }))
    expect(screen.queryByText('เปิดนานแล้ว')).not.toBeInTheDocument()
  })

  test('serial bar shows latest, next button and reserved; the button opens the dialog with the code', async () => {
    state.serials = [{ series: '18', maxSerial: 28, reserved: [27, 28] }]
    setup()
    expect(screen.getByText('รหัสล่าสุด 18-28')).toBeInTheDocument()
    expect(screen.getByText('จองไว้ยังไม่เปิด: 18-27, 18-28')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '18-29 ＋' }))
    expect(screen.getByRole('dialog', { name: 'เพิ่มกำหนดการเปิดเรื่อง' })).toBeInTheDocument()
    expect(screen.getByLabelText('รหัส/ชื่อเรื่อง')).toHaveValue('18-29-')
  })

  test('send to new saves through newStoryFromSchedule', async () => {
    setup()
    await userEvent.click(within(rowOf('18-30')).getByRole('button', { name: '→ เรื่องเปิดใหม่' }))
    expect(screen.getByLabelText('รหัส/ชื่อเรื่อง')).toHaveValue('18-30')
    expect(screen.getByLabelText('ลิงก์ต้นทาง (ไม่บังคับ)')).toHaveValue('https://x.example.test/a')
    await userEvent.click(screen.getByRole('button', { name: 'บันทึก' }))
    expect(api.newStoryFromSchedule).toHaveBeenCalledWith('e2', expect.objectContaining({ teamId: 't1', code: '18-30', days: ['อังคาร'] }))
  })

  test('a sent entry shows the badge instead of the button', () => {
    setup()
    const row = rowOf('ส่งแล้ว')
    expect(within(row).getByText('✓ อยู่ในเรื่องเปิดใหม่')).toBeInTheDocument()
    expect(within(row).queryByRole('button', { name: '→ เรื่องเปิดใหม่' })).not.toBeInTheDocument()
  })

  test('a member sees the page read-only', () => {
    meState.data = meOf({ role: 'member' })
    setup()
    expect(screen.queryByRole('button', { name: '+ เพิ่มกำหนดการ' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'แก้ไข' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'ลบ' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '✓ เปิดแล้ว' })).not.toBeInTheDocument()
    expect(screen.getByText('18-30')).toBeInTheDocument()
  })

  test('saving the team note calls saveTeamNote and toasts', async () => {
    setup()
    await userEvent.click(screen.getByRole('button', { name: '+ เพิ่มกำหนดการ' }))
    expect(screen.getByText('โน้ตเดิม')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'แก้ไขโน้ต' }))
    const box = screen.getByRole('textbox', { name: 'โน้ต' })
    await userEvent.clear(box)
    await userEvent.type(box, 'โน้ตใหม่  ')
    await userEvent.click(screen.getByRole('button', { name: 'บันทึกโน้ต' }))
    expect(api.saveTeamNote).toHaveBeenCalledWith('t1', 'โน้ตใหม่')
    expect(toast.success).toHaveBeenCalledWith('บันทึกโน้ตแล้ว')
  })

  test('adding an entry runs the code check, then creates it', async () => {
    setup()
    await userEvent.click(screen.getByRole('button', { name: '+ เพิ่มกำหนดการ' }))
    await userEvent.type(screen.getByLabelText('รหัส/ชื่อเรื่อง'), '18-40-ใหม่')
    await userEvent.click(screen.getByRole('button', { name: 'บันทึก' }))
    expect(api.codeConflicts).toHaveBeenCalledWith('18-40-ใหม่', undefined)
    expect(api.createSchedule).toHaveBeenCalledWith(expect.objectContaining({ code: '18-40-ใหม่', teamId: 't1', status: 'planned' }))
  })

  test('a code conflict blocks the save', async () => {
    api.codeConflicts.mockResolvedValueOnce([{ kind: 'story', code: '18-40', teamName: null }])
    setup()
    await userEvent.click(screen.getByRole('button', { name: '+ เพิ่มกำหนดการ' }))
    await userEvent.type(screen.getByLabelText('รหัส/ชื่อเรื่อง'), '18-40')
    await userEvent.click(screen.getByRole('button', { name: 'บันทึก' }))
    expect(await screen.findByText('รหัสซ้ำ')).toBeInTheDocument()
    expect(api.createSchedule).not.toHaveBeenCalled()
  })
})
