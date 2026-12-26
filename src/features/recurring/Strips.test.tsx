import { beforeEach, describe, expect, test, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { StatusMap, Story } from '@/features/work/types'
import { UndoProvider } from '@/features/work/undo'
import { PromptProvider } from '@/features/work/components/PromptDialog'
import { MissedStrip } from './MissedStrip'
import { SeasonStrip } from './SeasonStrip'
import { WorkloadCards } from './WorkloadCards'
import { StatsBar } from './StatsBar'
import { filterToggleLabel } from './RecurringFilters'

const toastSuccess = vi.fn()
const toastError = vi.fn()
vi.mock('sonner', () => ({ toast: { success: (m: string) => toastSuccess(m), error: (m: string) => toastError(m) } }))

const setStatus = vi.fn(() => Promise.resolve(true))
const missedToBacklog = vi.fn(() => Promise.resolve(true))
const seasonCheck = vi.fn(() => Promise.resolve(true))
vi.mock('@/features/work/api', () => ({
  setStatus: (...a: unknown[]) => setStatus(...(a as [])),
  missedToBacklog: (...a: unknown[]) => missedToBacklog(...(a as [])),
  seasonCheck: (...a: unknown[]) => seasonCheck(...(a as [])),
}))

// Wed 21:00 Bangkok = Wed 14:00 UTC; work day is Wednesday, so Monday and Tuesday have passed.
const NOW = new Date('2026-12-16T14:00:00Z')

const base: Story = {
  id: '', teamId: 't1', personId: 'p1', code: '', name: '', origName: '', days: ['จันทร์'], monthDates: [], monthDatesSince: null,
  link: '', gdrive: '', lastEp: null, coinsPerEp: null, dropped: null, pauseUntil: null, note: '', lcCheckedAt: null, lcCheckedBy: null,
  lcFound: false, seasonCheckedAt: null, seasonCheckedBy: null, backlog: [],
}
const nameOf = (id: string | null) => ({ p1: 'สมชาย', p2: 'สมศรี' })[id ?? ''] ?? ''

beforeEach(() => vi.clearAllMocks())

function renderWithProviders(ui: React.ReactElement) {
  return render(
    <UndoProvider>
      <PromptProvider>{ui}</PromptProvider>
    </UndoProvider>,
  )
}

describe('MissedStrip', () => {
  const pendingMon: Story = { ...base, id: 'm1', code: '7-1', name: 'ค้างจันทร์', lastEp: '24' }
  const doneMon: Story = { ...base, id: 'm2', code: '7-2', name: 'ทำแล้วจันทร์' }
  const statuses: StatusMap = { m2: { จันทร์: 'done' } }

  test('lists a pending Monday story and not a done one; collapsed until opened', async () => {
    const user = userEvent.setup()
    renderWithProviders(<MissedStrip stories={[pendingMon, doneMon]} statuses={statuses} nameOf={nameOf} now={NOW} />)
    expect(screen.getByText(/ผ่านวันแล้วยังไม่ได้ทำ/)).toBeInTheDocument()
    expect(screen.queryByText(/ค้างจันทร์/)).toBeNull()
    await user.click(screen.getByRole('button', { name: /ดู ▾/ }))
    expect(screen.getByText(/ค้างจันทร์/)).toBeInTheDocument()
    expect(screen.queryByText(/ทำแล้วจันทร์/)).toBeNull()
  })

  test('person filter narrows the strip and names the person in the head', () => {
    const other: Story = { ...pendingMon, id: 'm3', code: '7-3', personId: 'p2' }
    renderWithProviders(<MissedStrip stories={[pendingMon, other]} statuses={{}} personId="p2" nameOf={nameOf} now={NOW} defaultOpen />)
    expect(screen.getByText(/ของสมศรี/)).toBeInTheDocument()
    expect(screen.getByText(/7-3/)).toBeInTheDocument()
    expect(screen.queryByText(/7-1/)).toBeNull()
  })

  test('✓ ทำแล้ว sets done on the day key', async () => {
    const user = userEvent.setup()
    renderWithProviders(<MissedStrip stories={[pendingMon]} statuses={{}} nameOf={nameOf} now={NOW} defaultOpen />)
    await user.click(screen.getByRole('button', { name: '✓ ทำแล้ว' }))
    expect(setStatus).toHaveBeenCalledWith('m1', 'จันทร์', 'done')
    expect(await screen.findByText('"ค้างจันทร์" → ทำแล้ว')).toBeInTheDocument()
  })

  test('＋ ค้าง defaults to the guessed next episode and files it to the backlog', async () => {
    const user = userEvent.setup()
    renderWithProviders(<MissedStrip stories={[pendingMon]} statuses={{}} nameOf={nameOf} now={NOW} defaultOpen />)
    await user.click(screen.getByRole('button', { name: '＋ ค้าง' }))
    expect(screen.getByDisplayValue('25')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'ตกลง' }))
    expect(missedToBacklog).toHaveBeenCalledWith('m1', 'จันทร์', ['25'])
    expect(toastSuccess).toHaveBeenCalledWith('ใส่ตอนค้างแล้ว — ตอน 25')
  })

  test('＋ ค้าง with blank input toasts the hint and writes nothing', async () => {
    const user = userEvent.setup()
    renderWithProviders(<MissedStrip stories={[{ ...pendingMon, lastEp: null }]} statuses={{}} nameOf={nameOf} now={NOW} defaultOpen />)
    await user.click(screen.getByRole('button', { name: '＋ ค้าง' }))
    await user.click(screen.getByRole('button', { name: 'ตกลง' }))
    expect(missedToBacklog).not.toHaveBeenCalled()
    expect(toastError).toHaveBeenCalledWith('ใส่เลขตอน หรือชื่อตอน เช่น 24, 9.5, พิเศษ')
  })
})

