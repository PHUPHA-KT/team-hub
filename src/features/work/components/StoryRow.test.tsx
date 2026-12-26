import { describe, expect, test, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { Me } from '@/features/auth/useMe'
import type { Story } from '@/features/work/types'
import { UndoProvider } from '@/features/work/undo'
import { PromptProvider } from './PromptDialog'
import { StoryRow } from './StoryRow'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/features/work/api', () => ({ setStatus: vi.fn(), setStoryLinks: vi.fn(), setLastEp: vi.fn() }))

const story: Story = {
  id: 's1', teamId: 't1', personId: 'p1', code: '7-1', name: 'เรื่องหนึ่ง', origName: '', days: ['จันทร์'], monthDates: [], monthDatesSince: null,
  link: '', gdrive: '', lastEp: null, coinsPerEp: null, dropped: null, pauseUntil: null, note: '', lcCheckedAt: null, lcCheckedBy: null,
  lcFound: false, seasonCheckedAt: null, seasonCheckedBy: null, backlog: [],
}
const me = (o: Partial<Me>): Me => ({ userId: 'u', email: 'a@test.local', isAdmin: false, isBackup: false, person: { id: 'p9', name: 'x' }, teams: [], ...o })

function renderRow(m: Me) {
  render(
    <UndoProvider><PromptProvider>
      <StoryRow story={story} rowDay="จันทร์" statuses={{}} me={m} canLead={false} />
    </PromptProvider></UndoProvider>,
  )
}

describe('StoryRow read-only gating', () => {
  test('lead of ANOTHER team sees disabled controls', () => {
    renderRow(me({ teams: [{ teamId: 't2', teamName: 'ทีม2', sort: 2, role: 'lead' }] }))
    expect(screen.getByRole('button', { name: '＋ ลิงก์' })).toBeDisabled()
  })
  test('member of the story team has enabled controls', () => {
    renderRow(me({ teams: [{ teamId: 't1', teamName: 'ทีม1', sort: 1, role: 'member' }] }))
    expect(screen.getByRole('button', { name: '＋ ลิงก์' })).toBeEnabled()
  })
  test('admin has enabled controls', () => {
    renderRow(me({ isAdmin: true }))
    expect(screen.getByRole('button', { name: '＋ ลิงก์' })).toBeEnabled()
  })
  test('backup is disabled even as admin-less member of the team', () => {
    renderRow(me({ isBackup: true, teams: [{ teamId: 't1', teamName: 'ทีม1', sort: 1, role: 'member' }] }))
    expect(screen.getByRole('button', { name: '＋ ลิงก์' })).toBeDisabled()
  })
})
