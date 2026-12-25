import { beforeEach, describe, expect, test, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { card, meOf, team1 } from './fixtures'
import { NewStoryDialog } from './NewStoryDialog'

const toastError = vi.fn()
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: (m: string) => toastError(m) } }))
vi.mock('@/features/auth/useMe', () => ({ useMe: () => ({ data: meOf({ role: 'lead', isAdmin: true }) }) }))
vi.mock('@/features/shell/usePrefs', () => ({ usePrefs: () => ({ prefs: { viewTeamId: 't1' } }) }))
const teamsState = vi.hoisted(() => ({ data: [] as unknown[] }))
vi.mock('@/features/admin/teams/api', () => ({ useTeams: () => teamsState }))
const api = vi.hoisted(() => ({
  createNewStory: vi.fn(() => Promise.resolve('n1' as string | null)),
  updateNewStory: vi.fn(() => Promise.resolve(true)),
  newStoryFromSchedule: vi.fn(() => Promise.resolve('n2' as string | null)),
  codeConflicts: vi.fn(() => Promise.resolve([] as { kind: string; code: string; teamName: string | null }[])),
}))
const sched = vi.hoisted(() => ({ data: [{ id: 's1', chainId: 'chain-s1' }] as { id: string; chainId: string }[] | undefined }))
vi.mock('./api', () => ({ ...api, useSchedule: () => ({ data: sched.data }) }))
const money = vi.hoisted(() => ({
  addCoinUse: vi.fn(() => Promise.resolve(true)),
  platforms: [
    { key: 'ridi', label: 'Ridi', host: 'ridibooks.com', perEp: 300, unit: 'คุกกี้', packs: [], sort: 1 },
    { key: 'lezhin', label: 'Lezhin', host: 'lezhin.com', perEp: 3, unit: 'เหรียญ', packs: [], sort: 2 },
  ],
}))
vi.mock('@/features/money/api', () => ({ addCoinUse: money.addCoinUse, useCoinPlatforms: () => ({ data: money.platforms }) }))

beforeEach(() => {
  vi.clearAllMocks()
  teamsState.data = [team1, { ...team1, id: 't2', name: 'ทีม2' }]
  sched.data = [{ id: 's1', chainId: 'chain-s1' }]
})

const open = (props: Partial<React.ComponentProps<typeof NewStoryDialog>> = {}) =>
  render(<NewStoryDialog card={null} onClose={vi.fn()} {...props} />)