describe('SeasonStrip', () => {
  const never: Story = { ...base, id: 'e1', code: '8-1', name: 'จบซีหนึ่ง', days: ['จบแล้ว'] }
  const permanent: Story = { ...base, id: 'e2', code: '0-9', name: 'จบถาวร', days: ['จบแล้ว'] }
  const props = { personFilter: 'ทั้งหมด', memberIds: ['p1', 'p2'], nameOf, now: NOW, defaultOpen: true, canCheck: () => true, canEdit: () => true, onEdit: vi.fn() }

  test('lists a never-checked จบแล้ว story but not code 0-9', () => {
    render(<SeasonStrip stories={[never, permanent]} {...props} />)
    expect(screen.getByText(/ตรวจประจำธ.ค./)).toBeInTheDocument()
    expect(screen.getByText(/จบซีหนึ่ง/)).toBeInTheDocument()
    expect(screen.getByText(/ยังไม่เคยตรวจ/)).toBeInTheDocument()
    expect(screen.queryByText(/จบถาวร/)).toBeNull()
  })

  test('✓ ยังไม่มีซีใหม่ calls seasonCheck and toasts; ✎ มีซีใหม่ opens the editor', async () => {
    const user = userEvent.setup()
    const onEdit = vi.fn()
    render(<SeasonStrip stories={[never]} {...props} onEdit={onEdit} />)
    await user.click(screen.getByRole('button', { name: '✎ มีซีใหม่' }))
    expect(onEdit).toHaveBeenCalledWith(never)
    await user.click(screen.getByRole('button', { name: '✓ ยังไม่มีซีใหม่' }))
    expect(seasonCheck).toHaveBeenCalledWith('e1')
    expect(toastSuccess).toHaveBeenCalledWith('"จบซีหนึ่ง" ตรวจแล้ว — จะขึ้นให้ตรวจอีกเดือนหน้า')
  })

  test('✎ is hidden when the user cannot edit; ✓ hidden when they cannot check', () => {
    render(<SeasonStrip stories={[never]} {...props} canEdit={() => false} />)
    expect(screen.queryByRole('button', { name: '✎ มีซีใหม่' })).toBeNull()
    expect(screen.getByRole('button', { name: '✓ ยังไม่มีซีใหม่' })).toBeInTheDocument()
  })

  test('person filter keeps unassigned stories and the person own', () => {
    const mine: Story = { ...never, id: 'e3', code: '8-3', personId: 'p2' }
    const unassigned: Story = { ...never, id: 'e4', code: '8-4', personId: null }
    render(<SeasonStrip stories={[never, mine, unassigned]} {...props} personFilter="p2" />)
    expect(screen.queryByText(/8-1/)).toBeNull()
    expect(screen.getByText(/8-3/)).toBeInTheDocument()
    expect(screen.getByText(/8-4/)).toBeInTheDocument()
  })
})

