import { beforeEach, describe, expect, test, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import type { Me } from '@/features/auth/useMe'
import { meOf } from '@/features/newstory/fixtures'
import type { CoinPlatform, Expense } from '@/features/money/types'
import { ConfirmProvider } from '@/features/work/components/ConfirmDialog'
import { ExpensesPage } from './ExpensesPage'

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))

vi.mock('./CoinBlock', () => ({ CoinBlock: ({ month }: { month: string }) => <div data-testid="coin-block">{month}</div> }))

const meState: { data: Me | undefined } = { data: undefined }
vi.mock('@/features/auth/useMe', () => ({ useMe: () => meState }))

const state: { expenses: Expense[]; platforms: CoinPlatform[] } = { expenses: [], platforms: [] }
const api = vi.hoisted(() => ({
  createExpense: vi.fn((..._a: unknown[]) => Promise.resolve(true)),
  updateExpense: vi.fn((..._a: unknown[]) => Promise.resolve(true)),
  deleteExpense: vi.fn((..._a: unknown[]) => Promise.resolve(true)),
  setReimbursed: vi.fn((..._a: unknown[]) => Promise.resolve(true)),
}))
vi.mock('@/features/money/api', () => ({
  ...api,
  useExpenses: () => ({ data: state.expenses }),
  useCoinPlatforms: () => ({ data: state.platforms }),
}))

const PLATFORMS: CoinPlatform[] = [
  {
    key: 'ridi', label: 'Ridi', host: 'ridibooks.com', perEp: 300, unit: '캐시', sort: 1,
    packs: [[5000, 175], [10000, 350], [20000, 700], [30000, 1050], [50000, 1750], [100000, 3525], [200000, 7075]].map(([coins, baht]) => ({ coins: coins!, baht: baht!, note: '' })),
  },
  {
    key: 'lezhin', label: 'Lezhin', host: 'lezhin.com', perEp: 3, unit: '코인', sort: 2,
    packs: [{ coins: 25, baht: null, note: '5,000₩' }, { coins: 60, baht: null, note: '10,000₩' }],
  },
]

let n = 0
const ex = (date: string | null, amount: number, reimbursed = false, createdBy = 'u'): Expense => ({
  id: `e${n++}`, platform: 'Ridi', amount, date, note: '', coins: null, reimbursed, createdBy, deletedAt: null,
})

let list: Expense[]
beforeEach(() => {
  vi.clearAllMocks()
  n = 0
  list = [ex('2026-01-05', 100, true), ex('2026-01-20', 50), ex('2026-02-01', 300, true), ex(null, 40)]
  state.expenses = list
  state.platforms = PLATFORMS
  meState.data = meOf({ userId: 'u', role: 'lead' })
})

function setup(path = '/expenses') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ConfirmProvider>
        <ExpensesPage />
      </ConfirmProvider>
    </MemoryRouter>,
  )
}
const bodyRows = () => within(screen.getByRole('table')).getAllByRole('row').slice(1)

