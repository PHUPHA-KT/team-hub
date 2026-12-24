import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Me } from '@/features/auth/useMe'
import { ConfirmProvider } from '@/features/work/components/ConfirmDialog'
import type { TeamLedger } from './api'
import { LedgerPage } from './LedgerPage'
import { parseSummary } from './summary'

const base = { userId: 'u', email: 'a@b.c', isBackup: false, person: { id: 'p', name: 'ก' } }
const lead: Me = { ...base, isAdmin: false, teams: [{ teamId: 't1', teamName: 'ทีม1', sort: 1, role: 'lead' }] }
const admin: Me = { ...base, isAdmin: true, teams: [] }
const st: { me: Me; ledgers: TeamLedger[] } = { me: lead, ledgers: [] }
vi.mock('@/features/auth/useMe', () => ({ useMe: () => ({ data: st.me }) }))
vi.mock('@/features/admin/teams/api', () => ({ useTeams: () => ({ data: [{ id: 't1', name: 'ทีม1' }, { id: 't2', name: 'ทีม 2' }] }) }))
vi.mock('./template', () => ({ TEMPLATE_COPY_URL: 'https://docs.google.com/spreadsheets/d/x/copy' }))
const api = vi.hoisted(() => ({ newLedgerKey: vi.fn(() => Promise.resolve('abc123')), unlinkLedger: vi.fn(() => Promise.resolve(true)) }))
vi.mock('./api', () => ({ ...api, useTeamLedgers: () => ({ data: st.ledgers, isPending: false, error: null }) }))

const round = (name: string, income: number) => ({
  name, sites: [income], income, facebook: 0, tiktok: 0, clips: 0, other: 0, fixed: 0, episodes: 0, expense: 50, net: income - 50, each: (income - 50) / 2,
  warning: '', stories: [{ name: 'เรื่องเอ', total: income }],
})
const linked = (): TeamLedger => ({
  teamId: 't1', sheetUrl: 'https://docs.google.com/spreadsheets/d/abc/edit', syncedAt: '2026-12-24T08:00:00Z',
  summary: parseSummary({
    v: 1, team: 'ทีม1', sharers: 2, current: '25-01-2570', sites: ['เว็บเอ'], rounds: [round('25-12-2569', 200), round('25-01-2570', 40)],
    people: [{ name: 'สมชาย', carried: 0, share: 70, refund: 0, paid: 0, left: 70 }],
  }),
})
const show = () => render(<ConfirmProvider><LedgerPage /></ConfirmProvider>)

beforeEach(() => {
  vi.clearAllMocks()
  st.me = lead
  st.ledgers = []
})

describe('LedgerPage', () => {
  it('walks a lead through linking a new sheet', async () => {
    const { rerender } = show()
    expect(screen.getByRole('link', { name: /สร้างชีตบัญชีทีม/ })).toHaveAttribute('href', 'https://docs.google.com/spreadsheets/d/x/copy')
    expect(screen.queryByRole('group', { name: 'เลือกทีม' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'สร้างรหัสเชื่อม' }))
    expect(api.newLedgerKey).toHaveBeenCalledWith('t1')
    expect(await screen.findByTestId('ledger-key')).toHaveTextContent('abc123')
    // The sheet's first send ends the setup.
    st.ledgers = [linked()]
    rerender(<ConfirmProvider><LedgerPage /></ConfirmProvider>)
    expect(screen.queryByTestId('ledger-key')).toBeNull()
  })
  it('shows the current round and switches rounds', async () => {
    st.ledgers = [linked()]
    show()
    expect(screen.getByRole('link', { name: /เปิดชีตบัญชี/ })).toHaveAttribute('href', 'https://docs.google.com/spreadsheets/d/abc/edit')
    expect(screen.getByText('ยอดของแต่ละคน (สะสมทุกรอบ)')).toBeInTheDocument()
    expect(within(screen.getByRole('table', { name: 'ยอดของแต่ละคน' })).getByText('สมชาย')).toBeInTheDocument()
    expect(within(screen.getByRole('table', { name: 'รายได้แต่ละเรื่อง' })).getByText('฿40.00')).toBeInTheDocument()
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'รอบ' }), '25-12-2569')
    expect(within(screen.getByRole('table', { name: 'รายได้แต่ละเรื่อง' })).getByText('฿200.00')).toBeInTheDocument()
  })
  it('asks before replacing the key of a sheet in use', async () => {
    st.ledgers = [linked()]
    show()
    await userEvent.click(screen.getByRole('button', { name: 'เปลี่ยนรหัสเชื่อม' }))
    expect(await screen.findByText(/จะหยุดส่งยอด/)).toBeInTheDocument()
    expect(api.newLedgerKey).not.toHaveBeenCalled()
  })
  it('hides managing from a backup account and lets an admin pick a team', async () => {
    st.me = { ...admin, isBackup: true }
    st.ledgers = [linked()]
    show()
    expect(screen.queryByRole('button', { name: 'เลิกเชื่อม' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'ทีม 2' }))
    expect(screen.getByText('ทีมนี้ยังไม่ได้เชื่อมชีต')).toBeInTheDocument()
  })
  it('does not crash on an unknown summary format', () => {
    st.ledgers = [{ ...linked(), summary: parseSummary({ v: 9 }) }]
    show()
    expect(screen.getByText(/อ่านข้อมูลจากชีตไม่ได้/)).toBeInTheDocument()
  })
})
