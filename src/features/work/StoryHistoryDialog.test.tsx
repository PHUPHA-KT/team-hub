import { describe, expect, test, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Story } from '@/features/work/types'
import { summarizeAudit } from '@/lib/audit/summary'
import { StoryHistoryDialog } from './StoryHistoryDialog'

const rows = [
  { id: 2, at: '2026-12-14T13:05:00Z', user_id: 'u1', table_name: 'story_status', row_id: 's1:2026-12-14:จันทร์', action: 'insert', diff: { story_id: 's1', day: 'จันทร์', status: 'done' } },
  { id: 3, at: '2026-12-14T14:00:00Z', user_id: 'u1', table_name: 'stories', row_id: 's1', action: 'update', diff: { person_id: ['p-old', 'p-new'], team_id: ['t-x', null] } },
  { id: 1, at: '2026-12-13T01:00:00Z', user_id: 'u2', table_name: 'backlog_episodes', row_id: 'e1', action: 'insert', diff: { ep: '12', story_id: 's1' } },
]
function chain(data: unknown) {
  const c: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'order', 'limit', 'in']) c[m] = () => c
  c.then = (a: (v: unknown) => unknown, b?: (e: unknown) => unknown) => Promise.resolve({ data, error: null }).then(a, b)
  return c
}
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (t: string) =>
      chain(
        t === 'audit_log' ? rows
        : t === 'teams' ? [{ id: 't-x', name: 'ทีมเอ็กซ์' }]
        : [{ id: 'p-old', user_id: 'u1', name: 'สมชาย' }, { id: 'p-new', user_id: null, name: 'สมศรี' }],
      ),
  },
}))

const story = { id: 's1', code: '7-1', name: 'เรื่อง', origName: '' } as Story

describe('summarizeAudit', () => {
  test('status, backlog, and field changes', () => {
    expect(summarizeAudit({ table_name: 'story_status', action: 'update', row_id: 's:2026-12-14:จันทร์', diff: { status: ['pending', 'done'] } })).toBe('สถานะ จันทร์ → ทำแล้ว')
    expect(summarizeAudit({ table_name: 'story_status', action: 'delete', row_id: 's:2026-12-14:อังคาร', diff: { status: 'done' } })).toBe('สถานะ อังคาร → ยังไม่ทำ')
    expect(summarizeAudit({ table_name: 'backlog_episodes', action: 'update', row_id: 'e', diff: { done_at: [null, '2026-12-14T00:00:00Z'] } })).toBe('ทำตอนค้างแล้ว')
    expect(summarizeAudit({ table_name: 'stories', action: 'update', row_id: 's', diff: { link: ['a', 'b'] } })).toBe('link: a → b')
    expect(summarizeAudit({ table_name: 'stories', action: 'update', row_id: 's', diff: { person_id: ['a', 'zz'] } }, { a: 'สมชาย' })).toBe('คนทำ: สมชาย → —')
    expect(summarizeAudit({ table_name: 'stories', action: 'update', row_id: 's', diff: { code_keys: [['s:18-1'], ['s:18-2']], chain_id: ['a', 'b'], link: ['a', 'b'] } })).toBe('link: a → b')
    expect(summarizeAudit({ table_name: 'stories', action: 'update', row_id: 's', diff: { dropped: [null, 'lc'] } })).toBe('ดรอป: LC (ถูกลิขสิทธิ์)')
  })
})

describe('StoryHistoryDialog', () => {
  test('lists newest first with Bangkok time, actor and Thai summary', async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <StoryHistoryDialog story={story} onClose={vi.fn()} />
      </QueryClientProvider>,
    )
    expect(await screen.findByText('สถานะ จันทร์ → ทำแล้ว')).toBeInTheDocument()
    expect(screen.getByText('14/12/2026 20:05')).toBeInTheDocument()
    expect(screen.getAllByText('สมชาย')).toHaveLength(2)
    expect(screen.getByText('เพิ่มตอนค้าง ตอน 12')).toBeInTheDocument()
    expect(screen.getByText('—')).toBeInTheDocument()
    expect(screen.getByText('คนทำ: สมชาย → สมศรี · ทีม: ทีมเอ็กซ์ → —')).toBeInTheDocument()
  })
})
