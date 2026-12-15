import { describe, expect, test, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { card, team1 } from './fixtures'
import { HistoryDialog } from './HistoryDialog'

const nameOf = (id: string) => team1.members.find((m) => m.personId === id)?.name ?? ''
const cards = [
  card({ id: 'a', code: '18-27', promotedStoryId: 's', promotedCode: '7-18-28', doneAt: '2026-12-12T05:00:00.000Z', ticks: { p1: '2026-12-11T05:00:00.000Z' } }),
  card({ id: 'b', code: '18-20', deletedAt: '2026-12-10T05:00:00.000Z', createdAt: '2026-12-01T05:00:00.000Z' }),
  card({ id: 'c', code: '18-21', createdAt: '2026-12-02T05:00:00.000Z', split: { from: 0, to: 5, order: ['p2', 'p1'], mode: 'zigzag', at: '', by: '' } }),
]

describe('HistoryDialog', () => {
  test('shows promoted code, delete badge, done badge and split people', () => {
    render(<HistoryDialog cards={cards} teams={[team1]} nameOf={nameOf} onClose={vi.fn()} />)
    expect(screen.getByText('→ งานประจำ 7-18-28')).toBeInTheDocument()
    expect(screen.getByText('ลบ 10 ธ.ค. 69')).toBeInTheDocument()
    expect(screen.getByText('✓ 12 ธ.ค. 69')).toBeInTheDocument()
    expect(screen.getByText('กำลังทำ')).toBeInTheDocument()
    expect(screen.getByText('แบ่งตอน 0–5')).toBeInTheDocument()
    expect(screen.getByText(/ตอน 0, 2, 4/)).toBeInTheDocument()
  })

  test('search filters by code; empty state', async () => {
    render(<HistoryDialog cards={cards} teams={[team1]} nameOf={nameOf} onClose={vi.fn()} />)
    await userEvent.type(screen.getByPlaceholderText('ค้นหารหัส...'), '18-20')
    expect(screen.queryByText('18-27')).not.toBeInTheDocument()
    expect(screen.getByText('18-20')).toBeInTheDocument()
  })

  test('empty', () => {
    render(<HistoryDialog cards={[]} teams={[team1]} nameOf={nameOf} onClose={vi.fn()} />)
    expect(screen.getByText('ยังไม่มีประวัติ')).toBeInTheDocument()
  })
})