describe('NewStoryDialog', () => {
  test('no day picked saves as ไม่ระบุวัน (the table requires at least one day)', async () => {
    open()
    await userEvent.type(screen.getByLabelText('รหัส/ชื่อเรื่อง'), '18-29')
    await userEvent.click(screen.getByRole('button', { name: 'บันทึก' }))
    expect(api.createNewStory).toHaveBeenCalledWith(expect.objectContaining({ days: ['ไม่ระบุวัน'] }))
  })

  test('teams that arrive after mount supply the default team (never an empty team_id)', async () => {
    teamsState.data = []
    const { rerender } = open()
    teamsState.data = [team1]
    rerender(<NewStoryDialog card={null} onClose={vi.fn()} />)
    await userEvent.type(screen.getByLabelText('รหัส/ชื่อเรื่อง'), '18-29')
    await userEvent.click(screen.getByRole('button', { name: 'บันทึก' }))
    expect(api.createNewStory).toHaveBeenCalledWith(expect.objectContaining({ teamId: 't1' }))
  })

  test('with no writable team the save is refused instead of sending an empty team_id', async () => {
    teamsState.data = []
    open()
    await userEvent.type(screen.getByLabelText('รหัส/ชื่อเรื่อง'), '18-29')
    await userEvent.click(screen.getByRole('button', { name: 'บันทึก' }))
    expect(api.createNewStory).not.toHaveBeenCalled()
    expect(toastError).toHaveBeenCalledWith('ยังไม่มีทีมที่เพิ่มเรื่องได้')
  })

  test('empty code toasts and does not save', async () => {
    open()
    await userEvent.click(screen.getByRole('button', { name: 'บันทึก' }))
    expect(toastError).toHaveBeenCalledWith('กรุณาใส่รหัสหรือชื่อเรื่อง')
    expect(api.createNewStory).not.toHaveBeenCalled()
  })

  test('creates with trimmed fields', async () => {
    const onClose = vi.fn()
    open({ onClose })
    await userEvent.type(screen.getByLabelText('รหัส/ชื่อเรื่อง'), ' 18-29 ')
    await userEvent.click(screen.getByRole('button', { name: 'บันทึก' }))
    expect(api.createNewStory).toHaveBeenCalledWith({ teamId: 't1', code: '18-29', link: '', gdrive: '', dlLink: '', days: ['ไม่ระบุวัน'], monthDates: [] })
    expect(onClose).toHaveBeenCalled()
  })

  test('a conflict shows the info dialog with only ปิด and does not save', async () => {
    api.codeConflicts.mockResolvedValueOnce([{ kind: 'story', code: '7-18-28', teamName: null }])
    open()
    await userEvent.type(screen.getByLabelText('รหัส/ชื่อเรื่อง'), '18-28')
    await userEvent.click(screen.getByRole('button', { name: 'บันทึก' }))
    expect(await screen.findByText('รหัสซ้ำ')).toBeInTheDocument()
    expect(screen.getByText(/• 7-18-28/)).toBeInTheDocument()
    expect(screen.getByText(/เลข 18-28 มีอยู่แล้วใน/)).toBeInTheDocument()
    expect(screen.getByText(/ใช้รหัสอื่น หรือแก้รายการเดิมก่อน/)).toBeInTheDocument()
    expect(api.createNewStory).not.toHaveBeenCalled()
    const names = screen.getAllByRole('button').map((b) => b.textContent)
    expect(names).toContain('ปิด')
    expect(names).not.toContain('ตกลง')
    await userEvent.click(screen.getByRole('button', { name: 'ปิด' }))
    expect(api.createNewStory).not.toHaveBeenCalled()
  })

  test('editing with an unchanged code skips the check', async () => {
    const c = { id: 'c1', teamId: 't1', code: '18-27', link: '', gdrive: '', days: [], monthDates: [], chainId: 'chain-c1' } as never
    open({ card: c })
    await userEvent.click(screen.getByRole('button', { name: 'บันทึก' }))
    expect(api.codeConflicts).not.toHaveBeenCalled()
    expect(api.updateNewStory).toHaveBeenCalled()
  })

  test('from a schedule entry: checks against the schedule chain and saves through newStoryFromSchedule', async () => {
    open({ fromScheduleId: 's1', initial: { code: '18-29' } })
    await userEvent.click(screen.getByRole('button', { name: 'บันทึก' }))
    expect(api.codeConflicts).toHaveBeenCalledWith('18-29', 'chain-s1')
    expect(api.newStoryFromSchedule).toHaveBeenCalledWith('s1', expect.objectContaining({ code: '18-29', teamId: 't1' }))
  })

  test('by-date without valid dates toasts', async () => {
    open({ initial: { code: '18-29', days: ['ตามวันที่'] } })
    await userEvent.click(screen.getByRole('button', { name: 'บันทึก' }))
    expect(toastError).toHaveBeenCalledWith('ใส่วันที่ของเดือน เช่น 8, 18, 28')
    expect(api.createNewStory).not.toHaveBeenCalled()
  })

  test('from a schedule entry: save stays disabled until the entry (and its chain) is loaded', () => {
    sched.data = undefined
    open({ fromScheduleId: 's1', initial: { code: '18-29' } })
    expect(screen.getByRole('button', { name: 'บันทึก' })).toBeDisabled()
  })

  describe('fixing the team of an existing card', () => {
    test('saves the new team and warns that recorded coins stay behind', async () => {
      open({ card: card({ id: 'c1', code: '18-27' }) })
      expect(screen.queryByText(/เหรียญจะยังอยู่กับทีมเดิม/)).not.toBeInTheDocument()
      await userEvent.selectOptions(screen.getByLabelText('ทีม'), 't2')
      expect(screen.getByText(/เหรียญจะยังอยู่กับทีมเดิม/)).toBeInTheDocument()
      expect(screen.queryByText(/ต้องแบ่งใหม่/)).not.toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: 'บันทึก' }))
      expect(api.updateNewStory).toHaveBeenCalledWith('c1', expect.objectContaining({ teamId: 't2' }))
    })

    test('a split card also says to split again', async () => {
      open({ card: card({ id: 'c1', code: '18-27', split: { from: 1, to: 6, order: ['p1'], mode: 'zigzag' } as never }) })
      await userEvent.selectOptions(screen.getByLabelText('ทีม'), 't2')
      expect(screen.getByText(/ต้องแบ่งใหม่/)).toBeInTheDocument()
    })

    test('a ticked card keeps its team', () => {
      open({ card: card({ id: 'c1', code: '18-27', ticks: { p1: '2026-12-10T05:00:00.000Z' } }) })
      expect(screen.getByLabelText('ทีม')).toBeDisabled()
      expect(screen.getByText(/เอาติ๊กออกให้หมดก่อน/)).toBeInTheDocument()
    })

    test('a promoted card has no team select', () => {
      open({ card: card({ id: 'c1', code: '18-27', promotedStoryId: 's9' }) })
      expect(screen.queryByLabelText('ทีม')).not.toBeInTheDocument()
    })
  })

  test('saves the download link', async () => {
    open()
    await userEvent.type(screen.getByLabelText('รหัส/ชื่อเรื่อง'), '18-29')
    await userEvent.type(screen.getByLabelText('ลิงก์โหลดไฟล์ (ไม่บังคับ)'), ' https://files.example/x ')
    await userEvent.click(screen.getByRole('button', { name: 'บันทึก' }))
    expect(api.createNewStory).toHaveBeenCalledWith(expect.objectContaining({ dlLink: 'https://files.example/x' }))
  })

  describe('bought episodes', () => {
    test('records eps × the platform rate found from the link as the team usage', async () => {
      open()
      await userEvent.type(screen.getByLabelText('รหัส/ชื่อเรื่อง'), '18-29')
      await userEvent.type(screen.getByLabelText('ลิงก์ต้นทาง (ไม่บังคับ)'), 'https://ridibooks.com/books/1')
      await userEvent.type(screen.getByLabelText('จำนวนตอนที่ซื้อ'), '6')
      expect(screen.getByText(/= 1,800 คุกกี้/)).toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: 'บันทึก' }))
      expect(api.createNewStory).toHaveBeenCalled()
      expect(money.addCoinUse).toHaveBeenCalledWith({ teamId: 't1', platform: 'ridi', coins: 1800, note: 'เปิดเรื่องใหม่ 18-29 · 6 ตอน' })
    })

    test('no platform from the link: asks for one and saves nothing', async () => {
      open()
      await userEvent.type(screen.getByLabelText('รหัส/ชื่อเรื่อง'), '18-29')
      await userEvent.type(screen.getByLabelText('จำนวนตอนที่ซื้อ'), '6')
      await userEvent.click(screen.getByRole('button', { name: 'บันทึก' }))
      expect(toastError).toHaveBeenCalledWith('เลือกเว็บที่ซื้อ')
      expect(api.createNewStory).not.toHaveBeenCalled()
      await userEvent.selectOptions(screen.getByLabelText('เว็บที่ซื้อ'), 'lezhin')
      await userEvent.clear(screen.getByLabelText('เหรียญต่อตอน'))
      await userEvent.type(screen.getByLabelText('เหรียญต่อตอน'), '4')
      await userEvent.click(screen.getByRole('button', { name: 'บันทึก' }))
      expect(money.addCoinUse).toHaveBeenCalledWith(expect.objectContaining({ platform: 'lezhin', coins: 24 }))
    })

    test('a bad count is refused before anything is saved', async () => {
      open()
      await userEvent.type(screen.getByLabelText('รหัส/ชื่อเรื่อง'), '18-29')
      await userEvent.type(screen.getByLabelText('จำนวนตอนที่ซื้อ'), '0')
      await userEvent.click(screen.getByRole('button', { name: 'บันทึก' }))
      expect(toastError).toHaveBeenCalledWith('จำนวนตอนที่ซื้อต้องเป็นจำนวนเต็มมากกว่า 0')
      expect(api.createNewStory).not.toHaveBeenCalled()
    })

    test('left empty: no usage row', async () => {
      open()
      await userEvent.type(screen.getByLabelText('รหัส/ชื่อเรื่อง'), '18-29')
      await userEvent.click(screen.getByRole('button', { name: 'บันทึก' }))
      expect(api.createNewStory).toHaveBeenCalled()
      expect(money.addCoinUse).not.toHaveBeenCalled()
    })

    test('editing an existing card has no bought field', () => {
      open({ card: { id: 'n1', teamId: 't1', code: '18-29', link: '', gdrive: '', days: ['จันทร์'], monthDates: [] } as never })
      expect(screen.queryByLabelText('จำนวนตอนที่ซื้อ')).toBeNull()
    })
  })
})
