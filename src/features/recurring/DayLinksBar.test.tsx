import { beforeEach, describe, expect, test, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Me } from '@/features/auth/useMe'
import type { ArchiveSet, DayLink } from '@/features/work/types'
import { ConfirmProvider } from '@/features/work/components/ConfirmDialog'
import { PromptProvider } from '@/features/work/components/PromptDialog'
import { DayLinksBar } from './DayLinksBar'

const toastSuccess = vi.fn()
vi.mock('sonner', () => ({ toast: { success: (m: string) => toastSuccess(m), error: vi.fn() } }))

const state: { links: DayLink[]; archive: ArchiveSet[] } = { links: [], archive: [] }
const api = vi.hoisted(() => ({
  addDayLink: vi.fn(() => Promise.resolve(true)),
  updateDayLink: vi.fn(() => Promise.resolve(true)),
  deleteDayLink: vi.fn(() => Promise.resolve(true)),
  moveDayLink: vi.fn(() => Promise.resolve(true)),
  archiveDayLinks: vi.fn(() => Promise.resolve(true)),
  deleteArchive: vi.fn(() => Promise.resolve(true)),
}))
vi.mock('@/features/work/api', () => ({
  ...api,
  useDayLinks: () => ({ data: state.links }),
  useArchive: () => ({ data: state.archive }),
}))

const me: Me = { userId: 'u1', email: 'a@test.local', isAdmin: false, isBackup: false, person: { id: 'p1', name: 'สมชาย' }, teams: [] }
const L = (id: string, day: DayLink['day'], label: string, sort: number): DayLink => ({ id, day, url: `https://drive.google.com/${id}`, label, sort })
const set1: ArchiveSet = {
  id: 'a1', savedAt: '2026-09-07T10:30:00Z', savedByName: 'สมชาย',
  links: [{ day: 'จันทร์', url: 'https://drive.google.com/old1', label: 'ตอนหลัก' }],
}
const set2: ArchiveSet = {
  id: 'a2', savedAt: '2026-10-05T10:30:00Z', savedByName: 'สมศรี',
  links: [{ day: 'พุธ', url: 'https://drive.google.com/old2', label: 'พิเศษ' }],
}

function setup(who: Me = me) {
  const user = userEvent.setup()
  render(
    <ConfirmProvider>
      <PromptProvider>
        <DayLinksBar me={who} />
      </PromptProvider>
    </ConfirmProvider>,
  )
  return user
}
const openBar = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole('button', { name: /📥 ลิงก์โหลดรายวัน \(/ }))
const dt = () => ({ setData: vi.fn(), getData: vi.fn(), effectAllowed: '', dropEffect: '' })

beforeEach(() => {
  vi.clearAllMocks()
  state.links = [L('l1', 'จันทร์', 'ตอนหลัก', 1), L('l2', 'จันทร์', 'ตอนรอง', 2), L('l3', 'พุธ', '', 1)]
  state.archive = [set1, set2]
})

