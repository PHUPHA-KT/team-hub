import { describe, expect, test, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Me } from '@/features/auth/useMe'
import { TopBar } from './TopBar'

vi.mock('./usePrefs', () => ({
  usePrefs: () => ({ prefs: { theme: 'dark', viewTeamId: null, autoToday: false }, setPrefs: vi.fn().mockResolvedValue(undefined) }),
}))
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { signOut: vi.fn() } } }))

const me: Me = { userId: 'u', email: 'a@test.local', isAdmin: false, isBackup: false, person: null, teams: [] }

function Loc() {
  const l = useLocation()
  return <div data-testid="loc">{l.pathname + l.search}</div>
}

function setup() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/']}>
        <TopBar me={me} />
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
