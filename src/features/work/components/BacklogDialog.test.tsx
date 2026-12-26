import { beforeEach, describe, expect, test, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Story } from '@/features/work/types'
import { UndoProvider } from '@/features/work/undo'
import { BacklogDialog } from './BacklogDialog'
import { BacklogChips } from './BacklogChips'
import { LastEpBadge } from './LastEpBadge'
import { ConfirmProvider } from './ConfirmDialog'
import { PromptProvider } from './PromptDialog'

const toastSuccess = vi.fn()
const toastError = vi.fn()
vi.mock('sonner', () => ({ toast: { success: (m: string) => toastSuccess(m), error: (m: string) => toastError(m) } }))

const api = vi.hoisted(() => ({
  addBacklog: vi.fn(() => Promise.resolve(3)),
  finishBacklog: vi.fn(() => Promise.resolve(true)),
  unfinishBacklog: vi.fn(() => Promise.resolve(true)),
  removeBacklog: vi.fn(() => Promise.resolve(true)),
  clearBacklog: vi.fn(() => Promise.resolve(true)),
  setLastEp: vi.fn(() => Promise.resolve(true)),
}))
vi.mock('@/features/work/api', () => api)

const nameOf = (id: string | null) => ({ p1: 'สมชาย', p2: 'เหนือ' })[id ?? ''] ?? ''

const story: Story = {
  id: 's1', teamId: 't1', personId: 'p1', code: '7-1', name: 'เรื่องหนึ่ง', origName: '', days: ['จันทร์'], monthDates: [], monthDatesSince: null,
  link: '', gdrive: '', lastEp: '11', coinsPerEp: null, dropped: null, pauseUntil: null, note: '', lcCheckedAt: null, lcCheckedBy: null,
  lcFound: false, seasonCheckedAt: null, seasonCheckedBy: null,
  backlog: [{ id: 'e12', ep: '12', epKey: 'n:12', ownerPersonId: null }],
}

function wrap(ui: React.ReactNode) {
  return render(
    <UndoProvider>
      <ConfirmProvider>
        <PromptProvider>{ui}</PromptProvider>
      </ConfirmProvider>
    </UndoProvider>,
  )
}
const open = (s: Story = story) => wrap(<BacklogDialog story={s} nameOf={nameOf} onClose={vi.fn()} />)

beforeEach(() => vi.clearAllMocks())

