import { beforeEach, describe, expect, test, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Me } from '@/features/auth/useMe'
import { UndoProvider } from '@/features/work/undo'
import { ConfirmProvider } from '@/features/work/components/ConfirmDialog'
import { card, meOf, team1 } from './fixtures'
import type { NewStory } from './types'
import { NewStoriesPage } from './NewStoriesPage'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const meState: { data: Me | undefined } = { data: undefined }
vi.mock('@/features/auth/useMe', () => ({ useMe: () => meState }))
const prefsState = { prefs: { theme: 'dark', viewTeamId: 't1' as string | null, autoToday: false }, isLoaded: true, setPrefs: vi.fn() }
vi.mock('@/features/shell/usePrefs', () => ({ usePrefs: () => prefsState }))
vi.mock('@/features/admin/teams/api', () => ({ useTeams: () => ({ data: [team1] }) }))

vi.mock('./SplitDialog', () => ({
  SplitDialog: ({ card, onClose }: { card: { code: string }; onClose: () => void }) => (
    <div role="dialog">split {card.code}<button onClick={onClose}>ปิดแบ่ง</button></div>
  ),
}))

const state: { cards: NewStory[] } = { cards: [] }
const api = vi.hoisted(() => ({
  setTick: vi.fn(() => Promise.resolve(true)),
  deleteNewStory: vi.fn(() => Promise.resolve(true)),
  createNewStory: vi.fn(),
  updateNewStory: vi.fn(),
  newStoryFromSchedule: vi.fn(),
  codeConflicts: vi.fn(() => Promise.resolve([])),
}))
vi.mock('./api', () => ({
  ...api,
  useNewStories: () => ({ data: state.cards }),
  useSchedule: () => ({ data: [] }),
}))

const A = card({ id: 'c1', code: '18-27', createdAt: '2026-12-10T05:00:00.000Z' })
const B = card({ id: 'c2', code: '18-26', ticks: { p1: '2026-12-11T05:00:00.000Z' } })
const C = card({ id: 'c3', code: '18-25', ticks: { p1: 'x', p2: 'x', p3: 'x' }, doneAt: '2026-12-12T05:00:00.000Z' })

beforeEach(() => {
  vi.clearAllMocks()
  state.cards = [A, B, C]
  meState.data = meOf({ role: 'lead' })
  prefsState.prefs.viewTeamId = 't1'
})

function setup() {
  render(
    <UndoProvider>
      <ConfirmProvider>
        <NewStoriesPage />
      </ConfirmProvider>
    </UndoProvider>,
  )
}
const cardEl = (code: string) => screen.getByRole('article', { name: code })