describe('DayLinksBar', () => {
  test('collapsed shows the count; expanding shows the 7 day boxes', async () => {
    const user = setup()
    expect(screen.getByRole('button', { name: '📥 ลิงก์โหลดรายวัน (3 ลิงก์) ▾' })).toBeInTheDocument()
    expect(screen.queryByTestId('daybox-จันทร์')).toBeNull()
    await openBar(user)
    for (const d of ['จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์', 'อาทิตย์']) expect(screen.getByTestId(`daybox-${d}`)).toBeInTheDocument()
    expect(within(screen.getByTestId('daybox-อังคาร')).getByText('— ยังไม่มีลิงก์ —')).toBeInTheDocument()
    const a = screen.getByRole('link', { name: /ตอนหลัก/ })
    expect(a).toHaveAttribute('target', '_blank')
    expect(a).toHaveAttribute('href', 'https://drive.google.com/l1')
  })

  test('add flow: url prompt then label prompt -> addDayLink', async () => {
    const user = setup()
    await openBar(user)
    await user.click(within(screen.getByTestId('daybox-จันทร์')).getByRole('button', { name: /＋ ลิงก์/ }))
    expect(screen.getByText('เพิ่มลิงก์โฟลเดอร์ดาวน์โหลดของวันจันทร์')).toBeInTheDocument()
    await user.type(screen.getByPlaceholderText('https://drive.google.com/...'), 'https://drive.google.com/new')
    await user.click(screen.getByRole('button', { name: 'ตกลง' }))
    await user.type(await screen.findByPlaceholderText('เว้นว่างได้'), 'ตอนหลัก')
    await user.click(screen.getByRole('button', { name: 'ตกลง' }))
    await vi.waitFor(() => expect(api.addDayLink).toHaveBeenCalledWith('จันทร์', 'https://drive.google.com/new', 'ตอนหลัก'))
    expect(toastSuccess).toHaveBeenCalledWith('เพิ่มลิงก์แล้ว')
  })

  test('cancelling the label prompt aborts the add', async () => {
    const user = setup()
    await openBar(user)
    await user.click(within(screen.getByTestId('daybox-จันทร์')).getByRole('button', { name: /＋ ลิงก์/ }))
    await user.type(screen.getByPlaceholderText('https://drive.google.com/...'), 'https://x.com/a')
    await user.click(screen.getByRole('button', { name: 'ตกลง' }))
    await screen.findByPlaceholderText('เว้นว่างได้')
    await user.click(screen.getByRole('button', { name: 'ยกเลิก' }))
    expect(api.addDayLink).not.toHaveBeenCalled()
  })

  test('edit with a blank url deletes without confirm; otherwise saves url + label', async () => {
    const user = setup()
    await openBar(user)
    await user.click(screen.getAllByTitle('แก้ลิงก์')[0]!)
    await user.clear(screen.getByDisplayValue('https://drive.google.com/l1'))
    await user.click(screen.getByRole('button', { name: 'ตกลง' }))
    await vi.waitFor(() => expect(api.deleteDayLink).toHaveBeenCalledWith('l1'))
    expect(api.updateDayLink).not.toHaveBeenCalled()

    await user.click(screen.getAllByTitle('แก้ลิงก์')[1]!)
    await user.click(screen.getByRole('button', { name: 'ตกลง' }))
    const label = await screen.findByDisplayValue('ตอนรอง')
    await user.clear(label)
    await user.type(label, 'ใหม่')
    await user.click(screen.getByRole('button', { name: 'ตกลง' }))
    await vi.waitFor(() => expect(api.updateDayLink).toHaveBeenCalledWith('l2', { url: 'https://drive.google.com/l2', label: 'ใหม่' }))
  })

  test('✕ asks to confirm, then deletes', async () => {
    const user = setup()
    await openBar(user)
    await user.click(screen.getAllByTitle('ลบลิงก์นี้')[0]!)
    expect(screen.getByText('ลบลิงก์นี้?')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'ตกลง' }))
    await vi.waitFor(() => expect(api.deleteDayLink).toHaveBeenCalledWith('l1'))
  })

  test('drop on the พุธ box appends; drop on a link inserts before it; same position is a no-op', async () => {
    const user = setup()
    await openBar(user)
    const l1 = screen.getByTestId('daylink-l1')
    fireEvent.dragStart(l1, { dataTransfer: dt() })
    fireEvent.dragOver(screen.getByTestId('daybox-พุธ'), { dataTransfer: dt() })
    fireEvent.drop(screen.getByTestId('daybox-พุธ'), { dataTransfer: dt() })
    await vi.waitFor(() => expect(api.moveDayLink).toHaveBeenCalledWith('l1', 'พุธ', null))

    api.moveDayLink.mockClear()
    fireEvent.dragStart(screen.getByTestId('daylink-l2'), { dataTransfer: dt() })
    fireEvent.drop(screen.getByTestId('daylink-l3'), { dataTransfer: dt() })
    await vi.waitFor(() => expect(api.moveDayLink).toHaveBeenCalledWith('l2', 'พุธ', 'l3'))

    api.moveDayLink.mockClear()
    fireEvent.dragStart(screen.getByTestId('daylink-l2'), { dataTransfer: dt() })
    fireEvent.drop(screen.getByTestId('daybox-จันทร์'), { dataTransfer: dt() }) // already last in จันทร์
    fireEvent.dragStart(screen.getByTestId('daylink-l1'), { dataTransfer: dt() })
    fireEvent.drop(screen.getByTestId('daylink-l2'), { dataTransfer: dt() }) // already just before l2
    expect(api.moveDayLink).not.toHaveBeenCalled()
  })

  test('clear + archive confirms, then archives under the person name (email when unlinked)', async () => {
    const user = setup()
    await openBar(user)
    await user.click(screen.getByRole('button', { name: '🧹 ล้าง+เก็บเข้าคลัง (3)' }))
    expect(screen.getByText('เก็บลิงก์ชุดนี้ (3 ลิงก์) เข้าคลังย้อนหลัง แล้วล้างเพื่อตั้งชุดใหม่?')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'ตกลง' }))
    await vi.waitFor(() => expect(api.archiveDayLinks).toHaveBeenCalledWith('สมชาย'))
    expect(toastSuccess).toHaveBeenCalledWith('เก็บเข้าคลังแล้ว ล้างลิงก์เรียบร้อย')
  })

  test('unlinked account never sends its email as the name', async () => {
    const user = setup({ ...me, person: null })
    await openBar(user)
    await user.click(screen.getByRole('button', { name: /ล้าง\+เก็บเข้าคลัง/ }))
    await user.click(screen.getByRole('button', { name: 'ตกลง' }))
    await vi.waitFor(() => expect(api.archiveDayLinks).toHaveBeenCalledWith(''))
  })

  test('backup sees links but no action buttons', async () => {
    const user = setup({ ...me, isBackup: true })
    await openBar(user)
    expect(screen.getByRole('link', { name: /ตอนหลัก/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /＋ ลิงก์/ })).toBeNull()
    expect(screen.queryByTitle('แก้ลิงก์')).toBeNull()
    expect(screen.queryByTitle('ลบลิงก์นี้')).toBeNull()
    expect(screen.queryByRole('button', { name: /ล้าง\+เก็บเข้าคลัง/ })).toBeNull()
    expect(screen.getByTestId('daylink-l1')).not.toHaveAttribute('draggable', 'true')
  })
})

