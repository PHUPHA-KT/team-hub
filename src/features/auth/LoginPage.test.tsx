import { beforeEach, expect, test, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from './AuthProvider'
import { LoginPage } from './LoginPage'

const signIn = vi.fn()
vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { signInWithPassword: (...a: unknown[]) => signIn(...a) } },
}))

beforeEach(() => signIn.mockReset())

function renderLogin() {
  return render(
    <AuthProvider initial={{ session: null, loading: false }}>
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    </AuthProvider>,
  )
}

test('shows title and login button', () => {
  renderLogin()
  expect(screen.getByText('Team Hub')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'เข้าสู่ระบบ' })).toBeInTheDocument()
})

test('wrong password shows Thai error', async () => {
  signIn.mockResolvedValue({ data: {}, error: { message: 'Invalid login credentials' } })
  renderLogin()
  await userEvent.type(screen.getByLabelText('อีเมล'), 'a@test.local')
  await userEvent.type(screen.getByLabelText('รหัสผ่าน'), 'wrong')
  await userEvent.click(screen.getByRole('button', { name: 'เข้าสู่ระบบ' }))
  expect(await screen.findByText('อีเมลหรือรหัสผ่านไม่ถูกต้อง')).toBeInTheDocument()
  expect(signIn).toHaveBeenCalledWith({ email: 'a@test.local', password: 'wrong' })
})
