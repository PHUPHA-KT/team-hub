import { beforeEach, describe, expect, test, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Me } from '@/features/auth/useMe'
import { TeamsPage } from './TeamsPage'

const meState: { data: Me | undefined } = { data: undefined }
vi.mock('@/features/auth/useMe', () => ({ useMe: () => meState }))

const toastError = vi.fn()
vi.mock('sonner', () => ({ toast: { error: (m: string) => toastError(m), success: vi.fn() } }))

const updatePayloads: Record<string, unknown>[] = []
const updateResult = { error: null as { message: string } | null }
const teamRows = [
  {
    id: 't1', name: 'ทีม1', sort: 1, split_rotate: [], split_last: null, deleted_at: null,
    team_members: [
      { role: 'lead', person_id: 'p1', people: { id: 'p1', name: 'สมชาย', deleted_at: null } },
      { role: 'member', person_id: 'p3', people: { id: 'p3', name: 'สมศรี', deleted_at: null } },
      { role: 'helper', person_id: 'p7', people: { id: 'p7', name: 'ผู้ช่วยเอ', deleted_at: null } },
    ],
  },
  {
    id: 't2', name: 'ทีม2', sort: 2, split_rotate: [], split_last: null, deleted_at: null,
    team_members: [{ role: 'lead', person_id: 'p2', people: { id: 'p2', name: 'สมหญิง', deleted_at: null } }],
  },
]
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({ is: () => ({ order: () => Promise.resolve({ data: teamRows, error: null }) }) }),
      update: (p: Record<string, unknown>) => ({ eq: () => {
        updatePayloads.push(p)
        return Promise.resolve(updateResult)
      } }),
      insert: () => Promise.resolve(updateResult),
    }),
  },
}))

const base: Me = { userId: 'u1', email: 'a@test.local', isAdmin: false, isBackup: false, person: { id: 'p1', name: 'สมชาย' }, teams: [] }
const admin: Me = { ...base, isAdmin: true }
const lead1: Me = { ...base, teams: [{ teamId: 't1', teamName: 'ทีม1', sort: 1, role: 'lead' }] }

function renderPage() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <TeamsPage />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  toastError.mockClear()
  updatePayloads.length = 0
  updateResult.error = null
})

describe('TeamsPage', () => {
  test('helpers are listed with a ผู้ช่วย badge and are not counted or ordered as members', async () => {
    meState.data = lead1
    renderPage()
    await screen.findByText('ทีม2')
    const row = screen.getByText('ทีม1').closest('tr') as HTMLElement
    expect(row.textContent).toContain('ผู้ช่วยเอ')
    expect(row.querySelectorAll('td')[1].textContent).toBe('2')
    expect(screen.getAllByText('ผู้ช่วย').length).toBeGreaterThan(0)
    await userEvent.setup().click(screen.getByRole('button', { name: 'แก้ไข' }))
    const last = await screen.findByLabelText('คนสุดท้ายคงที่')
    expect(last.textContent).not.toContain('ผู้ช่วยเอ')
  })

  test('lead sees edit only for own team and no add button', async () => {
    meState.data = lead1
    renderPage()
    await screen.findByText('ทีม2')
    expect(screen.getAllByRole('button', { name: 'แก้ไข' })).toHaveLength(1)
    expect(screen.queryByRole('button', { name: '+ เพิ่มทีม' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'ลบ' })).toBeNull()
  })

  test('admin sees add, edit and delete', async () => {
    meState.data = admin
    renderPage()
    await screen.findByText('ทีม2')
    expect(screen.getByRole('button', { name: '+ เพิ่มทีม' })).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'แก้ไข' })).toHaveLength(2)
    expect(screen.getAllByRole('button', { name: 'ลบ' })).toHaveLength(2)
  })

  test('delete guard message is shown as a toast', async () => {
    meState.data = admin
    updateResult.error = { message: 'ทีมนี้ยังมีสมาชิก ย้ายหรือเอาออกก่อน' }
    renderPage()
    await screen.findByText('ทีม1')
    const user = userEvent.setup()
    await user.click(screen.getAllByRole('button', { name: 'ลบ' })[0])
    await user.click(await screen.findByRole('button', { name: 'ยืนยันลบ' }))
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('ทีมนี้ยังมีสมาชิก ย้ายหรือเอาออกก่อน'))
  })

  test('duplicate name shows the Thai message', async () => {
    meState.data = admin
    updateResult.error = { message: 'duplicate key value', code: '23505' } as { message: string }
    renderPage()
    await screen.findByText('ทีม1')
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: '+ เพิ่มทีม' }))
    await user.type(await screen.findByLabelText('ชื่อทีม'), 'ทีม1')
    await user.click(screen.getByRole('button', { name: 'บันทึก' }))
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('ชื่อนี้มีอยู่แล้ว'))
  })

  test('fixed-last member is excluded from split_rotate', async () => {
    meState.data = lead1
    renderPage()
    await screen.findByText('ทีม2')
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'แก้ไข' }))
    await user.selectOptions(await screen.findByLabelText('คนสุดท้ายคงที่'), 'p3')
    expect(screen.queryByRole('button', { name: 'เลื่อน สมศรี ขึ้น' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'บันทึก' }))
    await waitFor(() => expect(updatePayloads).toHaveLength(1))
    expect(updatePayloads[0].split_last).toBe('p3')
    expect(updatePayloads[0].split_rotate).toEqual(['p1'])
  })
})