describe('ArchiveDialog', () => {
  const lead: Me = { ...me, teams: [{ teamId: 't1', teamName: 'ทีม1', sort: 1, role: 'lead' }] }

  async function openArchive(who: Me = lead) {
    const user = setup(who)
    await openBar(user)
    await user.click(screen.getByRole('button', { name: '📚 คลังย้อนหลัง (2)' }))
    return user
  }

  test('lists sets newest first with Bangkok D/M/YYYY HH:MM and expands on header click', async () => {
    const user = await openArchive()
    expect(screen.getByText('📚 คลังลิงก์โหลดย้อนหลัง')).toBeInTheDocument()
    expect(screen.getByText(/ลิงก์โหลดรายวันของสัปดาห์ก่อนๆ ที่เก็บไว้ตอนกดล้าง เปิดดู\/เข้าลิงก์ย้อนหลังได้ \(แชร์ทุกทีม\) · กดที่หัวแต่ละชุดเพื่อเปิด\/ปิด/)).toBeInTheDocument()
    const heads = screen.getAllByTestId(/^archive-head-/)
    expect(heads[0]).toHaveTextContent('5/10/2026 17:30')
    expect(heads[1]).toHaveTextContent('7/9/2026 17:30')
    expect(screen.queryByRole('link', { name: /พิเศษ/ })).toBeNull()
    await user.click(heads[0]!)
    expect(screen.getByRole('link', { name: /พิเศษ/ })).toHaveAttribute('href', 'https://drive.google.com/old2')
  })

  test('search ตอนหลัก filters sets; month filter narrows; empty state', async () => {
    const user = await openArchive()
    await user.type(screen.getByPlaceholderText('ค้นหา (วันที่/ลิงก์/ชื่อคน)...'), 'ตอนหลัก')
    expect(screen.getAllByTestId(/^archive-head-/)).toHaveLength(1)
    expect(screen.getByTestId('archive-head-a1')).toBeInTheDocument()
    await user.clear(screen.getByPlaceholderText('ค้นหา (วันที่/ลิงก์/ชื่อคน)...'))
    await user.selectOptions(screen.getByRole('combobox'), 'ต.ค. 2026')
    expect(screen.getAllByTestId(/^archive-head-/)).toHaveLength(1)
    expect(screen.getByTestId('archive-head-a2')).toBeInTheDocument()
    await user.type(screen.getByPlaceholderText('ค้นหา (วันที่/ลิงก์/ชื่อคน)...'), 'zzz')
    expect(screen.getByText('ไม่พบชุดที่ตรงกับตัวกรอง')).toBeInTheDocument()
  })

  test('deleting a set via the real confirm keeps the archive dialog open', async () => {
    const user = await openArchive()
    await user.click(screen.getAllByTitle('ลบชุดนี้จากคลัง')[0]!)
    expect(screen.getByText('ลบลิงก์ชุดนี้ออกจากคลัง?')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'ตกลง' }))
    await vi.waitFor(() => expect(api.deleteArchive).toHaveBeenCalledWith('a2'))
    expect(screen.getByText('📚 คลังลิงก์โหลดย้อนหลัง')).toBeInTheDocument()
  })

  test('members do not get the delete button (leads and admin only)', async () => {
    await openArchive(me)
    expect(screen.queryByTitle('ลบชุดนี้จากคลัง')).not.toBeInTheDocument()
  })
})
