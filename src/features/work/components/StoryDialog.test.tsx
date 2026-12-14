import { beforeEach, describe, expect, test, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Story } from '@/features/work/types'
import type { Team } from '@/features/admin/teams/api'
import { StoryDialog } from './StoryDialog'

const toastError = vi.fn()
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: (m: string) => toastError(m) } }))
const api = vi.hoisted(() => ({
  createStory: vi.fn(() => Promise.resolve('new1' as string | null)),
  updateStory: vi.fn(() => Promise.resolve(true)),
  reassignStory: vi.fn(() => Promise.resolve(true)),
}))
vi.mock('@/features/work/api', () => api)
vi.mock('@/lib/work/time', async (orig) => ({
  ...(await orig<typeof import('@/lib/work/time')>()),
  workDay: () => ({ ymd: '2026-12-14', weekdayIndex: 6, weekday: 'อาทิตย์' }),
}))

const team = (id: string, name: string): Team => ({
  id, name, sort: 1, splitRotate: [], splitLast: null, splitNext: 0,
  members: [
    { personId: 'p1', name: 'สมชาย', role: 'lead' },
    { personId: 'p2', name: 'สมศรี', role: 'member' },
  ],
})
const t1 = team('t1', 'ทีม1')

const story: Story = {
  id: 's1', teamId: 't1', personId: 'p1', code: '7-1', name: 'เรื่องหนึ่ง', origName: '', days: ['จันทร์'], monthDates: [], monthDatesSince: null,
  link: '', gdrive: '', lastEp: null, coinsPerEp: null, dropped: null, pauseUntil: null, lcCheckedAt: null, lcCheckedBy: null,
  lcFound: false, seasonCheckedAt: null, seasonCheckedBy: null,
  backlog: [{ id: 'e1', ep: '12', epKey: 'n:12', ownerPersonId: null }],
}

beforeEach(() => vi.clearAllMocks())

function setup(s: Story | null, onClose = vi.fn(), teams = [t1]) {
  render(<StoryDialog story={s} teams={teams} defaultTeamId="t1" onClose={onClose} />)
  return { user: userEvent.setup(), onClose }
}

describe('StoryDialog', () => {
  test('titles for add and edit', () => {
    setup(null)
    expect(screen.getByText('เพิ่มเรื่องประจำ')).toBeInTheDocument()
  })

  test('blank names show the toast and make no call', async () => {
    const { user } = setup(null)
    await user.click(screen.getByRole('button', { name: 'บันทึก' }))
    expect(toastError).toHaveBeenCalledWith('กรุณาใส่ชื่อเรื่อง (ชื่อแปลหรือต้นฉบับอย่างน้อย 1 ช่อง)')
    expect(api.createStory).not.toHaveBeenCalled()
  })

  test('ตามวันที่ unchecks weekdays; empty dates block save', async () => {
    const { user } = setup(null)
    await user.type(screen.getByLabelText('ชื่อแปล (ไทย)'), 'ชื่อ')
    expect(screen.getByLabelText('จันทร์')).toBeChecked()
    await user.click(screen.getByLabelText('ตามวันที่'))
    expect(screen.getByLabelText('จันทร์')).not.toBeChecked()
    await user.click(screen.getByRole('button', { name: 'บันทึก' }))
    expect(toastError).toHaveBeenCalledWith('ใส่วันที่ของเดือน เช่น 8, 18, 28')
    expect(api.createStory).not.toHaveBeenCalled()
    await user.type(screen.getByPlaceholderText('วันที่ของเดือน เช่น 8, 18, 28'), '28, 8 18 40')
    await user.click(screen.getByRole('button', { name: 'บันทึก' }))
    expect(api.createStory).toHaveBeenCalledWith(
      expect.objectContaining({ days: ['ตามวันที่'], monthDates: [8, 18, 28], monthDatesSince: '2026-12-14', teamId: 't1', personId: null }),
    )
  })

  test('creates with default day จันทร์ and closes', async () => {
    const { user, onClose } = setup(null)
    await user.type(screen.getByLabelText('ชื่อแปล (ไทย)'), 'ชื่อ')
    await user.click(screen.getByRole('button', { name: 'บันทึก' }))
    expect(api.createStory).toHaveBeenCalledWith(expect.objectContaining({ name: 'ชื่อ', days: ['จันทร์'], monthDates: [], monthDatesSince: null }))
    expect(onClose).toHaveBeenCalled()
  })

  test('a rejected create (duplicate code) keeps the dialog open', async () => {
    api.createStory.mockResolvedValueOnce(null)
    const { user, onClose } = setup(null)
    await user.type(screen.getByLabelText('ชื่อแปล (ไทย)'), 'ชื่อ')
    await user.click(screen.getByRole('button', { name: 'บันทึก' }))
    expect(onClose).not.toHaveBeenCalled()
  })

  test('team select appears only with more than one team', () => {
    setup(null)
    expect(screen.queryByLabelText('ทีม')).toBeNull()
  })

  test('changing the person of a story with an own ep asks who clears it; keep-old calls reassignStory', async () => {
    const { user, onClose } = setup(story)
    expect(screen.getByText('แก้ไขเรื่องประจำ')).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('คนทำ'), 'p2')
    await user.click(screen.getByRole('button', { name: 'บันทึก' }))
    expect(screen.getByText('ตอนค้างให้ใครทำ')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'สมชาย ทำต่อ (คนเดิม)' }))
    expect(api.reassignStory).toHaveBeenCalledWith('s1', { personId: 'p2', teamId: 't1', days: ['จันทร์'], keepOldOwnerEps: true })
    expect(onClose).toHaveBeenCalled()
  })

  test('new person takes the eps: keepOldOwnerEps false', async () => {
    const { user } = setup(story)
    await user.selectOptions(screen.getByLabelText('คนทำ'), 'p2')
    await user.click(screen.getByRole('button', { name: 'บันทึก' }))
    await user.click(screen.getByRole('button', { name: 'สมศรี รับไปด้วย' }))
    expect(api.reassignStory).toHaveBeenCalledWith('s1', expect.objectContaining({ keepOldOwnerEps: false }))
  })

  test('cancelling the reassign question aborts the save and returns to the form', async () => {
    const { user, onClose } = setup(story)
    await user.selectOptions(screen.getByLabelText('คนทำ'), 'p2')
    await user.click(screen.getByRole('button', { name: 'บันทึก' }))
    await user.keyboard('{Escape}')
    expect(api.reassignStory).not.toHaveBeenCalled()
    expect(api.updateStory).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
    expect(await screen.findByLabelText('คนทำ')).toHaveValue('p2')
  })

  test('no own ep: person change saves directly through updateStory', async () => {
    const { user } = setup({ ...story, backlog: [] })
    await user.selectOptions(screen.getByLabelText('คนทำ'), 'p2')
    await user.click(screen.getByRole('button', { name: 'บันทึก' }))
    expect(api.updateStory).toHaveBeenCalledWith('s1', expect.objectContaining({ personId: 'p2' }))
    expect(api.reassignStory).not.toHaveBeenCalled()
  })

  test('an owner outside the chosen team shows as unassigned and is saved as unassigned', async () => {
    const { user } = setup({ ...story, personId: 'pX', backlog: [] })
    expect(screen.getByLabelText('คนทำ')).toHaveValue('')
    await user.click(screen.getByRole('button', { name: 'บันทึก' }))
    expect(api.updateStory).toHaveBeenCalledWith('s1', expect.objectContaining({ personId: null }))
  })
})
