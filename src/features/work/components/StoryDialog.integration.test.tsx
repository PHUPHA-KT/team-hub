import { beforeEach, describe, expect, test, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import type { Story } from '@/features/work/types'
import { UndoProvider } from '@/features/work/undo'
import { ConfirmProvider } from './ConfirmDialog'
import { PromptProvider } from './PromptDialog'
import { StoryDialog } from './StoryDialog'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
const api = vi.hoisted(() => ({
  createStory: vi.fn(() => Promise.resolve('x')),
  updateStory: vi.fn(() => Promise.resolve(true)),
  reassignStory: vi.fn(() => Promise.resolve(true)),
}))
vi.mock('@/features/work/api', () => api)
vi.mock('@/features/money/api', () => ({ recalcStoryCoins: vi.fn(() => Promise.resolve(null)) }))
vi.mock('@/features/auth/useMe', () => ({ useMe: () => ({ data: { isAdmin: false, isBackup: false, teams: [] } }) }))

const team = {
  id: 't1', name: 'ทีม1', sort: 1, splitRotate: [], splitLast: null, splitNext: 0, helpers: [],
  members: [
    { personId: 'p1', name: 'สมชาย', role: 'lead' as const },
    { personId: 'p2', name: 'สมศรี', role: 'member' as const },
  ],
}
const story: Story = {
  id: 's1', teamId: 't1', personId: 'p1', code: '7-1', name: 'เรื่องหนึ่ง', origName: '', days: ['จันทร์'], monthDates: [], monthDatesSince: null,
  link: '', gdrive: '', lastEp: null, coinsPerEp: null, dropped: null, pauseUntil: null, note: '', lcCheckedAt: null, lcCheckedBy: null,
  lcFound: false, seasonCheckedAt: null, seasonCheckedBy: null,
  backlog: [{ id: 'e1', ep: '12', epKey: 'n:12', ownerPersonId: null }],
}

function Host() {
  const [open, setOpen] = useState(true)
  return open ? <StoryDialog story={story} teams={[team]} defaultTeamId="t1" onClose={() => setOpen(false)} /> : <p>closed</p>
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

describe('StoryDialog → ReassignDialog with real providers', () => {
  test('choose keeps old owner: saved and the dialog closes', async () => {
    const user = setup()
    await user.selectOptions(screen.getByLabelText('คนทำ'), 'p2')
    await user.click(screen.getByRole('button', { name: 'บันทึก' }))
    expect(screen.queryByText('closed')).toBeNull()
    await user.click(await screen.findByRole('button', { name: 'สมชาย ทำต่อ (คนเดิม)' }))
    expect(api.reassignStory).toHaveBeenCalledWith('s1', expect.objectContaining({ personId: 'p2', keepOldOwnerEps: true }))
    expect(await screen.findByText('closed')).toBeInTheDocument()
  })

  test('cancelling the question keeps the edit dialog (and its edits) open', async () => {
    const user = setup()
    await user.selectOptions(screen.getByLabelText('คนทำ'), 'p2')
    await user.click(screen.getByRole('button', { name: 'บันทึก' }))
    await user.click(await screen.findByRole('button', { name: 'ยกเลิก' }))
    expect(api.reassignStory).not.toHaveBeenCalled()
    expect(screen.queryByText('closed')).toBeNull()
    expect(await screen.findByLabelText('คนทำ')).toHaveValue('p2')
  })
})