describe('BacklogDialog', () => {
  test('typing "12 13, พิเศษ" and Enter adds three episodes', async () => {
    const user = userEvent.setup()
    open()
    await user.type(screen.getByLabelText('เพิ่มตอนที่ค้าง'), '12 13, พิเศษ{Enter}')
    expect(api.addBacklog).toHaveBeenCalledWith('s1', ['12', '13', 'พิเศษ'], false)
  })

  test('ตอนพิเศษ adds free episodes, then unticks itself', async () => {
    const user = userEvent.setup()
    open()
    const box = screen.getByRole('checkbox', { name: 'ตอนพิเศษ (ไม่คิดเหรียญ)' })
    await user.click(box)
    await user.type(screen.getByLabelText('เพิ่มตอนที่ค้าง'), 'พิเศษ{Enter}')
    expect(api.addBacklog).toHaveBeenCalledWith('s1', ['พิเศษ'], true)
    expect(box).not.toBeChecked()
  })

  test('typing 0 toasts and makes no call', async () => {
    const user = userEvent.setup()
    open()
    await user.type(screen.getByLabelText('เพิ่มตอนที่ค้าง'), '0')
    await user.click(screen.getByRole('button', { name: 'เพิ่ม' }))
    expect(toastError).toHaveBeenCalledWith('ใส่เลขตอน หรือชื่อตอน เช่น 12, 9.5, พิเศษ')
    expect(api.addBacklog).not.toHaveBeenCalled()
  })

  test('✓ finishes the episode and undo restores it and the previous last episode', async () => {
    const user = userEvent.setup()
    open()
    await user.click(screen.getByTitle('ทำตอนนี้เสร็จแล้ว'))
    expect(api.finishBacklog).toHaveBeenCalledWith('e12')
    expect(screen.getByText('ทำตอน 12 "เรื่องหนึ่ง" แล้ว')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'เลิกทำ' }))
    expect(api.unfinishBacklog).toHaveBeenCalledWith('e12')
    expect(api.setLastEp).toHaveBeenCalledWith('s1', '11')
  })

  test('ลบ (เพิ่มผิด) asks for confirmation, then removes', async () => {
    const user = userEvent.setup()
    open()
    await user.click(screen.getByRole('button', { name: 'ลบ (เพิ่มผิด)' }))
    expect(api.removeBacklog).not.toHaveBeenCalled()
    expect(screen.getByText('ลบตอน 12 ที่เพิ่มผิด? (ไม่นับว่าทำแล้ว)')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'ตกลง' }))
    expect(api.removeBacklog).toHaveBeenCalledWith('e12')
  })

  test('cancelling the remove confirm makes no call', async () => {
    const user = userEvent.setup()
    open()
    await user.click(screen.getByRole('button', { name: 'ลบ (เพิ่มผิด)' }))
    await user.click(screen.getByRole('button', { name: 'ยกเลิก' }))
    expect(api.removeBacklog).not.toHaveBeenCalled()
  })

  test('clear-all confirms, then clears', async () => {
    const user = userEvent.setup()
    open()
    await user.click(screen.getByRole('button', { name: '✓ ทำเสร็จหมดแล้ว — เคลียร์ทุกตอน' }))
    expect(screen.getByText('ทำครบทุกตอนแล้ว เอาตอนที่ค้างออกทั้งหมด?')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'ตกลง' }))
    expect(api.clearBacklog).toHaveBeenCalledWith('s1')
  })

  test('a foreign episode renders under its owner and in the title', () => {
    open({ ...story, backlog: [...story.backlog, { id: 'e9', ep: '9', epKey: 'n:9', ownerPersonId: 'p2' }] })
    expect(screen.getByText('ตอนที่ค้าง — เรื่องหนึ่ง · ตอน 9 ของ เหนือ')).toBeInTheDocument()
    expect(screen.getByText('เหนือต้องเคลียร์')).toBeInTheDocument()
  })

  test('text episode uses quoted confirm; unknown owner falls back', async () => {
    const user = userEvent.setup()
    open({ ...story, backlog: [{ id: 'x', ep: 'พิเศษ', epKey: 's:พิเศษ', ownerPersonId: 'zz' }] })
    expect(screen.getByText('ไม่ระบุคนต้องเคลียร์')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'ลบ (เพิ่มผิด)' }))
    expect(screen.getByText('ลบ "พิเศษ" ที่เพิ่มผิด? (ไม่นับว่าทำแล้ว)')).toBeInTheDocument()
  })

  test('empty state and dropped toast after the last episode is finished', async () => {
    const user = userEvent.setup()
    open({ ...story, dropped: 'lc' })
    await user.click(screen.getByTitle('ทำตอนนี้เสร็จแล้ว'))
    expect(toastSuccess).toHaveBeenCalledWith('เคลียร์ตอนค้างหมดแล้ว — ย้าย "เรื่องหนึ่ง" เข้าดรอป/จบให้เรียบร้อย')
  })

  test('empty backlog shows the celebration text', () => {
    open({ ...story, backlog: [] })
    expect(screen.getByText('ไม่มีตอนค้าง 🎉')).toBeInTheDocument()
  })
})

describe('BacklogChips', () => {
  test('row ✕ finishes with undo; backup sees no ✕', async () => {
    const user = userEvent.setup()
    const { unmount } = wrap(<BacklogChips story={story} nameOf={nameOf} readOnly={false} />)
    expect(screen.getByText('ค้าง 1 ตอน')).toBeInTheDocument()
    await user.click(within(screen.getByTestId('backlog-chips')).getByRole("button", { name: "ทำตอน 12 เสร็จแล้ว" }))
    expect(api.finishBacklog).toHaveBeenCalledWith('e12')
    unmount()
    wrap(<BacklogChips story={story} nameOf={nameOf} readOnly />)
    expect(screen.queryByRole("button", { name: "ทำตอน 12 เสร็จแล้ว" })).toBeNull()
  })

  test('foreign owner row shows owner note', () => {
    wrap(<BacklogChips story={{ ...story, backlog: [{ id: 'e9', ep: '9', epKey: 'n:9', ownerPersonId: 'p2' }] }} nameOf={nameOf} readOnly={false} />)
    expect(screen.getByText('เหนือต้องเคลียร์')).toBeInTheDocument()
  })
})

describe('LastEpBadge', () => {
  test('shows label and prompts to edit', async () => {
    const user = userEvent.setup()
    wrap(<LastEpBadge story={story} readOnly={false} />)
    await user.click(screen.getByRole('button', { name: 'ล่าสุด ตอน 11' }))
    const input = screen.getByRole('textbox')
    await user.clear(input)
    await user.type(input, '24{Enter}')
    expect(api.setLastEp).toHaveBeenCalledWith('s1', '24')
  })

  test('shows ? when unknown, blank clears', async () => {
    const user = userEvent.setup()
    wrap(<LastEpBadge story={{ ...story, lastEp: '5' }} readOnly={false} />)
    await user.click(screen.getByRole('button'))
    await user.clear(screen.getByRole('textbox'))
    await user.keyboard('{Enter}')
    expect(api.setLastEp).toHaveBeenCalledWith('s1', null)
  })

  test('? label when no last episode', () => {
    wrap(<LastEpBadge story={{ ...story, lastEp: null }} readOnly />)
    expect(screen.getByText('ล่าสุด ?')).toBeInTheDocument()
  })
})
