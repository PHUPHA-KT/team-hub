import { beforeEach, describe, expect, test, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { AuthProvider } from '@/features/auth/AuthProvider'
import type { Me } from '@/features/auth/useMe'
import { AppShell } from './AppShell'

const meState: { data: Me | undefined; isLoading: boolean; error: Error | null } = {
  data: undefined,
  isLoading: false,
  error: null,
}

vi.mock('@/features/auth/useMe', () => ({ useMe: () => meState }))
vi.mock('@/features/work/realtime', () => ({ useWorkRealtime: () => undefined }))
vi.mock('./usePrefs', () => ({
  usePrefs: () => ({
    prefs: { theme: 'dark', viewTeamId: null, autoToday: false },
    setPrefs: vi.fn().mockResolvedValue(undefined),
  }),
}))
vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { signOut: vi.fn().mockResolvedValue({}) },
    from: () => ({
      select: () => ({ is: () => ({ order: () => Promise.resolve({ data: [], error: null }) }) }),
    }),
  },
}))

const session = { user: { id: 'u1', email: 'a@test.local' } } as unknown as Session

const base: Me = { userId: 'u1', email: 'a@test.local', isAdmin: false, isBackup: false, person: null, teams: [] }
const member: Me = {
  ...base,
  person: { id: 'p1', name: 'สมชาย' },
  teams: [{ teamId: 't1', teamName: 'ทีม1', sort: 1, role: 'member' }],
}
const lead: Me = { ...member, teams: [{ teamId: 't1', teamName: 'ทีม1', sort: 1, role: 'lead' }] }

function renderShell(s: Session | null) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <AuthProvider initial={{ session: s, loading: false }}>
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route path="/login" element={<div>หน้าเข้าสู่ระบบ</div>} />
            <Route element={<AppShell />}>
              <Route index element={<div>หน้าวันนี้</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  meState.data = undefined
  meState.isLoading = false
  meState.error = null
})

describe('AppShell', () => {
  test('member sees work items but not money/back office', () => {
    meState.data = member
    renderShell(session)
    expect(screen.getByText('📋 งานประจำ')).toBeInTheDocument()
    expect(screen.queryByText('💸 ค่าใช้จ่าย')).not.toBeInTheDocument()
    expect(screen.queryByText('⚙ หลังบ้าน')).not.toBeInTheDocument()
    expect(screen.getByText('หน้าวันนี้')).toBeInTheDocument()
  })

  test('lead sees money and back office', () => {
    meState.data = lead
    renderShell(session)
    expect(screen.getByText('💸 ค่าใช้จ่าย')).toBeInTheDocument()
    expect(screen.getByText('⚙ หลังบ้าน')).toBeInTheDocument()
  })

  test('unlinked account sees waiting screen, no sidebar', () => {
    meState.data = base
    renderShell(session)
    expect(screen.getByText('รอแอดมินผูกบัญชีกับชื่อของคุณ')).toBeInTheDocument()
    expect(screen.getByText('a@test.local')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'ออกจากระบบ' })).toBeInTheDocument()
    expect(screen.queryByText('📋 งานประจำ')).not.toBeInTheDocument()
  })

  test('no session redirects to login', () => {
    renderShell(null)
    expect(screen.getByText('หน้าเข้าสู่ระบบ')).toBeInTheDocument()
  })
})
