import { beforeEach, describe, expect, test, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Me } from '@/features/auth/useMe'
import { PeoplePage } from './PeoplePage'

const meState: { data: Me | undefined } = { data: undefined }
vi.mock('@/features/auth/useMe', () => ({ useMe: () => meState }))

const toastError = vi.fn()
vi.mock('sonner', () => ({ toast: { error: (m: string) => toastError(m), success: vi.fn() } }))

const inserts: { table: string; payload: Record<string, unknown> }[] = []
const updates: Record<string, unknown>[] = []
const deletes: [string, string][] = []
const writeResult = { error: null as { message: string; code?: string } | null }

const peopleRows = [
  { id: 'p1', name: 'สมชาย', user_id: 'u1', deleted_at: null, team_members: [{ role: 'lead', team_id: 't1', teams: { name: 'ทีม1', deleted_at: null } }] },
  { id: 'p3', name: 'สมศรี', user_id: null, deleted_at: null, team_members: [{ role: 'member', team_id: 't1', teams: { name: 'ทีม1', deleted_at: null } }] },
  { id: 'p2', name: 'สมหญิง', user_id: 'u2', deleted_at: null, team_members: [{ role: 'lead', team_id: 't2', teams: { name: 'ทีม2', deleted_at: null } }] },
  { id: 'p5', name: 'หัวหน้าร่วม', user_id: 'u5', deleted_at: null, team_members: [{ role: 'lead', team_id: 't1', teams: { name: 'ทีม1', deleted_at: null } }] },
  { id: 'p9', name: 'คนว่าง', user_id: null, deleted_at: null, team_members: [] },
  {
    id: 'p7', name: 'ผู้ช่วยเอ', user_id: 'u7', deleted_at: null, team_members: [
      { role: 'member', team_id: 't2', teams: { name: 'ทีม2', deleted_at: null } },
      { role: 'helper', team_id: 't1', teams: { name: 'ทีม1', deleted_at: null } },
    ],
  },
]
const teamRows = [
  { id: 't1', name: 'ทีม1', sort: 1, split_rotate: [], split_last: null, deleted_at: null, team_members: [] },
  { id: 't2', name: 'ทีม2', sort: 2, split_rotate: [], split_last: null, deleted_at: null, team_members: [] },
]
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => ({
      select: () => ({
        is: () => ({ order: () => Promise.resolve({ data: table === 'people' ? peopleRows : teamRows, error: null }) }),
      }),
      insert: (payload: Record<string, unknown>) => {
        inserts.push({ table, payload })
        return Promise.resolve(writeResult)
      },
      update: (payload: Record<string, unknown>) => {
        updates.push(payload)
        const filtered = {
          eq: () => filtered,
          then: (a: (v: unknown) => unknown, b?: (e: unknown) => unknown) => Promise.resolve(writeResult).then(a, b),
          select: () => Promise.resolve({ error: writeResult.error, data: writeResult.error ? null : selectData.rows }),
        }
        return filtered
      },
      delete: () => ({
        eq: (_c: string, team: string) => ({
          eq: (_d: string, person: string) => {
            deletes.push([team, person])
            return { select: () => Promise.resolve({ error: writeResult.error, data: writeResult.error ? null : selectData.rows }) }
          },
        }),
      }),
    }),
  },
}))

const selectData = { rows: [{}] as unknown[] }

const base: Me = { userId: 'u1', email: 'a@test.local', isAdmin: false, isBackup: false, person: { id: 'p1', name: 'สมชาย' }, teams: [] }
const admin: Me = { ...base, isAdmin: true }
const lead1: Me = { ...base, teams: [{ teamId: 't1', teamName: 'ทีม1', sort: 1, role: 'lead' }] }

function renderPage() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <PeoplePage />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  toastError.mockClear()
  inserts.length = 0
  updates.length = 0
  deletes.length = 0
  selectData.rows = [{}]
  writeResult.error = null
})