describe('NewStoriesPage', () => {
  test('groups render in order and done is collapsed', async () => {
    setup()
    const heads = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent ?? '')
    expect(heads[0]).toContain('🔧 กำลังทำ')
    expect(heads[1]).toContain('⬜ ยังไม่เริ่ม')
    expect(heads[2]).toContain('✅ เสร็จแล้ว')
    expect(screen.queryByText('18-25')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'ดู' }))
    expect(screen.getByText('18-25')).toBeInTheDocument()
  })

  test('ticking a teammate calls setTick and offers undo', async () => {
    setup()
    await userEvent.click(within(cardEl('18-27')).getByRole('checkbox', { name: /สมศรี/ }))
    expect(api.setTick).toHaveBeenCalledWith('c1', 'p2', true)
    expect(await screen.findByText('ติ๊ก สมศรี "18-27"')).toBeInTheDocument()
  })

  test('the star chip hides cards I already ticked', async () => {
    setup()
    expect(screen.getByText('18-26')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '⭐ ที่ฉันยังไม่ติ๊ก (สมชาย)' }))
    expect(screen.queryByText('18-26')).not.toBeInTheDocument()
    expect(screen.getByText('18-27')).toBeInTheDocument()
  })

  test('no star chip when the user is not linked to a person', () => {
    meState.data = meOf({ role: 'lead', person: null })
    setup()
    expect(screen.queryByText(/ที่ฉันยังไม่ติ๊ก/)).not.toBeInTheDocument()
  })

  test('a member sees the split control but no edit/delete/promote', () => {
    meState.data = meOf({ role: 'member', person: { id: 'p2', name: 'สมศรี' } })
    setup()
    const el = cardEl('18-27')
    expect(within(el).getByRole('button', { name: /แบ่งตอน/ })).toBeInTheDocument()
    expect(within(el).queryByRole('button', { name: 'แก้ไข' })).not.toBeInTheDocument()
    expect(within(el).queryByRole('button', { name: 'ลบ' })).not.toBeInTheDocument()
    expect(within(el).queryByRole('button', { name: '→ งานประจำ' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '+ เพิ่มเรื่องเปิดใหม่' })).not.toBeInTheDocument()
  })

  test('the split control opens the split dialog for that card', async () => {
    meState.data = meOf({ role: 'member', person: { id: 'p2', name: 'สมศรี' } })
    setup()
    await userEvent.click(within(cardEl('18-27')).getByRole('button', { name: /แบ่งตอน/ }))
    expect(screen.getByText('split 18-27')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'ปิดแบ่ง' }))
    expect(screen.queryByText('split 18-27')).not.toBeInTheDocument()
  })

  test('a lead sees edit, delete and promote', () => {
    setup()
    const el = cardEl('18-27')
    for (const n of ['แก้ไข', 'ลบ', '→ งานประจำ']) expect(within(el).getByRole('button', { name: n })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '+ เพิ่มเรื่องเปิดใหม่' })).toBeInTheDocument()
  })

  test('backup sees no controls and disabled checkboxes', () => {
    meState.data = meOf({ role: null, isBackup: true, person: null })
    setup()
    const el = cardEl('18-27')
    expect(within(el).queryByRole('button', { name: /แบ่งตอน/ })).not.toBeInTheDocument()
    for (const cb of within(el).getAllByRole('checkbox')) expect(cb).toBeDisabled()
  })

  test('a departed split person is shown disabled with (ออกจากทีม)', () => {
    state.cards = [card({ id: 'c4', code: '18-30', split: { from: 1, to: 4, order: ['p2', 'p9'], at: '', by: '' } })]
    setup()
    const el = cardEl('18-30')
    expect(within(el).getByText(/ออกจากทีม/)).toBeInTheDocument()
    const departed = within(el).getAllByRole('checkbox').find((c) => c.closest('label')?.textContent?.includes('ออกจากทีม'))
    expect(departed).toBeDisabled()
  })

  test('promoted cards with partial ticks show the waiting badge instead of the promote button', () => {
    state.cards = [card({ id: 'c5', code: '18-31', promotedStoryId: 's1', promotedCode: '7-18-31', ticks: { p1: 'x' } })]
    setup()
    const el = cardEl('18-31')
    expect(within(el).getByText(/✓ อยู่ในงานประจำแล้ว · รอ: สมศรี, สมหมาย/)).toBeInTheDocument()
    expect(within(el).queryByRole('button', { name: '→ งานประจำ' })).not.toBeInTheDocument()
  })

  test('fully ticked promoted cards leave the active list', () => {
    state.cards = [card({ id: 'c6', code: '18-32', promotedStoryId: 's1', promotedCode: '7-18-32', doneAt: '2026-12-12T05:00:00.000Z', ticks: { p1: 'x', p2: 'x', p3: 'x' } })]
    setup()
    expect(screen.queryByText('18-32')).not.toBeInTheDocument()
  })

  test('delete asks for confirmation then soft deletes', async () => {
    setup()
    await userEvent.click(within(cardEl('18-27')).getByRole('button', { name: 'ลบ' }))
    expect(await screen.findByText('ลบเรื่องนี้? (ย้ายไปถังขยะ กู้คืนได้)')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'ตกลง' }))
    expect(api.deleteNewStory).toHaveBeenCalledWith('c1')
  })

  test('a tick in flight disables its checkbox, so a second click sends nothing and offers one undo', async () => {
    let release: (v: boolean) => void = () => {}
    api.setTick.mockImplementationOnce(() => new Promise<boolean>((r) => { release = r }))
    setup()
    const box = within(cardEl('18-27')).getByRole('checkbox', { name: /สมศรี/ })
    await userEvent.click(box)
    expect(box).toBeDisabled()
    await userEvent.click(box)
    expect(api.setTick).toHaveBeenCalledTimes(1)
    release(true)
    expect(await screen.findAllByText('ติ๊ก สมศรี "18-27"')).toHaveLength(1)
    expect(box).not.toBeDisabled()
  })
})
