import { describe, expect, test, vi, beforeEach, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Me } from '@/features/auth/useMe'
import { TopBar } from './TopBar'

vi.mock('./usePrefs', () => ({
  usePrefs: () => ({ prefs: { theme: 'dark', viewTeamId: null, autoToday: false }, setPrefs: vi.fn().mockResolvedValue(undefined) }),
}))
const backupRow: { at: string | null } = { at: null }
vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { signOut: vi.fn() },
    from: () => ({
      select: () => ({
        maybeSingle: () => Promise.resolve({ data: backupRow.at ? { at: backupRow.at, counts: {} } : null, error: null }),
      }),
    }),
  },
}))

const me: Me = { userId: 'u', email: 'a@test.local', isAdmin: false, isBackup: false, person: null, teams: [] }

function Loc() {
  const l = useLocation()
  return <div data-testid="loc">{l.pathname + l.search}</div>
}

function setup(who: Me = me) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/']}>
        <TopBar me={who} />
        <Loc />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return userEvent.setup()
}

describe('TopBar search', () => {
  test('Enter navigates to /all?q=<text>', async () => {
    const user = setup()
    await user.type(screen.getByLabelText('ค้นหา'), '7-1{Enter}')
    expect(screen.getByTestId('loc').textContent).toBe('/all?q=7-1')
    expect((screen.getByLabelText('ค้นหา') as HTMLInputElement).value).toBe('')
  })

  test('empty Enter does nothing', async () => {
    const user = setup()
    await user.type(screen.getByLabelText('ค้นหา'), '{Enter}')
    expect(screen.getByTestId('loc').textContent).toBe('/')
  })
})

describe('TopBar backup chip', () => {
  const NOW = new Date('2026-12-20T05:00:00Z')
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(NOW) })
  afterEach(() => { vi.useRealTimers(); backupRow.at = null })

  test('shows the warning when the last backup is 40 h old', async () => {
    backupRow.at = new Date(NOW.getTime() - 40 * 3600e3).toISOString()
    setup()
    expect(await screen.findByText('backup ล่าสุด 40 ชม.ก่อน')).toBeInTheDocument()
  })

  test('hides the chip when the backup is 2 h old', async () => {
    backupRow.at = new Date(NOW.getTime() - 2 * 3600e3).toISOString()
    setup()
    await new Promise((r) => setTimeout(r, 50))
    expect(screen.queryByText(/backup ล่าสุด/)).not.toBeInTheDocument()
  })
})

describe('TopBar team picker', () => {
  test('a person in two teams gets ทุกทีม and the helper team is labelled', () => {
    setup({
      ...me,
      teams: [
        { teamId: 't2', teamName: 'ทีม 2', role: 'lead' },
        { teamId: 't1', teamName: 'ทีม1', role: 'helper' },
      ],
    } as Me)
    const opts = [...(screen.getByLabelText('ทีม') as HTMLSelectElement).options].map((o) => o.text)
    expect(opts).toEqual(['ทุกทีม', 'ทีม 2', 'ทีม1 (ผู้ช่วย)'])
  })
  test('a person in one team has no ทุกทีม option', () => {
    setup({ ...me, teams: [{ teamId: 't1', teamName: 'ทีม1', role: 'member' }] } as Me)
    const opts = [...(screen.getByLabelText('ทีม') as HTMLSelectElement).options].map((o) => o.text)
    expect(opts).toEqual(['ทีม1'])
  })
})
