import { describe, expect, test, vi } from 'vitest'
import type { CodeConflict } from './types'
import { conflictMessage } from './useCodeCheck'

vi.mock('./api', () => ({ codeConflicts: vi.fn() }))

const hit = (kind: CodeConflict['kind'], code: string, teamName: string | null = null): CodeConflict => ({ kind, code, teamName })

describe('conflictMessage', () => {
  test('kind labels, team suffix and series wording', () => {
    const m = conflictMessage('18-27', [hit('story', '7-18-27'), hit('new', '18-27', 'ทีม2'), hit('schedule', '18-27')])
    expect(m).toContain('เลข 18-27 มีอยู่แล้วใน:')
    expect(m).toContain('• 7-18-27 · งานประจำ\n')
    expect(m).toContain('• 18-27 · เรื่องเปิดใหม่ (ทีม2)')
    expect(m).toContain('• 18-27 · กำหนดการ')
    expect(m.endsWith('ใช้รหัสอื่น หรือแก้รายการเดิมก่อน')).toBe(true)
  })

  test('plain code wording', () => {
    expect(conflictMessage(' ชื่อเรื่อง ', [hit('story', 'ชื่อเรื่อง')])).toContain('รหัส "ชื่อเรื่อง" มีอยู่แล้วใน:')
  })

  test('truncates after 5 lines', () => {
    const m = conflictMessage('18-1', Array.from({ length: 8 }, (_, i) => hit('story', `c${i}`)))
    expect(m.match(/^• /gm)).toHaveLength(6)
    expect(m).toContain('• …อีก 3')
    expect(m).not.toContain('c5')
  })
})
