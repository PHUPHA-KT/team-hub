import { beforeEach, describe, expect, test, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Me } from '@/features/auth/useMe'
import { UndoProvider } from '@/features/work/undo'
import { ConfirmProvider } from '@/features/work/components/ConfirmDialog'
import { card, meOf, team1 } from './fixtures'
import type { NewStory } from './types'
import { NewStoriesPage } from './NewStoriesPage'

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))
const workApi = vi.hoisted(() => ({ createStory: vi.fn(() => Promise.resolve('x' as string | null)), updateStory: vi.fn(), reassignStory: vi.fn() }))
vi.mock('@/features/work/api', () => workApi)

const meState: { data: Me | undefined } = { data: undefined }
vi.mock('@/features/auth/useMe', () => ({ useMe: () => meState }))
const prefsState = { prefs: { theme: 'dark', viewTeamId: 't1' as string | null, autoToday: false }, isLoaded: true, setPrefs: vi.fn() }
vi.mock('@/features/shell/usePrefs', () => ({ usePrefs: () => prefsState }))
const teamsState = vi.hoisted(() => ({ data: [] as unknown[] }))
vi.mock('@/features/admin/teams/api', () => ({ useTeams: () => teamsState }))

vi.mock('./SplitDialog', () => ({
  SplitDialog: ({ card, onClose }: { card: { code: string }; onClose: () => void }) => (
    <div role="dialog">split {card.code}<button onClick={onClose}>ปิดแบ่ง</button></div>
  ),
}))

const state: { cards: NewStory[]; schedule: { id: string; personId: string | null; chainId: string }[] } = { cards: [], schedule: [] }
const api = vi.hoisted(() => ({
  setTick: vi.fn(() => Promise.resolve(true)),
  deleteNewStory: vi.fn(() => Promise.resolve(true)),
  createNewStory: vi.fn(),
  updateNewStory: vi.fn(),
  newStoryFromSchedule: vi.fn(),
  codeConflicts: vi.fn((..._a: unknown[]) => Promise.resolve([] as unknown[])),
  promoteNewStory: vi.fn((..._a: unknown[]) => Promise.resolve('s9' as string | null)),
}))
vi.mock('./api', () => ({
  ...api,
  useNewStories: () => ({ data: state.cards }),
  useSchedule: () => ({ data: state.schedule }),
}))

const A = card({ id: 'c1', code: '18-27', createdAt: '2026-12-10T05:00:00.000Z' })
const B = card({ id: 'c2', code: '18-26', ticks: { p1: '2026-12-11T05:00:00.000Z' } })
const C = card({ id: 'c3', code: '18-25', ticks: { p1: 'x', p2: 'x', p3: 'x' }, doneAt: '2026-12-12T05:00:00.000Z' })

