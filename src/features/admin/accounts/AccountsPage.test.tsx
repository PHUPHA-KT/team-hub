import { beforeEach, describe, expect, test, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Me } from '@/features/auth/useMe'
import { AccountsPage } from './AccountsPage'

const meState: { data: Me | undefined } = { data: undefined }
vi.mock('@/features/auth/useMe', () => ({ useMe: () => meState }))

const toastError = vi.fn()
vi.mock('sonner', () => ({ toast: { error: (m: string) => toastError(m), success: vi.fn() } }))

vi.mock('../people/api', () => ({
  usePeople: () => ({
    data: [
      { id: 'p1', name: 'แอดมิน', userLinked: true, teams: [] },
      { id: 'p2', name: 'สมชาย', userLinked: true, teams: [] },
      { id: 'p9', name: 'คนว่าง', userLinked: false, teams: [] },
    ],
    isLoading: false,
    error: null,
  }),
}))

const accountRows = [
  { user_id: 'u1', email: 'admin@test.local', display_name: 'Admin', is_admin: true, is_backup: false, person_id: 'p1', person_name: 'แอดมิน', last_sign_in_at: '2026-12-01T10:00:00Z' },
  { user_id: 'u2', email: 'lead1@test.local', display_name: null, is_admin: false, is_backup: false, person_id: 'p2', person_name: 'สมชาย', last_sign_in_at: null },
  { user_id: 'u3', email: 'new@test.local', display_name: null, is_admin: false, is_backup: false, person_id: null, person_name: null, last_sign_in_at: null },
]

const rpcCalls: [string, Record<string, unknown> | undefined][] = []
const updates: Record<string, unknown>[] = []
const eqs: string[] = []
const state = { rpcError: null as { message: string } | null, updateError: null as { message: string } | null, updateRows: [{}] as unknown[] }

vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: (name: string, args?: Record<string, unknown>) => {
      rpcCalls.push([name, args])
      if (name === 'admin_list_accounts') return Promise.resolve({ data: accountRows, error: null })
      return Promise.resolve({ data: null, error: state.rpcError })
    },
    from: () => ({
      update: (payload: Record<string, unknown>) => ({
        eq: (_c: string, id: string) => {
          eqs.push(id)
          updates.push(payload)
          return { select: () => Promise.resolve({ data: state.updateError ? null : state.updateRows, error: state.updateError }) }
        },
      }),
    }),
  },
}))

const admin: Me = { userId: 'u1', email: 'admin@test.local', isAdmin: true, isBackup: false, person: { id: 'p1', name: 'แอดมิน' }, teams: [] }
const lead: Me = { ...admin, isAdmin: false, teams: [{ teamId: 't1', teamName: 'ทีม1', sort: 1, role: 'lead' }] }

function renderPage() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AccountsPage />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  toastError.mockClear()
  rpcCalls.length = 0
  updates.length = 0
  eqs.length = 0
  state.rpcError = null
  state.updateError = null
  state.updateRows = [{}]
  meState.data = admin
})