describe('ExpensesPage', () => {
  test('dashboard cards', () => {
    setup()
    expect(screen.getByText('฿490')).toBeTruthy()
    expect(screen.getByText('฿90')).toBeTruthy()
    expect(screen.getByText('ค้าง 2 เดือน')).toBeTruthy()
    expect(screen.getByText('฿400')).toBeTruthy()
    expect(screen.getByText('฿225')).toBeTruthy()
  })

  test('choosing a month filters rows, shows banner and chip', async () => {
    setup()
    const sel = screen.getByRole('combobox', { name: 'เดือน' })
    expect(within(sel).getByRole('option', { name: /ม\.ค\. 69/ })).toBeTruthy()
    await userEvent.selectOptions(sel, '2026-01')
    expect(bodyRows()).toHaveLength(2)
    expect(screen.getByText(/⏳ ค้างเบิก ฿50 \(จาก ฿150\)/)).toBeTruthy()
    expect(screen.getByText('รวมเดือนนี้')).toBeTruthy()
  })

  test('month filter comes from ?m=', () => {
    setup('/expenses?m=2026-02')
    expect(bodyRows()).toHaveLength(1)
  })

  test('an invalid ?m= (month 13) falls back to all months', () => {
    setup('/expenses?m=2026-13')
    expect(bodyRows().length).toBeGreaterThan(1)
    expect(screen.queryByText('ไม่มีรายการในเดือนที่เลือก')).toBeNull()
  })

  test('month tick calls setReimbursed with the month ids', async () => {
    setup('/expenses?m=2026-01')
    await userEvent.click(screen.getByRole('button', { name: '✅ ติ๊กเคลียร์ทั้งเดือน' }))
    expect(api.setReimbursed).toHaveBeenCalledWith([list[1]!.id, list[0]!.id], true)
    await vi.waitFor(() => expect(toast.success).toHaveBeenCalledWith('ติ๊กเคลียร์ทั้งเดือนแล้ว'))
    expect(toast.success).toHaveBeenCalledTimes(1)
  })

  test('month button hidden when a row belongs to someone else', () => {
    list[1] = { ...list[1]!, createdBy: 'other' }
    setup('/expenses?m=2026-01')
    expect(screen.queryByRole('button', { name: /ติ๊กเคลียร์ทั้งเดือน/ })).toBeNull()
    expect(screen.getByText(/⏳ ค้างเบิก ฿50/)).toBeTruthy()
  })

  test("another lead's row: no edit/delete and disabled checkbox", () => {
    list[1] = { ...list[1]!, createdBy: 'other' } // newest first, so it is the first row
    setup('/expenses?m=2026-01')
    const rows = bodyRows()
    expect(within(rows[0]!).queryByRole('button', { name: 'แก้ไข' })).toBeNull()
    expect(within(rows[0]!).queryByRole('button', { name: 'ลบ' })).toBeNull()
    expect((within(rows[0]!).getByRole('checkbox') as HTMLInputElement).disabled).toBe(true)
    expect((within(rows[1]!).getByRole('checkbox') as HTMLInputElement).disabled).toBe(false)
  })

  test('admin may edit any row', () => {
    meState.data = meOf({ userId: 'a', isAdmin: true, role: null })
    setup('/expenses?m=2026-01')
    expect(screen.getAllByRole('button', { name: 'แก้ไข' })).toHaveLength(2)
  })

  test('row checkbox is silent', async () => {
    setup('/expenses?m=2026-01')
    await userEvent.click(within(bodyRows()[0]!).getByRole('checkbox'))
    expect(api.setReimbursed).toHaveBeenCalledWith([list[1]!.id], true)
    expect(toast.success).not.toHaveBeenCalled()
  })

  test('ridi packs fill coins and amount; lezhin packs fill coins only', async () => {
    setup()
    await userEvent.click(screen.getByRole('button', { name: '+ เพิ่มค่าใช้จ่าย' }))
    const plat = screen.getByLabelText('แพลตฟอร์ม')
    await userEvent.type(plat, 'ridi')
    expect(screen.getAllByRole('button', { name: /(캐시)/ })).toHaveLength(7)
    await userEvent.click(screen.getByRole('button', { name: /^5,000 캐시/ }))
    expect((screen.getByLabelText(/จำนวนเหรียญที่ได้/) as HTMLInputElement).value).toBe('5000')
    expect((screen.getByLabelText(/จำนวนเงิน/) as HTMLInputElement).value).toBe('175')

    await userEvent.clear(plat)
    await userEvent.type(plat, 'lezhin')
    await userEvent.click(screen.getAllByRole('button', { name: /코인/ })[0]!)
    expect((screen.getByLabelText(/จำนวนเหรียญที่ได้/) as HTMLInputElement).value).toBe('25')
    expect((screen.getByLabelText(/จำนวนเงิน/) as HTMLInputElement).value).toBe('175')
  })

  test('validation toasts', async () => {
    setup()
    await userEvent.click(screen.getByRole('button', { name: '+ เพิ่มค่าใช้จ่าย' }))
    await userEvent.click(screen.getByRole('button', { name: 'บันทึก' }))
    expect(toast.error).toHaveBeenCalledWith('กรุณาใส่ชื่อแพลตฟอร์ม')
    await userEvent.type(screen.getByLabelText('แพลตฟอร์ม'), 'ridi')
    await userEvent.type(screen.getByLabelText(/จำนวนเงิน/), '0')
    await userEvent.click(screen.getByRole('button', { name: 'บันทึก' }))
    expect(toast.error).toHaveBeenCalledWith('กรุณาใส่จำนวนเงินที่ถูกต้อง')
    expect(api.createExpense).not.toHaveBeenCalled()
  })

  test('coins must be positive and need a known platform', async () => {
    setup()
    await userEvent.click(screen.getByRole('button', { name: '+ เพิ่มค่าใช้จ่าย' }))
    const plat = screen.getByLabelText('แพลตฟอร์ม')
    await userEvent.type(plat, 'ท็อปทูน')
    await userEvent.type(screen.getByLabelText(/จำนวนเงิน/), '175')
    const coins = screen.getByLabelText(/จำนวนเหรียญที่ได้/)
    await userEvent.type(coins, '-5000')
    await userEvent.click(screen.getByRole('button', { name: 'บันทึก' }))
    expect(toast.error).toHaveBeenCalledWith('จำนวนเหรียญต้องมากกว่า 0 (หรือเว้นว่าง)')
    await userEvent.clear(coins)
    await userEvent.type(coins, '5000')
    await userEvent.click(screen.getByRole('button', { name: 'บันทึก' }))
    expect(toast.error).toHaveBeenCalledWith('ใส่จำนวนเหรียญแล้วต้องเลือกแพลตฟอร์มจากรายการ')
    expect(api.createExpense).not.toHaveBeenCalled()
    await userEvent.clear(plat)
    await userEvent.type(plat, 'ridi')
    await userEvent.click(screen.getByRole('button', { name: 'บันทึก' }))
    expect(api.createExpense).toHaveBeenCalledWith(expect.objectContaining({ platform: 'ridi', coins: 5000 }))
  })

  test('saving a new expense', async () => {
    setup()
    await userEvent.click(screen.getByRole('button', { name: '+ เพิ่มค่าใช้จ่าย' }))
    await userEvent.type(screen.getByLabelText('แพลตฟอร์ม'), 'Ridi')
    await userEvent.type(screen.getByLabelText(/จำนวนเงิน/), '175')
    await userEvent.click(screen.getByRole('button', { name: 'บันทึก' }))
    expect(api.createExpense).toHaveBeenCalledWith(expect.objectContaining({ platform: 'Ridi', amount: 175, coins: null, note: '' }))
    await vi.waitFor(() => expect(toast.success).toHaveBeenCalledWith('บันทึกแล้ว'))
  })

  test('delete confirms then soft-deletes', async () => {
    setup('/expenses?m=2026-02')
    await userEvent.click(screen.getByRole('button', { name: 'ลบ' }))
    expect(screen.getByText('ลบรายการนี้? (ย้ายไปถังขยะ กู้คืนได้)')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'ตกลง' }))
    expect(api.deleteExpense).toHaveBeenCalledWith(list[2]!.id)
    await vi.waitFor(() => expect(toast.success).toHaveBeenCalledWith('บันทึกแล้ว'))
  })

  test('empty states', () => {
    state.expenses = []
    setup()
    expect(screen.getByText('ยังไม่มีรายการค่าใช้จ่าย — กดปุ่ม "+ เพิ่มค่าใช้จ่าย"')).toBeTruthy()
  })

  test('empty month', () => {
    setup('/expenses?m=2025-05')
    expect(screen.getByText('ไม่มีรายการในเดือนที่เลือก')).toBeTruthy()
  })
})
