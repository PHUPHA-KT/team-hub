import { beforeEach, describe, expect, test, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { meOf, team1 } from '@/features/newstory/fixtures'
import { ScheduleDialog } from './ScheduleDialog'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/features/auth/useMe', () => ({ useMe: () => ({ data: meOf({ role: 'lead' }) }) }))
vi.mock('@/features/shell/usePrefs', () => ({ usePrefs: () => ({ prefs: { viewTeamId: 't1' } }) }))
const teamsState = vi.hoisted(() => ({ data: [] as unknown[] }))
vi.mock('@/features/admin/teams/api', () => ({ useTeams: () => teamsState }))
vi.mock('@/features/admin/people/api', () => ({ usePeople: () => ({ data: [] }) }))
const api = vi.hoisted(() => ({
  createSchedule: vi.fn((..._a: unknown[]) => Promise.resolve('s1' as string | null)),
  updateSchedule: vi.fn((..._a: unknown[]) => Promise.resolve(true)),
  codeConflicts: vi.fn((..._a: unknown[]) => Promise.resolve([] as unknown[])),
  saveTeamNote: vi.fn(),
  useTeamNote: () => ({ data: '' }),
}))
vi.mock('@/features/newstory/api', () => api)

beforeEach(() => {
  vi.clearAllMocks()
  teamsState.data = []
})

describe('ScheduleDialog', () => {
  test('teams that arrive after mount supply the default team instead of saving as no-team', async () => {
    const { rerender } = render(<ScheduleDialog entry={null} onClose={vi.fn()} />)
    teamsState.data = [team1]
    rerender(<ScheduleDialog entry={null} onClose={vi.fn()} />)
    await userEvent.type(screen.getByLabelText('รหัส/ชื่อเรื่อง'), '18-40-ใหม่')
    await userEvent.click(screen.getByRole('button', { name: 'บันทึก' }))
    expect(api.createSchedule).toHaveBeenCalledWith(expect.objectContaining({ teamId: 't1' }))
  })

  test('an explicit no-team choice is still saved as no team', async () => {
    teamsState.data = [team1]
    meOf({ role: 'lead' })
    render(<ScheduleDialog entry={null} onClose={vi.fn()} />)
    await userEvent.selectOptions(screen.getByLabelText('ทีม'), '')
    await userEvent.type(screen.getByLabelText('รหัส/ชื่อเรื่อง'), '18-41')
    await userEvent.click(screen.getByRole('button', { name: 'บันทึก' }))
    expect(api.createSchedule).toHaveBeenCalledWith(expect.objectContaining({ teamId: null }))
  })
})
