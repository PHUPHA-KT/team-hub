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
  test('stories also invalidates newStories and schedule (serials)', () => {
    expect(keys('stories')).toEqual(['stories', 'newStories', 'schedule'])
    expect(keys('new_stories')).toEqual(['newStories', 'schedule'])
  })
})