beforeEach(() => {
  vi.clearAllMocks()
  teamsState.data = [team1]
  state.cards = [A, B, C]
  state.schedule = []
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
  test('cards name their team only while several teams are in view', () => {
    teamsState.data = [team1, { ...team1, id: 't2', name: 'ทีม 2', members: [] }]
    state.cards = [A, { ...B, teamId: 't2' }]
    meState.data = { ...meOf({ role: 'lead' }), isAdmin: true }
    prefsState.prefs.viewTeamId = null
    setup()
    expect(within(cardEl('18-27')).getByText(team1.name)).toBeInTheDocument()
    expect(within(cardEl('18-26')).getByText('ทีม 2')).toBeInTheDocument()
  })

  test('one team in view needs no team badge', () => {
    setup()
    expect(within(cardEl('18-27')).queryByText(team1.name)).not.toBeInTheDocument()
  })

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

  test('a helper sees the team cards but cannot tick or split them', () => {
    meState.data = meOf({ role: 'helper', person: { id: 'p8', name: 'ผู้ช่วย' } })
    setup()
    const el = cardEl('18-27')
    expect(within(el).queryByRole('button', { name: /แบ่งตอน/ })).not.toBeInTheDocument()
    for (const cb of within(el).getAllByRole('checkbox')) expect(cb).toBeDisabled()
  })

  test('backup sees no controls and disabled checkboxes', () => {
    meState.data = meOf({ role: null, isBackup: true, person: null })
    setup()
    const el = cardEl('18-27')
    expect(within(el).queryByRole('button', { name: /แบ่งตอน/ })).not.toBeInTheDocument()
    for (const cb of within(el).getAllByRole('checkbox')) expect(cb).toBeDisabled()
  })

  test('a departed split person is shown disabled with (ออกจากทีม)', () => {
    state.cards = [card({ id: 'c4', code: '18-30', split: { from: 1, to: 4, order: ['p2', 'p9'], mode: 'zigzag', at: '', by: '' } })]
    setup()
    const el = cardEl('18-30')
    expect(within(el).getByText(/ออกจากทีม/)).toBeInTheDocument()
    const departed = within(el).getAllByRole('checkbox').find((c) => c.closest('label')?.textContent?.includes('ออกจากทีม'))
    expect(departed).toBeDisabled()
  })

  test('a block split shows each person a compact range', () => {
    state.cards = [card({ id: 'c4b', code: '18-34', split: { from: 1, to: 7, order: ['p1', 'p2'], mode: 'block', at: '', by: '' } })]
    setup()
    const el = cardEl('18-34')
    expect(within(el).getByText('ตอน 1–4')).toBeInTheDocument()
    expect(within(el).getByText('ตอน 5–7')).toBeInTheDocument()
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

  test('a promoted card whose only unticked member left disappears without waiting for done_at', () => {
    state.cards = [card({ id: 'c7', code: '18-33', promotedStoryId: 's1', promotedCode: '7-18-33', ticks: { p1: 'x', p2: 'x' } })]
    teamsState.data = [team1]
    const { unmount } = render(<UndoProvider><ConfirmProvider><NewStoriesPage /></ConfirmProvider></UndoProvider>)
    expect(screen.getByText('18-33')).toBeInTheDocument()
    unmount()
    teamsState.data = [{ ...team1, members: team1.members.filter((m) => m.personId !== 'p3') }]
    setup()
    expect(screen.queryByText('18-33')).not.toBeInTheDocument()
    // Not parked in the collapsed done group either: the card left the active list entirely.
    expect(screen.queryByRole('heading', { name: /เสร็จแล้ว/ })).not.toBeInTheDocument()
    expect(screen.getByText(/ยังไม่มีเรื่องเปิดใหม่/)).toBeInTheDocument()
  })

  test('a card with an unknown day still renders', () => {
    state.cards = [card({ id: 'c8', code: '18-34', days: ['วันพุธ' as never] })]
    setup()
    expect(cardEl('18-34')).toBeInTheDocument()
  })

  test('delete asks for confirmation then soft deletes', async () => {
    setup()
    await userEvent.click(within(cardEl('18-27')).getByRole('button', { name: 'ลบ' }))
    expect(await screen.findByText('ลบเรื่องนี้? กู้คืนได้ในถังขยะภายใน 30 วัน · รหัสนี้ยังถูกจองไว้ (ถ้าพิมพ์ผิด ให้กดแก้ไขแทน)')).toBeInTheDocument()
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

  describe('promote', () => {
    const P = card({ id: 'c9', code: '3-18-30-ชื่อเรื่อง', fromScheduleId: 'sc1', days: ['พุธ'], link: 'https://x.test/a', ticks: { p1: 'x', p3: 'x' } })
    beforeEach(() => {
      state.cards = [P]
      state.schedule = [{ id: 'sc1', personId: 'p2', chainId: 'ch-c9' }]
    })

    test('opens the story dialog prefilled from the card and the linked schedule person', async () => {
      setup()
      await userEvent.click(within(cardEl('3-18-30-ชื่อเรื่อง')).getByRole('button', { name: '→ งานประจำ' }))
      expect(screen.getByText('ย้ายเข้างานประจำ — เลือกวัน (คนทำจากกำหนดการ: สมศรี)')).toBeInTheDocument()
      expect(screen.getByLabelText('รหัสเรื่อง (เช่น 4-9)')).toHaveValue('3-18-30')
      expect(screen.getByLabelText('ชื่อต้นฉบับ')).toHaveValue('ชื่อเรื่อง')
      expect(screen.getByLabelText('คนทำ')).toHaveValue('p2')
      expect(screen.getByLabelText('พุธ')).toBeChecked()
      expect(screen.getByLabelText('ลิงก์ต้นทาง (ไม่บังคับ)')).toHaveValue('https://x.test/a')
    })

    test('saving promotes (not createStory) and tells who is still missing', async () => {
      setup()
      await userEvent.click(within(cardEl('3-18-30-ชื่อเรื่อง')).getByRole('button', { name: '→ งานประจำ' }))
      await userEvent.click(screen.getByRole('button', { name: 'บันทึก' }))
      expect(api.codeConflicts).toHaveBeenCalledWith('3-18-30', 'ch-c9')
      expect(api.promoteNewStory).toHaveBeenCalledWith('c9', expect.objectContaining({ teamId: 't1', personId: 'p2', code: '3-18-30', origName: 'ชื่อเรื่อง', days: ['พุธ'] }))
      expect(workApi.createStory).not.toHaveBeenCalled()
      expect(toast.success).toHaveBeenCalledWith('ย้ายเข้างานประจำแล้ว — การ์ดเรื่องเปิดใหม่รอ สมศรี ติ๊ก แล้วหายเอง')
    })

    test('a fully ticked card gets the complete toast', async () => {
      state.cards = [{ ...P, ticks: { p1: 'x', p2: 'x', p3: 'x' } }]
      setup()
      await userEvent.click(screen.getByRole('button', { name: 'ดู' }))
      await userEvent.click(within(cardEl('3-18-30-ชื่อเรื่อง')).getByRole('button', { name: '→ งานประจำ' }))
      await userEvent.click(screen.getByRole('button', { name: 'บันทึก' }))
      expect(toast.success).toHaveBeenCalledWith('ย้ายเข้างานประจำแล้ว — เรื่องเปิดใหม่ตัวเดิมย้ายไปอยู่ในประวัติ')
    })

    test('a code used outside the chain blocks the promote with the conflict dialog', async () => {
      api.codeConflicts.mockResolvedValueOnce([{ kind: 'story', code: '3-18-30', teamName: 'ทีม2' }])
      setup()
      await userEvent.click(within(cardEl('3-18-30-ชื่อเรื่อง')).getByRole('button', { name: '→ งานประจำ' }))
      await userEvent.click(screen.getByRole('button', { name: 'บันทึก' }))
      expect(await screen.findByText('รหัสซ้ำ')).toBeInTheDocument()
      expect(api.promoteNewStory).not.toHaveBeenCalled()
    })

    test('a server rejection keeps the dialog open without a success toast', async () => {
      api.promoteNewStory.mockResolvedValueOnce(null)
      setup()
      await userEvent.click(within(cardEl('3-18-30-ชื่อเรื่อง')).getByRole('button', { name: '→ งานประจำ' }))
      await userEvent.click(screen.getByRole('button', { name: 'บันทึก' }))
      expect(toast.success).not.toHaveBeenCalled()
      expect(screen.getByText('ย้ายเข้างานประจำ — เลือกวัน (คนทำจากกำหนดการ: สมศรี)')).toBeInTheDocument()
    })

    test('without a schedule person the title asks for day and person', async () => {
      state.schedule = []
      setup()
      await userEvent.click(within(cardEl('3-18-30-ชื่อเรื่อง')).getByRole('button', { name: '→ งานประจำ' }))
      expect(screen.getByText('ย้ายเข้างานประจำ — เลือกวันและคนทำ')).toBeInTheDocument()
    })
  })
})
