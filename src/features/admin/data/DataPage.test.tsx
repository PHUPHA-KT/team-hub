import { beforeEach, describe, expect, test, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Me } from '@/features/auth/useMe'
import { DataPage } from './DataPage'

const meState: { data: Me | undefined } = { data: undefined }
vi.mock('@/features/auth/useMe', () => ({ useMe: () => meState }))

const dumpAll = vi.fn()
vi.mock('@/lib/backup/dump', () => ({ dumpAll: (c: unknown) => dumpAll(c) }))
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

const tables: { backupAt: string | null; appState: { key: string; value: unknown }[] } = { backupAt: null, appState: [] }
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (t: string) => ({
      select: () =>
        t === 'backup_status'
          ? { maybeSingle: () => Promise.resolve({ data: tables.backupAt ? { at: tables.backupAt, counts: { stories: 12 } } : null, error: null }) }
          : { in: () => Promise.resolve({ data: tables.appState, error: null }) },
    }),
  },
}))

const admin: Me = { userId: 'u1', email: 'a@test.local', isAdmin: true, isBackup: false, person: null, teams: [] }
const lead: Me = { ...admin, isAdmin: false, teams: [{ teamId: 't1', teamName: 'ทีม1', sort: 1, role: 'lead' }] }

function renderPage() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/admin/data']}>
        <Routes>
          <Route path="/admin/data" element={<DataPage />} />
          <Route path="/" element={<p>หน้าแรก</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  tables.backupAt = null
  tables.appState = []
  dumpAll.mockReset()
  meState.data = admin
})

describe('DataPage', () => {
  test('a lead is redirected away', () => {
    meState.data = lead
    renderPage()
    expect(screen.getByText('หน้าแรก')).toBeInTheDocument()
  })

  test('shows never-backed-up when there is no status', async () => {
    renderPage()
    expect(await screen.findByText('ยังไม่เคย backup')).toBeInTheDocument()
  })

  test('admin sees backup counts and the cutover date', async () => {
    tables.backupAt = '2026-12-19T05:00:00Z'
    tables.appState = [
      { key: 'last_import', value: { at: '2026-12-18T05:00:00Z', final: true, counts: { stories: 7 } } },
      { key: 'cutover_done', value: { at: '2026-12-18T05:00:00Z' } },
    ]
    renderPage()
    expect(await screen.findByText('12')).toBeInTheDocument()
    expect(await screen.findByText(/สลับเว็บแล้วเมื่อ 18 ธ.ค. 12:00/)).toBeInTheDocument()
    expect(screen.getByText(/รอบจริง/)).toBeInTheDocument()
  })

  test('says the export leaves out other users prefs', async () => {
    renderPage()
    expect(await screen.findByText(/ไม่รวมค่าตั้งส่วนตัวของคนอื่น \(user_prefs\)/)).toBeInTheDocument()
  })

  test('export button dumps everything and creates one download', async () => {
    dumpAll.mockResolvedValue({ backed_up_at: 'x', tables: {} })
    const create = vi.fn(() => 'blob:x')
    const revoke = vi.fn()
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'ดาวน์โหลด JSON ทั้งหมด' }))
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1))
    expect(dumpAll).toHaveBeenCalledTimes(1)
    expect(click).toHaveBeenCalledTimes(1)
    click.mockRestore()
  })
})