describe('PeoplePage', () => {
  test('creating a person trims the name', async () => {
    meState.data = lead1
    renderPage()
    await screen.findByText('คนว่าง')
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: '+ เพิ่มคน' }))
    await user.type(await screen.findByLabelText('ชื่อ'), ' เหนือ ')
    await user.click(screen.getByRole('button', { name: 'บันทึก' }))
    await waitFor(() => expect(inserts).toEqual([{ table: 'people', payload: { name: 'เหนือ' } }]))
  })

  test('duplicate person name shows the Thai message', async () => {
    meState.data = lead1
    writeResult.error = { message: 'duplicate key', code: '23505' }
    renderPage()
    await screen.findByText('คนว่าง')
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: '+ เพิ่มคน' }))
    await user.type(await screen.findByLabelText('ชื่อ'), 'สมชาย')
    await user.click(screen.getByRole('button', { name: 'บันทึก' }))
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('ชื่อนี้มีอยู่แล้ว'))
  })

  test('lead add-to-team picker excludes people already in a team', async () => {
    meState.data = lead1
    renderPage()
    await screen.findByText('คนว่าง')
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'เพิ่มเข้าทีม' }))
    const picker = await screen.findByLabelText('คน')
    const options = within(picker).getAllByRole('option').map((o) => o.textContent)
    expect(options).toContain('คนว่าง')
    expect(options).not.toContain('สมชาย')
    expect(options).not.toContain('สมศรี')
    expect(options).not.toContain('สมหญิง')
    await user.selectOptions(picker, 'p9')
    await user.click(screen.getByRole('button', { name: 'เพิ่ม' }))
    await waitFor(() => expect(inserts).toEqual([{ table: 'team_members', payload: { team_id: 't1', person_id: 'p9', role: 'member' } }]))
  })

  test('role select is hidden for lead and shown for admin', async () => {
    meState.data = lead1
    const { unmount } = renderPage()
    await screen.findByText('คนว่าง')
    expect(screen.queryByLabelText(/บทบาทของ/)).toBeNull()
    unmount()
    meState.data = admin
    renderPage()
    await screen.findByText('คนว่าง')
    expect(screen.getAllByLabelText(/บทบาทของ/).length).toBe(6)
  })

  test('admin sees move note; lead sees no delete', async () => {
    meState.data = admin
    const { unmount } = renderPage()
    await screen.findByText('คนว่าง')
    expect(screen.getByText('ย้ายทีมแบบพาเรื่องไปด้วยจะมาในช่วงถัดไป')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'ลบคน' })).toHaveLength(1)
    unmount()
    meState.data = lead1
    renderPage()
    await screen.findByText('คนว่าง')
    expect(screen.queryByRole('button', { name: 'ลบคน' })).toBeNull()
  })

  test('lead sees remove only on member rows and own row, not other leads', async () => {
    meState.data = lead1
    renderPage()
    await screen.findByText('คนว่าง')
    expect(screen.getByRole('button', { name: 'เอา สมศรี ออกจากทีม1' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'เอา สมชาย ออกจากทีม1' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'เอา หัวหน้าร่วม ออกจากทีม1' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'เอา สมหญิง ออกจากทีม2' })).toBeNull()
  })

  test('lead sees rename only for people in own team', async () => {
    meState.data = lead1
    renderPage()
    await screen.findByText('คนว่าง')
    const row = (n: string) => screen.getByText(n).closest('tr') as HTMLElement
    expect(within(row('สมศรี')).getByRole('button', { name: 'แก้ชื่อ' })).toBeTruthy()
    expect(within(row('สมหญิง')).queryByRole('button', { name: 'แก้ชื่อ' })).toBeNull()
  })

  test('admin role select offers ผู้ช่วย and changes the role', async () => {
    meState.data = admin
    renderPage()
    await screen.findByText('คนว่าง')
    const select = screen.getByLabelText('บทบาทของ ผู้ช่วยเอ ในทีม1') as HTMLSelectElement
    expect(select.value).toBe('helper')
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['หัวหน้า', 'สมาชิก', 'ผู้ช่วย'])
    await userEvent.setup().selectOptions(screen.getByLabelText('บทบาทของ สมศรี ในทีม1'), 'helper')
    await waitFor(() => expect(updates).toEqual([{ role: 'helper' }]))
    expect(screen.getAllByText('ผู้ช่วย: ติ๊กงานและเคลียร์ตอนค้างของทีมนี้ได้ แต่ไม่มีชื่อเป็นคนทำในทีม').length).toBeGreaterThan(0)
  })

  test('lead sees a ผู้ช่วย badge, may remove the helper, but not rename them', async () => {
    meState.data = lead1
    renderPage()
    await screen.findByText('คนว่าง')
    const row = screen.getByText('ผู้ช่วยเอ').closest('tr') as HTMLElement
    expect(within(row).getByText('ผู้ช่วย')).toBeTruthy()
    expect(within(row).getByRole('button', { name: 'เอา ผู้ช่วยเอ ออกจากทีม1' })).toBeTruthy()
    expect(within(row).queryByRole('button', { name: 'เอา ผู้ช่วยเอ ออกจากทีม2' })).toBeNull()
    expect(within(row).queryByRole('button', { name: 'แก้ชื่อ' })).toBeNull()
  })

  test('lead adds someone as ผู้ช่วย; หัวหน้า is not offered', async () => {
    meState.data = lead1
    renderPage()
    await screen.findByText('คนว่าง')
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'เพิ่มเข้าทีม' }))
    const role = await screen.findByLabelText('บทบาท')
    expect(within(role).getAllByRole('option').map((o) => o.textContent)).toEqual(['สมาชิก', 'ผู้ช่วย'])
    expect(screen.getByText('ผู้ช่วย: ติ๊กงานและเคลียร์ตอนค้างของทีมนี้ได้ แต่ไม่มีชื่อเป็นคนทำในทีม')).toBeTruthy()
    await user.selectOptions(screen.getByLabelText('คน'), 'p9')
    await user.selectOptions(role, 'helper')
    await user.click(screen.getByRole('button', { name: 'เพิ่ม' }))
    await waitFor(() => expect(inserts).toEqual([{ table: 'team_members', payload: { team_id: 't1', person_id: 'p9', role: 'helper' } }]))
  })

  test('admin soft-delete sends deleted_at', async () => {
    meState.data = admin
    renderPage()
    await screen.findByText('คนว่าง')
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'ลบคน' }))
    await user.click(await screen.findByRole('button', { name: 'ยืนยันลบ' }))
    await waitFor(() => expect(updates).toHaveLength(1))
    expect(typeof updates[0].deleted_at).toBe('string')
  })

  test('remove asks for confirmation before deleting', async () => {
    meState.data = lead1
    renderPage()
    await screen.findByText('คนว่าง')
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'เอา สมศรี ออกจากทีม1' }))
    expect(deletes).toHaveLength(0)
    expect(await screen.findByText('เอา สมศรี ออกจากทีม1?')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'เอาออก' }))
    await waitFor(() => expect(deletes).toEqual([['t1', 'p3']]))
  })

  test('remove that RLS filters to zero rows toasts instead of succeeding', async () => {
    meState.data = lead1
    selectData.rows = []
    renderPage()
    await screen.findByText('คนว่าง')
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'เอา สมศรี ออกจากทีม1' }))
    await user.click(await screen.findByRole('button', { name: 'เอาออก' }))
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('เฉพาะแอดมิน'))
  })
})