describe('AccountsPage', () => {
  test('non-admin sees the admin-only message and no RPC is made', () => {
    meState.data = lead
    renderPage()
    expect(screen.getByText('เฉพาะแอดมิน')).toBeInTheDocument()
    expect(rpcCalls).toHaveLength(0)
  })

  test('admin sees rows, header note, and handles null fields', async () => {
    renderPage()
    expect(await screen.findByText('admin@test.local')).toBeInTheDocument()
    expect(screen.getByText('lead1@test.local')).toBeInTheDocument()
    expect(screen.getByText('เพิ่มบัญชีใหม่: เชิญจาก Supabase Dashboard → Authentication แล้วกลับมาผูกชื่อที่นี่')).toBeInTheDocument()
    expect(screen.getByLabelText('คนที่ผูกกับ new@test.local')).toHaveValue('')
  })

  test('linking an unlinked person calls admin_link_account directly', async () => {
    renderPage()
    await screen.findByText('new@test.local')
    await userEvent.selectOptions(screen.getByLabelText('คนที่ผูกกับ new@test.local'), 'p9')
    await waitFor(() => expect(rpcCalls).toContainEqual(['admin_link_account', { p_user: 'u3', p_person: 'p9' }]))
  })

  test('unlinking sends null person', async () => {
    renderPage()
    await screen.findByText('lead1@test.local')
    await userEvent.selectOptions(screen.getByLabelText('คนที่ผูกกับ lead1@test.local'), '')
    await waitFor(() => expect(rpcCalls).toContainEqual(['admin_link_account', { p_user: 'u2', p_person: null }]))
  })

  test('moving a link from another account asks for confirmation naming the holder', async () => {
    renderPage()
    await screen.findByText('new@test.local')
    await userEvent.selectOptions(screen.getByLabelText('คนที่ผูกกับ new@test.local'), 'p2')
    expect(rpcCalls.filter(([n]) => n === 'admin_link_account')).toHaveLength(0)
    expect(await screen.findByRole('dialog')).toHaveTextContent('lead1@test.local')
    await userEvent.click(screen.getByRole('button', { name: 'ย้ายการผูก' }))
    await waitFor(() => expect(rpcCalls).toContainEqual(['admin_link_account', { p_user: 'u3', p_person: 'p2' }]))
  })

  test('toggling admin updates profiles', async () => {
    renderPage()
    await screen.findByText('lead1@test.local')
    await userEvent.click(screen.getByLabelText('แอดมิน lead1@test.local'))
    await waitFor(() => { expect(updates).toContainEqual({ is_admin: true }); expect(eqs).toEqual(['u2']) })
  })

  test('unticking your own admin flag needs confirmation first', async () => {
    renderPage()
    await screen.findByText('admin@test.local')
    await userEvent.click(screen.getByLabelText('แอดมิน admin@test.local'))
    expect(await screen.findByRole('dialog')).toHaveTextContent('ถอดสิทธิ์แอดมินของตัวเอง? จะเข้าหน้านี้ไม่ได้อีก')
    expect(updates).toHaveLength(0)
    await userEvent.click(screen.getByRole('button', { name: 'ถอดสิทธิ์' }))
    await waitFor(() => expect(updates).toContainEqual({ is_admin: false }))
    expect(eqs).toEqual(['u1'])
  })

  test('cancelling the self-demote confirm changes nothing', async () => {
    renderPage()
    await screen.findByText('admin@test.local')
    await userEvent.click(screen.getByLabelText('แอดมิน admin@test.local'))
    await userEvent.click(await screen.findByRole('button', { name: 'ยกเลิก' }))
    expect(updates).toHaveLength(0)
  })

  test('toggling backup on a member calls admin_set_backup', async () => {
    renderPage()
    await screen.findByText('lead1@test.local')
    await userEvent.click(screen.getByLabelText('สำรอง lead1@test.local'))
    await waitFor(() => expect(rpcCalls).toContainEqual(['admin_set_backup', { p_user: 'u2', p_on: true }]))
    expect(updates).toHaveLength(0)
  })

  test('an admin account has no backup switch', async () => {
    renderPage()
    await screen.findByText('admin@test.local')
    expect(screen.queryByLabelText('สำรอง admin@test.local')).not.toBeInTheDocument()
    expect(screen.getByLabelText('สำรอง lead1@test.local')).toBeInTheDocument()
  })

  test('backup RPC error is toasted', async () => {
    state.rpcError = { message: 'เฉพาะแอดมิน' }
    renderPage()
    await screen.findByText('lead1@test.local')
    await userEvent.click(screen.getByLabelText('สำรอง lead1@test.local'))
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('เฉพาะแอดมิน'))
  })

  test('removing the last admin shows the server error as a toast', async () => {
    state.updateError = { message: 'ต้องมีแอดมินอย่างน้อย 1 คน' }
    renderPage()
    await screen.findByText('admin@test.local')
    await userEvent.click(screen.getByLabelText('แอดมิน admin@test.local'))
    await userEvent.click(await screen.findByRole('button', { name: 'ถอดสิทธิ์' }))
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('ต้องมีแอดมินอย่างน้อย 1 คน'))
  })

  test('a silently filtered flag update is reported as failure', async () => {
    state.updateRows = []
    renderPage()
    await screen.findByText('lead1@test.local')
    await userEvent.click(screen.getByLabelText('แอดมิน lead1@test.local'))
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('แก้ได้เฉพาะแอดมิน'))
  })

  test('link RPC error is toasted', async () => {
    state.rpcError = { message: 'เฉพาะแอดมิน' }
    renderPage()
    await screen.findByText('new@test.local')
    await userEvent.selectOptions(screen.getByLabelText('คนที่ผูกกับ new@test.local'), 'p9')
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('เฉพาะแอดมิน'))
  })
})
