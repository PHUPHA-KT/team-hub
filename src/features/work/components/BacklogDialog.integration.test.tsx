import { beforeEach, describe, expect, test, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import type { Story } from '@/features/work/types'
import { UndoProvider } from '@/features/work/undo'
import { BacklogDialog } from './BacklogDialog'
import { ConfirmProvider } from './ConfirmDialog'
import { PromptProvider } from './PromptDialog'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
const api = vi.hoisted(() => ({
  addBacklog: vi.fn(() => Promise.resolve(1)),
  finishBacklog: vi.fn(() => Promise.resolve(true)),
  unfinishBacklog: vi.fn(() => Promise.resolve(true)),
  removeBacklog: vi.fn(() => Promise.resolve(true)),
  clearBacklog: vi.fn(() => Promise.resolve(true)),
  setLastEp: vi.fn(() => Promise.resolve(true)),
}))
vi.mock('@/features/work/api', () => api)

const story: Story = {
  id: 's1', teamId: 't1', personId: 'p1', code: '7-1', name: 'เรื่องหนึ่ง', origName: '', days: ['จันทร์'], monthDates: [], monthDatesSince: null,
  link: '', gdrive: '', lastEp: '11', coinsPerEp: null, dropped: null, pauseUntil: null, note: '', lcCheckedAt: null, lcCheckedBy: null,
  lcFound: false, seasonCheckedAt: null, seasonCheckedBy: null,
  backlog: [{ id: 'e12', ep: '12', epKey: 'n:12', ownerPersonId: null }],
}

// Stateful host: closes only when the dialog really asks to close.
function Host() {
  const [open, setOpen] = useState(true)
  return open ? <BacklogDialog story={story} nameOf={() => ''} onClose={() => setOpen(false)} /> : <p>closed</p>
}

beforeEach(() => vi.clearAllMocks())

function setup() {
  render(
    <UndoProvider>
      <ConfirmProvider>
        <PromptProvider>
          <Host />
        </PromptProvider>
      </ConfirmProvider>
    </UndoProvider>,
  )
  return userEvent.setup()
}

describe('BacklogDialog with real providers', () => {
  test('answering the remove confirm keeps the dialog open', async () => {
    const user = setup()
    await user.click(screen.getByRole('button', { name: 'ลบ (เพิ่มผิด)' }))
    await user.click(screen.getByRole('button', { name: 'ตกลง' }))
    expect(api.removeBacklog).toHaveBeenCalledWith('e12')
    expect(screen.queryByText('closed')).toBeNull()
    expect(screen.getByText('เพิ่มตอนที่ค้าง')).toBeInTheDocument()
  })

  test('cancelling the confirm keeps the dialog open', async () => {
    const user = setup()
    await user.click(screen.getByRole('button', { name: 'ลบ (เพิ่มผิด)' }))
    await user.click(screen.getByRole('button', { name: 'ยกเลิก' }))
    expect(screen.queryByText('closed')).toBeNull()
  })

  test('undo after ✓ keeps the dialog open', async () => {
    const user = setup()
    await user.click(screen.getByTitle('ทำตอนนี้เสร็จแล้ว'))
    await user.click(screen.getByRole('button', { name: 'เลิกทำ' }))
    expect(api.unfinishBacklog).toHaveBeenCalledWith('e12')
    expect(screen.queryByText('closed')).toBeNull()
  })
})
