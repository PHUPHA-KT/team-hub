import { beforeEach, describe, expect, test, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Story } from '@/features/work/types'
import { DropPicker } from './DropPicker'
import { PauseDialog } from './PauseDialog'
import { StoryMenu } from './StoryMenu'

const toastError = vi.fn()
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: (m: string) => toastError(m) } }))
vi.mock('@/lib/work/time', async (orig) => ({
  ...(await orig<typeof import('@/lib/work/time')>()),
  workDay: () => ({ ymd: '2026-12-14', weekdayIndex: 6, weekday: 'อาทิตย์' }),
}))

const story: Story = {
  id: 's1', teamId: 't1', personId: 'p1', code: '7-1', name: 'เรื่องหนึ่ง', origName: '', days: ['จันทร์'], monthDates: [], monthDatesSince: null,
  link: '', gdrive: '', lastEp: null, coinsPerEp: null, dropped: null, pauseUntil: null, note: '', lcCheckedAt: null, lcCheckedBy: null,
  lcFound: false, seasonCheckedAt: null, seasonCheckedBy: null, backlog: [],
}

beforeEach(() => vi.clearAllMocks())

const handlers = () => ({ onEdit: vi.fn(), onDrop: vi.fn(), onUndrop: vi.fn(), onPause: vi.fn(), onUnpause: vi.fn(), onHistory: vi.fn(), onDelete: vi.fn(), onClose: vi.fn() })

describe('StoryMenu', () => {
  test('normal story offers drop and pause; items fire handlers', async () => {
    const h = handlers()
    render(<StoryMenu story={story} {...h} />)
    const user = userEvent.setup()
    expect(screen.getByRole('button', { name: '⏏ ดรอปเรื่อง…' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '⏸ พักชั่วคราว…' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '🕘 ประวัติ' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '🗑 ลบเรื่อง' }))
    expect(h.onDelete).toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: '✎ แก้ไข' }))
    expect(h.onEdit).toHaveBeenCalled()
  })

  test('pending-drop and paused stories show the reverse items', () => {
    render(<StoryMenu story={{ ...story, dropped: 'lc', pauseUntil: '2099-01-01' }} {...handlers()} />)
    expect(screen.getByRole('button', { name: '↩ ยกเลิกการรอดรอป' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '▶ ยกเลิกพัก (กลับมาแล้ว)' })).toBeInTheDocument()
  })
})

describe('DropPicker', () => {
  test('LC (ถูกลิขสิทธิ์) picks lc', async () => {
    const onPick = vi.fn()
    render(<DropPicker story={story} mode="drop" onPick={onPick} onClose={vi.fn()} />)
    await userEvent.setup().click(screen.getByRole('button', { name: /LC \(ถูกลิขสิทธิ์\)/ }))
    expect(onPick).toHaveBeenCalledWith('lc')
  })

  test('drop order is ended, finished, lc, hiatus; change order is ended, lc, hiatus, finished and marks the current', () => {
    const { unmount } = render(<DropPicker story={story} mode="drop" onPick={vi.fn()} onClose={vi.fn()} />)
    const labels = ['จบซีซั่น', 'จบแล้ว', 'LC (ถูกลิขสิทธิ์)', 'งดไม่มีกำหนด']
    const order = () => screen.getAllByRole('button').flatMap((b) => labels.filter((l) => (b.textContent ?? '').startsWith(l)))
    expect(order()).toEqual(['จบซีซั่น', 'จบแล้ว', 'LC (ถูกลิขสิทธิ์)', 'งดไม่มีกำหนด'])
    unmount()
    render(<DropPicker story={{ ...story, dropped: 'lc' }} mode="change" onPick={vi.fn()} onClose={vi.fn()} />)
    expect(screen.getByText('เปลี่ยนเหตุผลดรอป')).toBeInTheDocument()
    expect(order()).toEqual(['จบซีซั่น', 'LC (ถูกลิขสิทธิ์)', 'งดไม่มีกำหนด', 'จบแล้ว'])
    expect(screen.getByText(/\(ปัจจุบัน\)/)).toBeInTheDocument()
  })
})

describe('PauseDialog', () => {
  test('+2 สัปดาห์ sends effective today + 14', async () => {
    const onSave = vi.fn()
    render(<PauseDialog story={story} onSave={onSave} onClose={vi.fn()} />)
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: '+2 สัปดาห์' }))
    await user.click(screen.getByRole('button', { name: 'พัก' }))
    expect(onSave).toHaveBeenCalledWith('2026-12-28')
  })

  test('defaults to +7 days, min is tomorrow, and a past date is rejected', async () => {
    const onSave = vi.fn()
    render(<PauseDialog story={story} onSave={onSave} onClose={vi.fn()} />)
    const input = screen.getByLabelText('กลับมาลงวันที่')
    expect(input).toHaveValue('2026-12-21')
    expect(input).toHaveAttribute('min', '2026-12-15')
    const user = userEvent.setup()
    await user.clear(input)
    await user.click(screen.getByRole('button', { name: 'พัก' }))
    expect(toastError).toHaveBeenCalledWith('เลือกวันที่กลับมาลง (หลังวันนี้)')
    expect(onSave).not.toHaveBeenCalled()
  })
})
