import { beforeEach, describe, expect, test, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import type { Me } from '@/features/auth/useMe'
import type { CoinPlatform } from '@/features/money/types'
import { CoinSettingsPage } from './CoinSettingsPage'

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))

const meState: { data: Me | undefined } = { data: undefined }
vi.mock('@/features/auth/useMe', () => ({ useMe: () => meState }))

const api = vi.hoisted(() => ({ saveCoinPlatform: vi.fn((..._a: unknown[]) => Promise.resolve(true)) }))
vi.mock('@/features/money/api', () => ({
  ...api,
  useCoinPlatforms: () => ({ data: PLATFORMS, isLoading: false, error: null }),
}))

const lz = (coins: number, note: string) => ({ coins, baht: null, note })
const PLATFORMS: CoinPlatform[] = [
  {
    key: 'ridi', label: 'Ridi', host: 'ridibooks.com', perEp: 300, unit: '캐시', sort: 1,
    packs: [[5000, 175], [10000, 350], [20000, 700], [30000, 1050], [50000, 1750], [100000, 3525], [200000, 7075]].map(([coins, baht]) => ({ coins: coins!, baht: baht!, note: '' })),
  },
  { key: 'lezhin', label: 'Lezhin', host: 'lezhin.com', perEp: 3, unit: '코인', sort: 2, packs: [lz(25, '5,000₩')] },
  { key: 'toptoon', label: 'Toptoon', host: 'toptoon.com', perEp: 2, unit: '코인', sort: 3, packs: [lz(50, '11,000₩')] },
  { key: 'mrblue', label: 'Mr.Blue', host: 'mrblue.com', perEp: 3, unit: '캐시', sort: 4, packs: [lz(100, '10,000₩')] },
]

const base: Me = { userId: 'u1', email: 'a@test.local', isAdmin: false, isBackup: false, person: { id: 'p1', name: 'x' }, teams: [] }

function setup() {
  return render(
    <MemoryRouter initialEntries={['/admin/coins']}>
      <Routes>
        <Route path="/admin/coins" element={<CoinSettingsPage />} />
        <Route path="/admin/teams" element={<div>หน้าทีม</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  meState.data = { ...base, isAdmin: true }
})

describe('CoinSettingsPage', () => {
  test('admin sees 4 cards with Ridi per_ep 300', () => {
    setup()
    expect(screen.getAllByRole('region')).toHaveLength(4)
    const ridi = screen.getByRole('region', { name: 'Ridi' })
    expect((within(ridi).getByLabelText('เหรียญต่อตอน') as HTMLInputElement).value).toBe('300')
  })

  test('changing per_ep and saving keeps packs', async () => {
    const u = userEvent.setup()
    setup()
    const ridi = screen.getByRole('region', { name: 'Ridi' })
    const f = within(ridi).getByLabelText('เหรียญต่อตอน')
    await u.clear(f)
    await u.type(f, '250')
    await u.click(within(ridi).getByRole('button', { name: 'บันทึก' }))
    await waitFor(() => expect(api.saveCoinPlatform).toHaveBeenCalled())
    expect(api.saveCoinPlatform.mock.calls[0]![0]).toEqual({ ...PLATFORMS[0], perEp: 250 })
    expect(api.saveCoinPlatform.mock.calls[0]![1]).toBe(false)
    expect(toast.success).toHaveBeenCalledWith('บันทึกแล้ว')
  })

  test('deleting a pack row sends 6 packs', async () => {
    const u = userEvent.setup()
    setup()
    const ridi = screen.getByRole('region', { name: 'Ridi' })
    await u.click(within(ridi).getAllByRole('button', { name: 'ลบแพ็ก' })[0]!)
    await u.click(within(ridi).getByRole('button', { name: 'บันทึก' }))
    await waitFor(() => expect(api.saveCoinPlatform).toHaveBeenCalled())
    expect((api.saveCoinPlatform.mock.calls[0]![0] as CoinPlatform).packs).toHaveLength(6)
  })

  test('new platform with an invalid key does not save', async () => {
    const u = userEvent.setup()
    setup()
    await u.click(screen.getByRole('button', { name: '+ เพิ่มเว็บ' }))
    const card = screen.getByRole('region', { name: 'เว็บใหม่' })
    await u.type(within(card).getByLabelText('คีย์'), 'Kakao')
    await u.type(within(card).getByLabelText('ชื่อที่แสดง'), 'Kakao')
    await u.type(within(card).getByLabelText('เหรียญต่อตอน'), '5')
    await u.click(within(card).getByRole('button', { name: 'บันทึก' }))
    expect(within(card).getByText('คีย์ใช้ได้เฉพาะ a-z')).toBeTruthy()
    expect(api.saveCoinPlatform).not.toHaveBeenCalled()
  })

  test('new platform saves with isNew and sort max+1', async () => {
    const u = userEvent.setup()
    setup()
    await u.click(screen.getByRole('button', { name: '+ เพิ่มเว็บ' }))
    const card = screen.getByRole('region', { name: 'เว็บใหม่' })
    await u.type(within(card).getByLabelText('คีย์'), 'kakao')
    await u.type(within(card).getByLabelText('ชื่อที่แสดง'), 'Kakao')
    await u.type(within(card).getByLabelText('เหรียญต่อตอน'), '5')
    await u.click(within(card).getByRole('button', { name: 'บันทึก' }))
    await waitFor(() => expect(api.saveCoinPlatform).toHaveBeenCalled())
    expect(api.saveCoinPlatform.mock.calls[0]![0]).toMatchObject({ key: 'kakao', sort: 5, perEp: 5 })
    expect(api.saveCoinPlatform.mock.calls[0]![1]).toBe(true)
  })

  test('validation messages for name, per_ep and pack', async () => {
    const u = userEvent.setup()
    setup()
    const ridi = screen.getByRole('region', { name: 'Ridi' })
    await u.clear(within(ridi).getByLabelText('ชื่อที่แสดง'))
    await u.clear(within(ridi).getByLabelText('เหรียญต่อตอน'))
    await u.click(within(ridi).getByRole('button', { name: '+ เพิ่มแพ็ก' }))
    await u.click(within(ridi).getByRole('button', { name: 'บันทึก' }))
    expect(within(ridi).getByText('ใส่ชื่อเว็บ')).toBeTruthy()
    expect(within(ridi).getByText('เหรียญต่อตอนต้องมากกว่า 0')).toBeTruthy()
    expect(within(ridi).getByText('แพ็กต้องมีจำนวนเหรียญ')).toBeTruthy()
    expect(api.saveCoinPlatform).not.toHaveBeenCalled()
  })

  test('a lead is redirected', () => {
    meState.data = { ...base, teams: [{ teamId: 't1', teamName: 'ทีม1', sort: 1, role: 'lead' }] }
    setup()
    expect(screen.getByText('หน้าทีม')).toBeTruthy()
  })
})