describe('WorkloadCards', () => {
  test('a foreign backlog ep counts for its old owner, and the card click filters', async () => {
    const user = userEvent.setup()
    const onPick = vi.fn()
    const moved: Story = {
      ...base, id: 'w1', code: '9-1', personId: 'p2', days: ['จันทร์', 'อังคาร'],
      backlog: [
        { id: 'b1', ep: '5', epKey: 'n:5', ownerPersonId: 'p1' },
        { id: 'b2', ep: '6', epKey: 'n:6', ownerPersonId: null },
      ],
    }
    const dropped: Story = { ...base, id: 'w2', code: '9-2', dropped: 'ended' }
    render(
      <WorkloadCards stories={[moved, dropped]} members={[{ personId: 'p1', name: 'สมชาย' }, { personId: 'p2', name: 'สมศรี' }]} myPersonId="p1" personFilter="ทั้งหมด" onPick={onPick} now={NOW} />,
    )
    const p1 = screen.getByRole('button', { name: /สมชาย/ })
    const p2 = screen.getByRole('button', { name: /สมศรี/ })
    expect(p1).toHaveTextContent('0 เรื่อง · 0 ตอน/สัปดาห์ · 1 ตอนค้าง')
    expect(p1).toHaveTextContent('⭐')
    expect(p2).toHaveTextContent('1 เรื่อง · 2 ตอน/สัปดาห์ · 1 ตอนค้าง')
    await user.click(p1)
    expect(onPick).toHaveBeenCalledWith('p1')
  })
})

describe('StatsBar', () => {
  const withBacklog: Story = { ...base, id: 'x1', code: '1', backlog: [{ id: 'b', ep: '3', epKey: 'n:3', ownerPersonId: null }, { id: 'c', ep: '4', epKey: 'n:4', ownerPersonId: null }] }
  const done: Story = { ...base, id: 'x2', code: '2', days: ['จันทร์', 'อังคาร'] }
  const gone: Story = { ...base, id: 'x3', code: '3', dropped: 'ended' }
  const statuses: StatusMap = { x2: { จันทร์: 'done', อังคาร: 'done' } }

  test('chips count active stories, done days and backlog; alert bar dismisses and jumps', async () => {
    const user = userEvent.setup()
    const onShowPending = vi.fn()
    render(<StatsBar stories={[withBacklog, done, gone]} statuses={statuses} onShowPending={onShowPending} now={NOW} />)
    expect(screen.getByText(/เรื่องประจำ/).closest('span')).toHaveTextContent('2 เรื่องประจำ')
    expect(screen.getByText(/ทำแล้วสัปดาห์นี้/).closest('span')).toHaveTextContent('2 ทำแล้วสัปดาห์นี้')
    expect(screen.getByText(/ตอนค้าง \(1 เรื่อง\)/).closest('span')).toHaveTextContent('2 ตอนค้าง (1 เรื่อง)')
    expect(screen.getByText('มีงานค้างอยู่ 2 ตอน จาก 1 เรื่อง — อย่าลืมเคลียร์นะ')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'ดูงานค้าง' }))
    expect(onShowPending).toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'ปิดการแจ้งเตือน' }))
    expect(screen.queryByText(/มีงานค้างอยู่/)).toBeNull()
  })

  test('no backlog: no red chip and no alert', () => {
    render(<StatsBar stories={[done]} statuses={statuses} onShowPending={vi.fn()} now={NOW} />)
    expect(screen.queryByText(/ตอนค้าง/)).toBeNull()
    expect(screen.queryByText(/มีงานค้างอยู่/)).toBeNull()
  })
})

describe('filterToggleLabel', () => {
  const d = { dayFilter: 'ทั้งหมด' as const, personName: undefined, showOnlyPending: false, showDropped: false }
  test('closed with defaults is just the button text', () => {
    expect(filterToggleLabel({ ...d, open: false })).toBe('🔍 ตัวกรอง')
  })
  test('closed appends the non-default parts in order', () => {
    expect(filterToggleLabel({ open: false, dayFilter: 'จันทร์', personName: 'สมชาย', showOnlyPending: true, showDropped: true })).toBe(
      '🔍 ตัวกรอง · จันทร์ · สมชาย · เฉพาะตอนค้าง · ดรอป/จบ',
    )
  })
  test('open shows ✕ ปิดตัวกรอง', () => {
    expect(filterToggleLabel({ ...d, open: true })).toBe('✕ ปิดตัวกรอง')
  })
})

