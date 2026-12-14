import { describe, expect, it } from 'vitest'
import type { ImportPayload } from '../types'
import { assignChains } from './chains'

const empty = (): ImportPayload => ({
  version: 1, teams: [], people: [], stories: [], storyStatus: [], backlog: [], schedule: [], newStories: [],
  ticks: [], teamNotes: [], dayLinks: [], dayLinksArchive: [], expenses: [], coinUsage: [], income: [], teamAliases: [],
})
const st = (legacyId: string, code: string) =>
  ({ legacyId, teamLegacyId: '1', person: null, code, name: 'n', origName: '', link: '', gdrive: '', days: ['จันทร์'], monthDates: [], monthDatesSince: null, lastEp: null, coinsPerEp: null, dropped: null, pauseUntil: null, lcCheckedAt: null, lcCheckedBy: null, lcFound: false, seasonCheckedAt: null, seasonCheckedBy: null, chainId: '' }) satisfies ImportPayload['stories'][number]
const sc = (legacyId: string, code: string) =>
  ({ legacyId, code, openDate: null, firstDate: null, person: null, status: 'opened', link: '', note: '', sentToNew: false, chainId: '' }) satisfies ImportPayload['schedule'][number]
const ns = (legacyId: string, code: string, extra: Partial<ImportPayload['newStories'][number]> = {}) =>
  ({ legacyId, teamLegacyId: '1', code, link: '', gdrive: '', days: [], monthDates: [], createdAt: null, split: null, promotedStoryLegacyId: null, fromScheduleLegacyId: null, doneAt: null, chainId: '', ...extra }) satisfies ImportPayload['newStories'][number]

describe('assignChains', () => {
  it('groups by shared code key', () => {
    const p = empty()
    p.schedule.push(sc('s_ex1', '18-101'))
    p.newStories.push(ns('n_ex1', '18-101'))
    p.stories.push(st('r_ex1', '18-101-ชื่อ'), st('r_ex2', '18-102-อื่น'))
    assignChains(p, [])
    const id = p.stories[0]!.chainId
    expect(id).toMatch(/^[0-9a-f-]{36}$/)
    expect(p.schedule[0]!.chainId).toBe(id)
    expect(p.newStories[0]!.chainId).toBe(id)
    expect(p.stories[1]!.chainId).not.toBe(id)
    expect(p.stories[1]!.chainId).toMatch(/^[0-9a-f-]{36}$/)
  })

  it('links through fromSchedule and promotedStory ids', () => {
    const p = empty()
    p.schedule.push(sc('s_ex1', 'ซีรีส์-ก'))
    p.stories.push(st('r_ex1', 'x-1'))
    p.newStories.push(ns('n_ex1', 'y-2', { fromScheduleLegacyId: 's_ex1', promotedStoryLegacyId: 'r_ex1' }))
    assignChains(p, [])
    expect(new Set([p.schedule[0]!.chainId, p.stories[0]!.chainId, p.newStories[0]!.chainId]).size).toBe(1)
  })

  it('links a card to a story by history promotedCode', () => {
    const p = empty()
    p.stories.push(st('r_ex1', 'q-5'))
    p.newStories.push(ns('n_ex1', 'z-9'))
    assignChains(p, [{ id: 'n_ex1', promotedCode: 'q-5' }])
    expect(p.newStories[0]!.chainId).toBe(p.stories[0]!.chainId)
  })

  it('gives empty codes their own chain', () => {
    const p = empty()
    p.stories.push(st('r_ex1', ''), st('r_ex2', ''))
    assignChains(p, [])
    expect(p.stories[0]!.chainId).not.toBe(p.stories[1]!.chainId)
  })
})
