import { describe, expect, test, vi } from 'vitest'

vi.mock('@/lib/supabase', () => ({ supabase: {} }))

import { REALTIME_TABLES } from './realtime'

const keys = (t: string) => [REALTIME_TABLES[t]].flat()

describe('REALTIME_TABLES', () => {
  test('phase-3 tables map to their query keys', () => {
    expect(keys('schedule_entries')).toEqual(['schedule'])
    expect(keys('new_story_ticks')).toEqual(['newStories'])
    expect(keys('team_notes')).toEqual(['teamNotes'])
  })
  test('stories also invalidates newStories, schedule (serials) and reports', () => {
    expect(keys('stories')).toEqual(['stories', 'newStories', 'schedule', 'reports'])
    expect(keys('new_stories')).toEqual(['newStories', 'schedule'])
  })
  test('money and status tables refresh the reports page', () => {
    for (const t of ['story_status', 'backlog_episodes', 'coin_usage', 'income']) expect(keys(t)).toContain('reports')
  })
})
