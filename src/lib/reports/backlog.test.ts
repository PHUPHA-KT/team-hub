import { describe, expect, test } from 'vitest'
import { oldestOpen, openNow, openSeries } from './backlog'
import { periodOf } from './period'
import type { REp, RStory } from './types'

const NOW = new Date('2026-12-15T05:00:00Z') // Tue 15 Dec 12:00 Bangkok
const story = (id: string, personId: string | null, o: Partial<RStory> = {}): RStory => ({ id, code: id, name: id, teamId: 't1', personId, deletedAt: null, ...o })
const ep = (o: Partial<REp> & Pick<REp, 'id' | 'storyId'>): REp => ({ ep: '1', ownerPersonId: null, addedAt: '2026-12-01T00:00:00Z', doneAt: null, deletedAt: null, ...o })
const stories = [story('a', 'p1'), story('b', 'p2'), story('gone', 'p1', { deletedAt: '2026-12-01T00:00:00Z' })]

describe('openNow', () => {
  test('counts open episodes per owner (owner_person_id ?? story owner) and ignores done, deleted and deleted stories', () => {
    const eps = [
      ep({ id: '1', storyId: 'a' }),
      ep({ id: '2', storyId: 'a' }),
      ep({ id: '3', storyId: 'a', ownerPersonId: 'p2' }),
      ep({ id: '4', storyId: 'b' }),
      ep({ id: '5', storyId: 'a', doneAt: '2026-12-02T00:00:00Z' }),
      ep({ id: '6', storyId: 'a', deletedAt: '2026-12-02T00:00:00Z' }),
      ep({ id: '7', storyId: 'gone' }),
    ]
    expect(openNow(stories, eps)).toEqual({ total: 4, byPerson: [{ personId: 'p1', open: 2 }, { personId: 'p2', open: 2 }] })
  })
})

describe('oldestOpen', () => {
  test('oldest first, age in whole days, open only, capped by limit', () => {
    const eps = [
      ep({ id: '1', storyId: 'a', ep: '5', addedAt: '2026-12-10T05:00:00Z' }),
      ep({ id: '2', storyId: 'b', ep: '9', addedAt: '2026-11-15T04:00:00Z' }),
      ep({ id: '3', storyId: 'a', ep: '2', addedAt: '2026-11-01T00:00:00Z', doneAt: '2026-11-02T00:00:00Z' }),
      ep({ id: '4', storyId: 'a', ep: '7', addedAt: null }),
    ]
    const r = oldestOpen(stories, eps, NOW)
    expect(r.map((x) => [x.story.id, x.ep, x.ageDays])).toEqual([['b', '9', 30], ['a', '5', 5]])
    expect(oldestOpen(stories, eps, NOW, 1)).toHaveLength(1)
  })
  test('owner falls back to the story owner', () => {
    const r = oldestOpen(stories, [ep({ id: '1', storyId: 'a' }), ep({ id: '2', storyId: 'a', ownerPersonId: 'p9', addedAt: '2026-11-30T00:00:00Z' })], NOW)
    expect(r.map((x) => x.ownerId)).toEqual(['p9', 'p1'])
  })
})

describe('openSeries', () => {
  test('rebuilds the open count at each Sunday end and "now" for the running week', () => {
    const eps = [
      ep({ id: '1', storyId: 'a', addedAt: '2026-11-25T05:00:00Z' }), // open the whole time
      ep({ id: '2', storyId: 'a', addedAt: '2026-12-02T05:00:00Z', doneAt: '2026-12-09T05:00:00Z' }), // open 2-9 Dec
      ep({ id: '3', storyId: 'b', addedAt: '2026-12-08T05:00:00Z', deletedAt: '2026-12-12T05:00:00Z' }), // 8-12 Dec
      ep({ id: '4', storyId: 'b', addedAt: '2026-12-14T05:00:00Z' }), // added Mon 14 Dec
    ]
    const s = openSeries(stories, eps, periodOf('this', NOW), NOW)
    expect(s).toEqual([
      { ymd: '2026-12-06', open: 2 }, // #1 + #2
      { ymd: '2026-12-13', open: 1 }, // #1 only (#2 done 9th, #3 deleted 12th)
      { ymd: '2026-12-15', open: 2 }, // today: #1 + #4
    ])
  })

  test('an episode added right after Sunday midnight Bangkok is not in that week', () => {
    // Sunday 6 Dec ends at 2026-12-06T17:00:00Z
    const eps = [ep({ id: '1', storyId: 'a', addedAt: '2026-12-06T16:59:00Z' }), ep({ id: '2', storyId: 'a', addedAt: '2026-12-06T17:00:01Z' })]
    expect(openSeries(stories, eps, periodOf('this', NOW), NOW)[0]).toEqual({ ymd: '2026-12-06', open: 1 })
  })

  test('a finished past month has no "today" point and counts at its own Sundays', () => {
    const eps = [ep({ id: '1', storyId: 'a', addedAt: '2026-11-01T00:00:00Z', doneAt: '2026-11-20T05:00:00Z' })]
    const s = openSeries(stories, eps, periodOf('last', NOW), NOW)
    expect(s.map((x) => x.ymd)).toEqual(['2026-11-01', '2026-11-08', '2026-11-15', '2026-11-22', '2026-11-29'])
    expect(s.map((x) => x.open)).toEqual([1, 1, 1, 0, 0])
  })

  test('the first day of the month being a Sunday is a point; day 1 as "today" with no Sunday yet gives one point', () => {
    const early = new Date('2026-12-02T05:00:00Z')
    const s = openSeries(stories, [ep({ id: '1', storyId: 'a', addedAt: '2026-11-01T00:00:00Z' })], periodOf('this', early), early)
    expect(s).toEqual([{ ymd: '2026-12-02', open: 1 }])
  })
})
